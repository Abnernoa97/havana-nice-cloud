import { projectPublicGoogleAccounts } from '../account-views';
import type { MediaRecord } from '../../src/services/media-types';
import { hasReadableCatalogShape } from '../../src/services/catalog-conditional-version';
import { projectDeltaMedia, projectDeltaFolders, projectVisibleCatalogMedia, projectTrashedCatalogMedia, projectCatalogRepairEntries } from '../catalog-views';
import { CatalogReadCoalescer, TrashSnapshotCache } from '../catalog-read-coalescer';
import { readNativeMaintenance } from '../native-maintenance';
import { readDeltaRows, verifyDurableSnapshotProof, collectDurableCertifiedChange, issueDurableSnapshotProof, certifyDurableFullSnapshot, inspectDurableArm, CATALOG_BARRIER_KEY, canRecoverCatalogHistory } from '../catalog-durable-history';
import type { StoredGoogleAccount, PublicGoogleAccount, FolderRecord } from '../contracts/records';
import { ACCOUNT_PREFIX, MEDIA_PREFIX, CATALOG_REVISION_KEY, FOLDER_PREFIX } from '../storage/keys';
import { CatalogRegisterStore } from './register-store';

export class CatalogReadStore extends CatalogRegisterStore {
// region catalog-state
  private readonly bootstrapAccountReads = new CatalogReadCoalescer<PublicGoogleAccount[]>();
  private readonly bootstrapFolderReads = new CatalogReadCoalescer<FolderRecord[]>();
  private readonly bootstrapMediaReads = new CatalogReadCoalescer<MediaRecord[]>();
  private readonly duplicateUploadReads = new CatalogReadCoalescer<MediaRecord[]>(8_000_000,true);
  private readonly trashReads = new CatalogReadCoalescer<MediaRecord[]>();
  private readonly trashSnapshot = new TrashSnapshotCache<MediaRecord>();
  private readonly certifiedSnapshotReads = new CatalogReadCoalescer<{ accounts: PublicGoogleAccount[]; folders: FolderRecord[]; items: MediaRecord[] } | null>(8_000_000,true);

  async readNativeMaintenance(query:unknown){
    const g=this.catalogRevisionJournal.generation;
    return readNativeMaintenance(this.ctx.storage,CATALOG_REVISION_KEY,MEDIA_PREFIX,query,()=>this.historyEnabled()&&this.catalogRevisionJournal.isQuiescent(g),async tx=>canRecoverCatalogHistory(await tx.get(CATALOG_BARRIER_KEY)));
  }

  async readCertifiedCatalogSnapshot() {
    const readStamp = this.drimeReadCatalog.stamp;
    const generation = this.catalogRevisionJournal.generation;
    if (!this.catalogRevisionJournal.isQuiescent(generation)) return null;
    const revision = await this.getCatalogRevision();
    if (!this.catalogRevisionJournal.isQuiescent(generation)) return null;
    const cacheKey = JSON.stringify([generation, revision]);
    const cached = this.certifiedSnapshotReads.getVerified(cacheKey);
    const snapshot = cached ?? await this.certifiedSnapshotReads.run(JSON.stringify([generation, revision]), async () => {
      if (!this.catalogRevisionJournal.isQuiescent(generation)) return null;
      const accounts = await this.listGoogleAccounts();
      const folders = await this.listFolders();
      const items = await this.listMedia('catalog-media-list', folders);
      if (!hasReadableCatalogShape({ google: {}, accounts, folders, items })) return null;
      return { accounts, folders, items };
    });
    if (!snapshot || await this.getCatalogRevision() !== revision ||
        !this.catalogRevisionJournal.isQuiescent(generation)) return null;
    const snapshotProof = this.catalogRevisionJournal.certifySnapshot(revision, generation);
    if(snapshotProof&&!cached){
      this.certifiedSnapshotReads.rememberVerified(cacheKey,snapshot);
      this.drimeReadCatalog.seed(snapshot.items,this.catalogRevisionJournal.drimeGeneration,readStamp,()=>this.catalogRevisionJournal.isQuiescent(generation));
    }
    const secret=this.env?.CATALOG_DURABLE_PROOF_SECRET;
    if(snapshotProof&&secret&&(this.historyEnabled()||this.env.CATALOG_DURABLE_ARM_ENABLED==='1')){
      const durable=await certifyDurableFullSnapshot(this.ctx.storage,CATALOG_REVISION_KEY,revision,!cached,this.historyEnabled()?'enabled':'arm',secret,()=>this.catalogRevisionJournal.isQuiescent(generation));
      if(!durable)return null;
      if(durable.snapshotProof){this.certifiedSnapshotReads.rememberVerified(JSON.stringify([generation,durable.revision]),snapshot);return {...snapshot,revision:durable.revision,snapshotProof:durable.snapshotProof};}
    }
    return snapshotProof ? { revision, snapshotProof, ...snapshot } : null;
  }

  /** Internal candidate reader: read only certified change keys; never repair rows. */
  async readCatalogDelta(baseRevision: string, snapshotProof: string, allowFolders = false, large = false) {
    if (typeof baseRevision !== 'string' || !baseRevision || baseRevision.length > 128) return null;
    const generation = this.catalogRevisionJournal.generation;
    if (!this.catalogRevisionJournal.isQuiescent(generation)) return null;
    const secret=this.historyEnabled()&&this.env.CATALOG_DURABLE_PROOF_SECRET;
    const signed=snapshotProof.startsWith('c1.');
    if(signed&&(!secret||!await verifyDurableSnapshotProof(snapshotProof,baseRevision,'havana-cloud',secret)))return null;
    const result = await this.ctx.storage.transaction(async tx => {
      const revision = await tx.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
      if (!this.catalogRevisionJournal.isQuiescent(generation)) return null;
      const change = signed?await collectDurableCertifiedChange(tx,CATALOG_REVISION_KEY,baseRevision,revision,true,allowFolders,large):this.catalogRevisionJournal.collectFromSnapshot(baseRevision, revision, snapshotProof);
      if (!change) {
        console.info('hn-catalog-delta-fallback', { reason: 'continuity-unavailable' });
        return null;
      }
      const media=await readDeltaRows<MediaRecord>(tx,MEDIA_PREFIX,change.media);
      const accounts=await readDeltaRows<StoredGoogleAccount>(tx,ACCOUNT_PREFIX,change.accounts);
      const projected = projectDeltaMedia(change,media,MEDIA_PREFIX,allowFolders);
      if(!projected)return null;
      const {upserts,removedMediaKeys,folderKeys,addedFolderKeys}=projected;
      const folders=await readDeltaRows<FolderRecord>(tx,FOLDER_PREFIX,[...folderKeys]);
      const folderUpserts=projectDeltaFolders(folders,FOLDER_PREFIX,folderKeys,addedFolderKeys);
      if(!folderUpserts)return null;
      const publicAccounts: StoredGoogleAccount[] = [];
      for (const id of change.accounts) {
        const account = accounts.get(ACCOUNT_PREFIX + id);
        if (!account || account.id !== id || typeof account.email !== 'string') return null;
        publicAccounts.push(account);
      }
      if (!this.catalogRevisionJournal.isQuiescent(generation)) return null;
      return { baseRevision, revision, mediaUpserts: upserts, removedMediaKeys,
        accountUpserts: projectPublicGoogleAccounts(publicAccounts), ...(folderUpserts.length?{folderUpserts}:{}) };
    });
    if (!result || !this.catalogRevisionJournal.isQuiescent(generation)) return null;
    if (await this.getCatalogRevision() !== result.revision ||
        !this.catalogRevisionJournal.isQuiescent(generation)) return null;
    const nextProof = signed&&secret?await issueDurableSnapshotProof(result.revision,'havana-cloud',secret):this.catalogRevisionJournal.certifySnapshot(result.revision, generation);
    if(signed&&(await this.getCatalogRevision()!==result.revision||!this.catalogRevisionJournal.isQuiescent(generation)))return null;
    return nextProof ? { ...result, snapshotProof: nextProof, ...(large?{largeDelta:true}:{}) } : null;
  }

  async renewCatalogProof(revision:string,proof:string):Promise<boolean>{
    return this.catalogRevisionJournal.renewSnapshot(revision,proof);
  }
  async durableArmReady(){return this.ctx.storage.transaction(inspectDurableArm);}

  /** Exact revision only; cold path repairs orphans. */
  async listDuplicateUploadCandidates(operation:'duplicates-upload'|'duplicates-analysis'|'duplicates-analysis-recheck'='duplicates-upload'): Promise<MediaRecord[]> {
    const generation=this.catalogRevisionJournal.generation;
    if(!this.catalogRevisionJournal.isQuiescent(generation))return this.listMedia(operation);
    const revision=await this.getCatalogRevision();
    if(!this.catalogRevisionJournal.isQuiescent(generation))return this.listMedia(operation);
    const key=JSON.stringify([generation,revision]);
    const snapshot=this.certifiedSnapshotReads.getVerified(key);
    if(snapshot)return snapshot.items;
    const cached=this.duplicateUploadReads.getVerified(key);
    if(cached)return cached;
    const items=await this.duplicateUploadReads.run(key,async()=>{
      const rows=await this.listMedia(operation);
      if(this.catalogRevisionJournal.isQuiescent(generation)&&await this.getCatalogRevision()===revision&&
         this.catalogRevisionJournal.isQuiescent(generation)){
        this.duplicateUploadReads.rememberVerified(key,rows);
      }
      return rows;
    });
    // On concurrent change, recover with the original read.
    if(!this.catalogRevisionJournal.isQuiescent(generation)||await this.getCatalogRevision()!==revision||
       !this.catalogRevisionJournal.isQuiescent(generation))return this.listMedia(operation);
    return items;
  }

  async listBootstrapAccounts(revision: string): Promise<PublicGoogleAccount[]> {
    return this.bootstrapAccountReads.run(revision, () => this.listGoogleAccounts());
  }
  async listBootstrapFolders(revision: string): Promise<FolderRecord[]> {
    return this.bootstrapFolderReads.run(revision, () => this.listFolders());
  }
  async listBootstrapMedia(revision: string): Promise<MediaRecord[]> {
    return this.bootstrapMediaReads.run(revision, () => this.listMedia());
  }

// endregion catalog-state
// region catalog-list
  async listMedia(auditOperation:'catalog-media-list'|'duplicates-analysis'|'duplicates-analysis-recheck'|'duplicates-upload'|'folder-delete'|'media-list'='catalog-media-list', knownFolders?: readonly FolderRecord[]): Promise<MediaRecord[]> {
    const absenceGeneration = this.legacyMediaAbsence.generation;
    const [mediaEntries, folderEntries] = await Promise.all([
      this.ctx.storage.list({ prefix: MEDIA_PREFIX }),
      knownFolders ? Promise.resolve(new Map(knownFolders.map(folder=>[folder.key,folder] as const))) : this.ctx.storage.list({ prefix: FOLDER_PREFIX }),
    ]);

    const validFolderKeys = new Set(
      Array.from(folderEntries.values()).map((value) => (value as FolderRecord).key),
    );
    console.info('hn-sql-scan', { operation: 'catalog-media-list', entries: mediaEntries.size, folders: folderEntries.size });
    this.auditScan('shared',auditOperation,mediaEntries,false,true);
    if (!knownFolders) this.auditScan('shared',auditOperation+'-folders',folderEntries);
    const records = Array.from(mediaEntries.values()).map((value) => value as MediaRecord);
    this.legacyMediaAbsence.rememberCompleteScan(absenceGeneration, records);
    const { visible, repairRecords } = projectVisibleCatalogMedia(records, validFolderKeys);
    if (knownFolders && repairRecords.length) return this.listMedia(auditOperation);
    const repairEntries = projectCatalogRepairEntries(repairRecords, MEDIA_PREFIX);

    // Keep bounded 100-row repair batches.
    if (repairEntries.length) {
      const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation();
      try {
        for (let index = 0; index < repairEntries.length; index += 100) {
          await this.withLegacyMediaMutation(async () => {
            const writes=Object.fromEntries(repairEntries.slice(index, index + 100));
            if(this.historyEnabled()){this.driveRunCache.clear();await this.writeFolderCatalog(writes);}
            else await this.ctx.storage.put(writes);
          });
        }
        if (repairEntries.length) {
          this.driveRunCache.clear();
          if(!this.historyEnabled())await this.catalogChanged();
        }
      } finally { endCatalogMutation(); }
    }

    return visible;
  }

  async listTrashedMedia(): Promise<MediaRecord[]> {
    const read = async () => {
      const entries = await this.ctx.storage.list({ prefix: MEDIA_PREFIX });
      this.auditScan('shared','trash-media-list',entries,false,true);
      const records = Array.from(entries.values()).map((value) => value as MediaRecord);
      return projectTrashedCatalogMedia(records);
    };
    // Reuse only a certified unchanged trash projection.
    const generation = this.catalogRevisionJournal.generation;
    if (!this.catalogRevisionJournal.isQuiescent(generation)) return read();
    const revision = await this.getCatalogRevision();
    if (!this.catalogRevisionJournal.isQuiescent(generation)) return read();
    const items = await this.trashReads.run(JSON.stringify([generation, revision]), async () =>
      await this.trashSnapshot.reuse(generation, revision,
        from => this.catalogRevisionJournal.collect(from, revision)?.media ?? null,
        keys => this.ctx.storage.get<MediaRecord>(keys.map(key => MEDIA_PREFIX + key)).then(rows =>
          keys.map(key => rows.get(MEDIA_PREFIX + key)))) ?? await read());
    if (!this.catalogRevisionJournal.isQuiescent(generation) ||
        await this.getCatalogRevision() !== revision ||
        !this.catalogRevisionJournal.isQuiescent(generation)) return read();
    this.trashSnapshot.remember(generation, revision, items);
    return items;
  }


  // Drime-specific transactional journal. No Google account lookup or token.
  // Explicit authenticated Trash read. Never seed the active gallery index
  // with a trashed record or use a client-provided remote locator here.
// endregion catalog-list
}
