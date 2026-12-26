import { mediaAuditScope } from '../sql-audit';
import type { MediaRecord } from '../../src/services/media-types';
import { DRIME_DELETE_PREFIX, catalogDrimeIdentity } from '../../integrations/drime/coordinator';
import { duplicateProvider, sameExactDuplicate } from '../duplicate-groups';
import { projectMediaMutationKeys, projectTrashedMediaRecord, projectMovedMediaRecord, projectMediaIndexedDeleteKeys } from '../catalog-views';
import { applyTrackedMediaProjection, commitTrackedMediaChange } from '../catalog-durable-history';
import { MEDIA_PREFIX, CATALOG_REVISION_KEY, remoteMediaIndexKey } from '../storage/keys';
import { CatalogReadStore } from './read-store';

export class CatalogWriteStore extends CatalogReadStore {
// region catalog-mutations
  async getMedia(key: string,kind?:'content'|'preview'|'thumbnail'): Promise<MediaRecord | null> {
    this.auditPoint(mediaAuditScope(key),kind?'delivery-'+kind:'media-by-id','readKeys');
    return await this.ctx.storage.get<MediaRecord>(`${MEDIA_PREFIX}${key}`) ?? null;
  }

  async updateMedia(record: MediaRecord): Promise<void> {
    const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation();
    try {
      this.driveRunCache.clear();
      await this.withLegacyMediaMutation(async () => {
        const key=MEDIA_PREFIX+record.key;
        if(this.historyEnabled())await commitTrackedMediaChange(this.ctx.storage,CATALOG_REVISION_KEY,[record.key],tx=>tx.put(key,record));
        else await this.ctx.storage.put(key,record);
        this.auditPoint(mediaAuditScope(record.key),'media-update','writeKeys');
      });
      if(this.historyEnabled())this.notifyCatalogChanged();else await this.catalogChanged();
    } finally { endCatalogMutation(); }
  }

  async deleteMedia(key: string): Promise<void> {
    const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation(key.startsWith('drime:')?'all':'google-only');
    try {
      this.driveRunCache.clear();
      const storageKey = `${MEDIA_PREFIX}${key}`;
      if(this.historyEnabled()){
        await commitTrackedMediaChange(this.ctx.storage,CATALOG_REVISION_KEY,null,async tx=>{const r=await tx.get<MediaRecord>(storageKey);await tx.delete(r?projectMediaIndexedDeleteKeys(storageKey,remoteMediaIndexKey(r.accountId,r.remoteId)):[storageKey]);});
        this.notifyCatalogChanged();return;
      }
      const record = await this.ctx.storage.get<MediaRecord>(storageKey);

      if (record) {
        const keys = projectMediaIndexedDeleteKeys(
          storageKey, remoteMediaIndexKey(record.accountId, record.remoteId),
        );
        await this.ctx.storage.delete(keys);
        await this.catalogChanged();
        return;
      }

      await this.ctx.storage.delete(storageKey);
      await this.catalogChanged();
    } finally { endCatalogMutation(); }
  }

  private async changeMediaRows(keys:string[],project:(record:MediaRecord)=>MediaRecord,batch=1):Promise<MediaRecord[]>{
    this.driveRunCache.clear();
    const selected=projectMediaMutationKeys(keys);
    const drime=(r:MediaRecord)=>r.storageProvider==='drime'||r.accountId.startsWith('drime:');
    if(this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1')return this.withLegacyMediaMutation(()=>applyTrackedMediaProjection(this.ctx.storage,CATALOG_REVISION_KEY,MEDIA_PREFIX,selected,project,async(tx,r,key)=>!drime(r)||!!catalogDrimeIdentity(r)&&!await tx.get(DRIME_DELETE_PREFIX+key),()=>this.notifyCatalogChanged(),batch));
    const changed:MediaRecord[]=[];
    for(const key of selected){
      const storageKey=MEDIA_PREFIX+key;
      const record=await this.ctx.storage.get<MediaRecord>(storageKey);
      if(!record)continue;
      if(drime(record)){
        const updated=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<MediaRecord>(storageKey);
          if(!current||!catalogDrimeIdentity(current)||await tx.get(DRIME_DELETE_PREFIX+key))return null;
          const next=project(current);
          await tx.put(storageKey,next);return next;
        });
        if(updated)changed.push(updated);
        continue;
      }
      const updated=project(record);
      await this.withLegacyMediaMutation(async () => {
        await this.ctx.storage.put(storageKey, updated);
      });
      changed.push(updated);
    }
    if(changed.length)await this.catalogChanged();
    return changed;
  }

  async trashMediaFast(
    keys: string[],
    trashedAt: string,
    clearFolderOnRestore = false,
  ): Promise<MediaRecord[]> {
    const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation();
    try {
      return await this.changeMediaRows(keys,record=>projectTrashedMediaRecord(record, trashedAt, clearFolderOnRestore));
    } finally { endCatalogMutation(); }
  }

  // Atomic duplicate review preserves one verified surviving original.
  async trashExactDuplicateCopies(keys:string[],keepKey:string,trashedAt:string):Promise<MediaRecord[]> {
    const end=this.catalogRevisionJournal.beginUntrackedMutation();
    try {
      const trashed=await this.withLegacyMediaMutation(()=>this.ctx.storage.transaction(async tx=>{
        const keep=await tx.get<MediaRecord>(MEDIA_PREFIX+keepKey);
        if(!keep||keep.trashedAt||keep.driveTrashed||await tx.get(DRIME_DELETE_PREFIX+keepKey)||
          (duplicateProvider(keep)==='drime'&&!catalogDrimeIdentity(keep)))return [];
        const result:MediaRecord[]=[];
        for(const key of projectMediaMutationKeys(keys)){
          if(key===keepKey)continue;
          const item=await tx.get<MediaRecord>(MEDIA_PREFIX+key);
          if(!item||item.trashedAt||item.driveTrashed||await tx.get(DRIME_DELETE_PREFIX+key)||
             (duplicateProvider(item)==='drime'&&!catalogDrimeIdentity(item))||
             !sameExactDuplicate(keep,item))continue;
          const next=projectTrashedMediaRecord(item,trashedAt,false);
          await tx.put(MEDIA_PREFIX+key,next);
          result.push(next);
        }
        if(result.length)await this.atomicMediaRevision(tx,result.map(item=>item.key));
        return result;
      }));
      if(trashed.length){this.driveRunCache.clear();this.notifyCatalogChanged();}
      return trashed;
    }finally{end();}
  }

  async moveMedia(keys: string[], folderKey: string | null): Promise<MediaRecord[]> {
    const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation();
    try {
      return await this.changeMediaRows(keys,record=>projectMovedMediaRecord(record, folderKey),32);
    } finally { endCatalogMutation(); }
  }

// endregion catalog-mutations
}
