import { DurableObject } from 'cloudflare:workers';
import { SqlAudit, storageAuditScope, mediaAuditScope, type AuditScope } from './sql-audit';
import { AUDIO_STORE_PREFIX, AUDIO_REMOTE_PREFIX, AUDIO_UPLOAD_CLEANUP_INTERVAL_MS, MAX_AUDIO_UPLOAD_BYTES, AUDIO_CHUNK_BYTES, isExpiredIncompleteAudioUpload, isAllowedAudioUpload, audioMimeType, matchesAudioUploadRoute, type AudioRecord } from './audio-upload-policy';
import { AUDIO_FOLDER_PREFIX, audioFolderNameIndexKey, audioFolderSubtreeKeys, normalizeAudioFolderName, type AudioFolderRecord } from './audio-folder-policy';
import { readCloudflareUsage } from './cloudflare-usage';
import { googleQuotaChanged, mergeGoogleQuotaObservation, type GoogleQuotaValues } from './account-quota';
import { projectPublicGoogleAccounts, projectSortedStoredGoogleAccounts } from './account-views';
import { DriveRunSnapshotCache } from './drive-run-cache';
import { isRecentDriveFullSync } from '../src/features/drive/schedule';
import { isMediaCatalogQuotaFailure, mediaCatalogRetryAfterSeconds, preferredMediaContentType, preferredMediaAcceptRanges, mediaAttachmentDisposition, projectedDriveMediaResponseHeaders, preferredDrivePreviewUrl, drivePreviewQuality, isImagePreviewContentType, privateMediaPreviewHeaders } from './media-delivery-projections';
import { normalizeDriveUploadName, normalizeDriveUploadSize, normalizeDriveUploadMimeType, normalizeDriveUploadFolderKey, normalizeDriveUploadEventName, isValidDriveUploadInput, eligibleDriveUploadAccounts, projectDriveUploadAccountSummary, projectDriveChunkResumeOffset, projectDriveUploadMediaRecord, needsNativeGoogleQuotaPreflight, parseNativeGoogleQuotaObservation } from './upload-request-projections';
import { driveAccountFolderKey, driveFolderKey, allowDriveAutoImport, projectDriveAccountRootFolder, driveParentFolderKey, resolveDriveParent, projectSyncedDriveFolder, isVisualDriveMimeType, isManuallyPlacedDriveMedia, safeDriveMediaSize, projectUpdatedDriveMedia, projectNewDriveMedia, expandHiddenDriveDescendants, projectHiddenDriveSyncFlags, shouldRemoveHiddenDriveMedia, shouldRemoveStaleDriveMedia, shouldRemoveHiddenDriveFolder, shouldRemoveStaleDriveFolder, projectFinishedDriveSyncAccount } from './drive-sync-projections';
import { handleOpfsVideoRequest, type OpfsVideoRecord } from './opfs-video-api';
import {videoSourceProof} from '../src/services/video-source-identity';
import { handleBookRequest } from './book-api';
import type { BookRecord } from '../src/services/book-types';
import type { MediaRecord } from '../src/services/media-types';
import { DRIME_CLEANUP_AGE_MS, DRIME_CLEANUP_LIMIT, isStaleIncompleteDrimeUpload } from '../integrations/drime/cleanup';
import { DRIME_DIRECT_V2_PREFIX, checkLegacyDrimeRecovery, beginDirectV2, validDirectPilotGeometry, validQuota, PreparedDirectWindows, ReadOnlyQuotaFlight } from '../integrations/drime/upload-admission';
import { directControl, handleDirectV2Request, type DirectCommand } from '../integrations/drime/direct/control';
import { nativeDrimeAllowsNew } from '../integrations/drime/native-admission';
import { handleDrimeDiagnostics } from '../integrations/drime/diagnostics';
import { inspectDirectDiagnosticPage } from '../integrations/drime/direct/diagnostics';
import { deliverDrimeMedia, deliverDrimeThumbnail, deliverDrimeDisplay, deliverDrimeDirectOriginal, deliverDrimeDirectThumbnail, drimeDirectIdentity, drimeCatalogOriginal, deliverDrimeCatalogThumbnail, type DrimeReadService } from '../integrations/drime/delivery';
import { DrimeReadAdmission, DrimeThumbnailMemory } from '../integrations/drime/read-admission';
import { DRIME_EDGE_PREFIX, deliverDrimeEdgeThumbnail, seedDrimeEdgeThumbnail, readDrimeCachedSnapshot, drimeSnapshotRecord, drimeDerivativeDescriptor } from '../integrations/drime/edge-thumbnail';
import { DrimeReadCatalogMemory, drimeCatalogUnavailableResponse } from '../integrations/drime/read-catalog-memory';
import { DISPLAY_JOURNAL_PREFIX, DRIME_DISPLAY_PILOT, finishDisplay, recoverDisplayReceipt, DisplayRecoveryAdmission, planDisplayDeletion, type DisplayJournal, type DisplayMutationPort, type DisplayRecoveryPort, type DisplayResult } from '../integrations/drime/display-preview';
import { DRIME_DELETE_PREFIX, DRIME_UPLOAD_PREFIX, DRIME_RESERVATION_KEY, DRIME_PART_BYTES, catalogDrimeIdentity, sameIdentity, validDrimeSpec, sameDrimeSpec, newDrimeJournal, claimDrimePart, ackDrimePart, completeDrimeParts, confirmedDrimeParts, safeDrimeRemote, projectDrimeMedia, chooseDrimeForUpload, publicDrimeJournal, inspectDrimeJournal, validDrimeThumbnailBytes, safeDrimeThumbnail, catalogDrimeThumbnail, DRIME_THUMB_MAX, type DrimeDeleteIntent, type DrimeUploadSpec, type DrimeUploadJournal, type DrimeMutationService } from '../integrations/drime/coordinator';
import { uploadSessionStorageKey, opfsActiveUploadPointerKey, projectSecondaryUploadWrites, matchesOpfsIndexedSession, projectLatestLegacyOpfsSession, shouldDeleteOpfsActivePointer, opfsVideoStorageKey, projectSortedOpfsVideoRecords, opfsUploadInitializationLeaseKey, isActiveOpfsUploadLease, projectOpfsUploadLease, isOwnedOpfsUploadLease } from './opfs-session-views';
import { clientHasCurrentCatalogVersion, hasReadableCatalogShape, validSnapshotCertificate } from '../src/services/catalog-conditional-version';
import { buildBootstrapCatalogResponse, classifyBootstrapStorageFailure } from './bootstrap-catalog';
import { buildExactDuplicateCatalogProjection, buildDuplicateUploadCheckProjection, normalizeDuplicateUploadCheck, duplicateProvider, sameExactDuplicate } from './duplicate-groups';
import { folderParentChangeError, buildFolderReorderProjection, nextFolderSiblingOrder, buildFolderGroupProjection, normalizeFolderCreateInput, normalizeFolderUpdateInput, normalizeFolderGroupKeys, buildFolderReparentProjection, projectSortedCatalogFolders, compareFolderDisplayOrder, buildHiddenDriveFolderWrites, projectHiddenDriveFolderIds, projectFolderStorageWrites, projectFolderStorageDeleteKeys } from './folder-validation';
import { normalizeMediaGroupRequest, normalizeMediaMoveRequest, validateMediaGroupCatalog } from './media-selection';
import { projectDeltaMedia, projectDeltaFolders, projectVisibleCatalogMedia, projectTrashedCatalogMedia, projectCatalogRepairEntries, mergeIdempotentMediaRecord, findLegacyMediaByRemoteId, projectMediaMutationKeys, projectTrashedMediaRecord, projectMovedMediaRecord, projectMediaRegistrationWrites, projectMediaIndexedDeleteKeys, projectProviderRemoteIndexKey, isDrimeCatalogAccount, validMediaProviderIdentity, classifyGoogleRemoteIndex, classifyNewGoogleImportIndex, planGoogleIndexBackfill, type GoogleIndexBackfillCandidate } from './catalog-views';
import { LegacyMediaAbsenceCache } from './legacy-media-lookup';
import { CatalogReadCoalescer, TrashSnapshotCache } from './catalog-read-coalescer';
import { CatalogRevisionJournal } from './catalog-revision-journal';
import {readNativeMaintenance,handleNativeMaintenance} from './native-maintenance';
import {readDeltaRows,writeTrackedCatalogRevision,writeFolderStructure,writeFolderCreation,writeAtomicMediaRevision,applyTrackedMediaProjection,commitTrackedMediaChange,projectSyncHistoryKeys,verifyDurableSnapshotProof,collectDurableCertifiedChange,issueDurableSnapshotProof,certifyDurableFullSnapshot,inspectDurableArm,CATALOG_BARRIER_KEY,canRecoverCatalogHistory} from './catalog-durable-history';

interface StoredGoogleAccount {
  id: string;
  email: string;
  displayName: string;
  refreshToken: string;
  quotaLimit: number | null;
  quotaUsage: number | null;
  connectedAt: string;
  lastOAuthAuthorizationAt?: string | null;
  driveScope?: string;
  fullDriveAccess?: boolean;
  rootRemoteId?: string | null;
  lastSyncAt?: string | null;
}

interface PublicGoogleAccount {
  id: string;
  email: string;
  displayName: string;
  quotaLimit: number | null;
  quotaUsage: number | null;
  connectedAt: string;
  lastOAuthAuthorizationAt?: string | null;
  driveScope?: string;
  fullDriveAccess?: boolean;
  rootRemoteId?: string | null;
  lastSyncAt?: string | null;
}

interface FolderRecord {
  key: string;
  name: string;
  parentKey: string | null;
  createdAt: string;
  sortOrder?: number;
  manualParent?: boolean;
  source?: 'app' | 'google-drive';
  sourceAccountId?: string;
  sourceRemoteId?: string;
  driveSyncRunId?: string;
}

interface UploadSessionRecord {
  key: string;
  sessionUrl: string;
  accountId: string;
  accountEmail: string;
  accountDisplayName: string;
  fileName: string;
  mimeType: string;
  size: number;
  folderKey?: string | null;
  eventName?: string;
  remoteId?: string;
  remoteName?: string;
  remoteSize?: number;
  remoteMimeType?: string;
  createdAt: string;
  category?: 'audio';
  nativeAudio?: true;
  opfsSourceKey?: string;
  opfsOriginalSize?: number;
  opfsSourceProof?: string;
}

interface LoginState {
  failures: number;
  blockedUntil: number;
}

interface Env {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  APP_ACCESS_PASSWORD?: string;
  App_access_password?: string;
  CF_ANALYTICS_TOKEN?: string;
  CF_ANALYTICS_ACCOUNT_ID?: string;
  CF_ANALYTICS_NAMESPACE_ID?: string;
  GOOGLE_ACCOUNTS: DurableObjectNamespace<GoogleAccountStore>;
  DRIME_STORAGE?: DrimeReadService & DrimeMutationService & Partial<DisplayMutationPort & DisplayRecoveryPort> & { deleteDisplayEntry?(original: {remoteId:string;remoteHash:string;size:number},preview: NonNullable<MediaRecord['drimeDisplayPreview']>):Promise<{deleted:boolean}>; getQuota(): Promise<unknown>; testStorage(): Promise<unknown> };
  DRIME_DISPLAY_PREVIEW_ENABLED?: string;
  DRIME_WRITE_ENABLED?: string;
  DRIME_NATIVE_WRITE_ENABLED?: string;
  DRIME_NATIVE_PILOT_MIB?: string;
  DRIME_DIRECT_V2_ENABLED?: string;
  GOOGLE_INDEX_BACKFILL_ENABLED?: string;
  CATALOG_DELTA_ENABLED?: string;
  CATALOG_DURABLE_HISTORY_WRITE_ENABLED?:string;
  CATALOG_DURABLE_PROOF_SECRET?:string;
  CATALOG_DURABLE_ARM_ENABLED?:string;
  GOOGLE_AUTO_FULL_SYNC_PAUSED?:string;
  NATIVE_GOOGLE_DIRECT_INDEX_ENABLED?: string;
}

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
const ACCOUNT_PREFIX = 'google:';
const MEDIA_PREFIX = 'media:';
const NATIVE_FRESH_PREFIX = 'native-fresh-google:';
const NATIVE_FRESH_TTL_MS = 7 * 24 * 60 * 60_000;
type NativeFreshReceipt = { accountId: string; remoteId: string; size: number; expiresAt: number };
const CATALOG_REVISION_KEY = 'meta:catalog-revision';
const REMOTE_MEDIA_PREFIX = 'remote-media:';
const FOLDER_PREFIX = 'folder:';
const BOOK_PREFIX = 'book:';
const HIDDEN_DRIVE_FOLDER_PREFIX = 'hidden-drive-folder:';
const DRIVE_FOLDER_PARENT_PREFIX = 'drive-folder-parent:';
const AUTO_DRIVE_SYNC_CUTOFF_PREFIX = 'auto-drive-sync-cutoff:';
const UPLOAD_PREFIX = 'upload:';
const AUDIO_UPLOAD_CLEANUP_NEXT_AT_KEY = 'meta:audio-upload-cleanup-next-at';
const SESSION_COOKIE = 'hn_cloud_session';
const SESSION_SECONDS = 60 * 60 * 24 * 365;
const DEVICE_TOKEN_SECONDS = 60 * 60 * 24 * 365 * 5;
const LOGIN_LIMIT = 5;
const LOGIN_BLOCK_MS = 15 * 60 * 1000;
const encoder = new TextEncoder();

interface DriveSyncFile {
  id: string;
  name?: string;
  mimeType?: string;
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
  parents?: string[];
  md5Checksum?: string;
  sha256Checksum?: string;
}

function remoteMediaIndexKey(accountId: string, remoteId: string) {
  return projectProviderRemoteIndexKey(accountId, remoteId, REMOTE_MEDIA_PREFIX);
}

export class GoogleAccountStore extends DurableObject<Env> {
  private readonly sqlAudit = new SqlAudit();
  private auditScope(scope:AuditScope):AuditScope{return storageAuditScope(this.ctx.id.name,scope);}
  private auditScan(scope:AuditScope,operation:string,entries:ReadonlyMap<string,unknown>,bounded=false,media=false){
    this.sqlAudit.scan(this.auditScope(scope),operation,entries,bounded,media);
  }
  private auditPoint(scope:AuditScope,operation:string,kind:'readKeys'|'writeKeys'|'deleteKeys',count=1){
    this.sqlAudit.point(this.auditScope(scope),operation,kind,count);
  }
  private readonly drimeReadAdmission = new DrimeReadAdmission();
  private readonly drimeThumbnailMemory = new DrimeThumbnailMemory();
  private async readDrimeDerivative(media:MediaRecord,display:boolean,trustedCatalog=false):Promise<Response>{
    return this.drimeThumbnailMemory.read(media,async()=>{
      const retry=this.drimeReadAdmission.admit('thumbnail');
      if(retry>0)return json({error:'drime_read_deferred'},{status:429,headers:{'retry-after':String(retry),'cache-control':'private, no-store','x-hn-drime-admission':'local'}});
      const response=display
        ? await deliverDrimeDisplay(this.env.DRIME_STORAGE,media)
        : trustedCatalog ? await deliverDrimeCatalogThumbnail(this.env.DRIME_STORAGE,media) : await deliverDrimeThumbnail(this.env.DRIME_STORAGE,media);
      if(response.status===429)this.drimeReadAdmission.cooldown(Number(response.headers.get('retry-after')||60));
      else if(response.status===200)this.drimeReadAdmission.success();
      return response;
    },Date.now(),display);
  }
  async readDrimeThumbnail(media:MediaRecord,trustedCatalog=false):Promise<Response>{
    return this.readDrimeDerivative(media,false,trustedCatalog);
  }
  async readDrimeDisplay(media:MediaRecord):Promise<Response>{
    return this.readDrimeDerivative(media,true);
  }
  async admitDrimeRead(kind: 'thumbnail'|'media'): Promise<number> { return this.drimeReadAdmission.admit(kind); }
  async noteDrimeReadCooldown(seconds: number): Promise<void> { this.drimeReadAdmission.cooldown(seconds); }
  private readonly driveRunCache = new DriveRunSnapshotCache<FolderRecord, MediaRecord>();
  private readonly legacyMediaAbsence = new LegacyMediaAbsenceCache();
  private readonly opfsSessionAbsence = new LegacyMediaAbsenceCache();
  private readonly catalogRevisionJournal = new CatalogRevisionJournal();
  private readonly drimeReadCatalog = new DrimeReadCatalogMemory();
  private googleIndexBackfill: {
    token: string; revision: string; generation: number; expiresAt: number;
    candidates: GoogleIndexBackfillCandidate[]; offset: number;
  } | null = null;
  private googleIndexBackfillBusy = false;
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

  private async withLegacyMediaMutation<T>(write: () => Promise<T>): Promise<T> {
    const end = this.legacyMediaAbsence.beginUnindexedWrite();
    try { return await write(); } finally { end(); }
  }

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  async getCatalogRevision(): Promise<string> {
    this.auditPoint('shared','catalog-revision','readKeys');
    return await this.ctx.storage.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
  }
  private notifyCatalogChanged(): void {
    for(const ws of this.ctx.getWebSockets('catalog')){
      try{
        const expires=ws.deserializeAttachment() as number;
        if(!Number.isFinite(expires)||expires<=Date.now()){ws.close(1008,'Session expired');continue;}
        ws.send('catalog-changed');
      }catch{try{ws.close(1011,'Reconnect');}catch{}}
    }
  }
  async fetch(request:Request):Promise<Response>{
    const url=new URL(request.url);
    if(url.pathname!=='/api/catalog/events'||request.method!=='GET'||
      request.headers.get('upgrade')?.toLowerCase()!=='websocket'||
      request.headers.get('origin')!==url.origin||!await isAuthenticated(request,this.env)){
      return new Response(null,{status:403});
    }
    if(this.ctx.getWebSockets('catalog').length>=32)return new Response(null,{status:429});
    const expires=Number(readCookie(request,SESSION_COOKIE)?.split('.')[1])*1000;
    if(!Number.isFinite(expires)||expires<=Date.now())return new Response(null,{status:401});
    const pair=new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1],['catalog']);
    pair[1].serializeAttachment(expires);
    return new Response(null,{status:101,webSocket:pair[0]});
  }
  async webSocketMessage(ws:WebSocket,_message:string|ArrayBuffer):Promise<void>{
    // This channel is server-to-client only.
    ws.close(1008,'Read-only channel');
  }
  async webSocketClose(ws:WebSocket):Promise<void>{
    try{ws.close();}catch{}
  }
  async webSocketError(ws:WebSocket):Promise<void>{
    try{ws.close(1011,'Reconnect');}catch{}
  }
  private async catalogChanged(): Promise<void> {
    await this.ctx.storage.put(CATALOG_REVISION_KEY, crypto.randomUUID());
    this.auditPoint('shared','catalog-revision','writeKeys');
    this.notifyCatalogChanged();
  }

  async upsertGoogleAccount(account: StoredGoogleAccount): Promise<void> {
    const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation(account.id.startsWith('drime:')?'all':'google-only');
    try {
      await this.writeFolderCatalog({[ACCOUNT_PREFIX+account.id]:account});
      this.auditPoint('drive','account-upsert','writeKeys');
    } finally { endCatalogMutation(); }
  }

  async getStoredGoogleAccountsByIds(ids: string[]): Promise<StoredGoogleAccount[]> {
    const keys = [...new Set(ids)].map(id => ACCOUNT_PREFIX + id);
    if (!keys.length) return [];
    const entries = await this.ctx.storage.get<StoredGoogleAccount>(keys);
    this.auditPoint('drive','account-batch','readKeys',keys.length);
    return projectSortedStoredGoogleAccounts(entries.values());
  }

  // Atomic quota batch preserves concurrent account edits.
  async applyGoogleQuotaObservations(observations: Array<{ account: StoredGoogleAccount; next: GoogleQuotaValues }>): Promise<void> {
    if (!observations.length) return;
    const changed = await this.ctx.storage.transaction(async tx => {
      const keys = [...new Set(observations.map(entry => ACCOUNT_PREFIX + entry.account.id))];
      const records = await tx.get<StoredGoogleAccount>(keys);
      const writes: Record<string, StoredGoogleAccount | string> = {};
      for (const { account, next } of observations) {
        const key = ACCOUNT_PREFIX + account.id;
        const merged = mergeGoogleQuotaObservation(records.get(key), account, next);
        if (merged) writes[key] = merged;
      }
      if (!Object.keys(writes).length) return null;
      const from = await tx.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
      const to = crypto.randomUUID();
      await tx.put(writes);
      if(this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1')await writeTrackedCatalogRevision(tx,CATALOG_REVISION_KEY,from,to,{media:[],accounts:Object.keys(writes).map(key=>key.slice(ACCOUNT_PREFIX.length))});
      else await tx.put(CATALOG_REVISION_KEY, to);
      return { from, to, accounts: Object.keys(writes).map(key => key.slice(ACCOUNT_PREFIX.length)) };
    });
    if (changed) {
      this.catalogRevisionJournal.record(changed.from, changed.to, { media: [], accounts: changed.accounts });
      this.notifyCatalogChanged();
    }
  }

  async listGoogleAccounts(): Promise<PublicGoogleAccount[]> {
    const entries = await this.ctx.storage.list({ prefix: ACCOUNT_PREFIX });
    this.auditScan('drive','list-google-accounts',entries);

    const records = Array.from(entries.values()).map((value) => value as StoredGoogleAccount);
    return projectPublicGoogleAccounts(records);
  }

  async listStoredGoogleAccounts(): Promise<StoredGoogleAccount[]> {
    const entries = await this.ctx.storage.list({ prefix: ACCOUNT_PREFIX });
    this.auditScan('drive','list-stored-google-accounts',entries);

    const records = Array.from(entries.values()).map((value) => value as StoredGoogleAccount);
    return projectSortedStoredGoogleAccounts(records);
  }

  async getStoredGoogleAccount(id: string,delivery=false): Promise<StoredGoogleAccount | null> {
    this.auditPoint('drive',delivery?'delivery-account':'account-by-id','readKeys');
    return await this.ctx.storage.get<StoredGoogleAccount>(`${ACCOUNT_PREFIX}${id}`) ?? null;
  }

  private readonly googleDeliveryAccounts = new Map<string,{refreshToken:string;generation:number;expires:number}>();
  async getGoogleDeliveryAccount(id:string):Promise<{refreshToken:string}|null>{
    const generation=this.catalogRevisionJournal.generation;
    const now=Date.now();
    const cached=this.googleDeliveryAccounts.get(id);
    if(cached&&cached.generation===generation&&cached.expires>now&&this.catalogRevisionJournal.isQuiescent(generation))return {refreshToken:cached.refreshToken};
    this.googleDeliveryAccounts.delete(id);
    const account=await this.getStoredGoogleAccount(id,true);
    if(!account)return null;
    if(this.catalogRevisionJournal.isQuiescent(generation)){
      if(this.googleDeliveryAccounts.size>=32)this.googleDeliveryAccounts.clear();
      this.googleDeliveryAccounts.set(id,{refreshToken:account.refreshToken,generation,expires:now+30_000});
    }
    return {refreshToken:account.refreshToken};
  }

  // Preserve hidden Drive folder IDs across imports.
  async markDriveFoldersHidden(folders: FolderRecord[]): Promise<void> {
    const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation();
    try {
      this.driveRunCache.clear();
      const updates = buildHiddenDriveFolderWrites(folders, HIDDEN_DRIVE_FOLDER_PREFIX);
      if (Object.keys(updates).length) {
        await this.writeFolderCatalog(updates);
      }
    } finally { endCatalogMutation(); }
  }

  async getHiddenDriveFolderIds(accountId: string): Promise<Set<string>> {
    const prefix = `${HIDDEN_DRIVE_FOLDER_PREFIX}${accountId}:`;
    const entries = await this.ctx.storage.list({ prefix });
    this.auditScan('drive','hidden-drive-folders',entries);
    return projectHiddenDriveFolderIds(entries.keys(), prefix);
  }

  async getAutoDriveSyncCutoff(accountId: string): Promise<string> {
    const key = `${AUTO_DRIVE_SYNC_CUTOFF_PREFIX}${accountId}`;
    const existing = await this.ctx.storage.get<string>(key);
    if (existing) return existing;
    const cutoff = new Date().toISOString();
    await this.ctx.storage.put(key, cutoff);
    return cutoff;
  }

  private async writeFolderCatalog(writes:Record<string,unknown>|string[]){
    await writeFolderStructure(this.ctx.storage,CATALOG_REVISION_KEY,writes,this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1');
    this.auditPoint('shared','catalog-revision','writeKeys');this.notifyCatalogChanged();
  }
  async registerFolder(record: FolderRecord): Promise<void> {
    const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation();
    try {
      this.driveRunCache.clear();
      await writeFolderCreation(this.ctx.storage,CATALOG_REVISION_KEY,FOLDER_PREFIX,record,this.historyEnabled());
      this.auditPoint('shared','catalog-revision','writeKeys');this.notifyCatalogChanged();
    } finally { endCatalogMutation(); }
  }

  async updateFolder(record: FolderRecord): Promise<void> {
    const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation();
    try {
      this.driveRunCache.clear();
      await this.writeFolderCatalog({[FOLDER_PREFIX+record.key]:record});
    } finally { endCatalogMutation(); }
  }

  async updateFolders(records: FolderRecord[]): Promise<void> {
    const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation();
    try {
      this.driveRunCache.clear();
      if (!records.length) return;
      const writes = projectFolderStorageWrites(records, FOLDER_PREFIX);
      await this.writeFolderCatalog(writes);
    } finally { endCatalogMutation(); }
  }

  async deleteFolders(keys: string[]): Promise<void> {
    const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation();
    try {
      this.driveRunCache.clear();
      const storageKeys = projectFolderStorageDeleteKeys(keys, FOLDER_PREFIX);
      if (!storageKeys.length) return;
      await this.writeFolderCatalog(storageKeys);
    } finally { endCatalogMutation(); }
  }

  // Point folder admission.
  async getFolder(key: string): Promise<FolderRecord | null> {
    this.auditPoint('shared','folder-by-id','readKeys');
    const record = await this.ctx.storage.get<FolderRecord>(FOLDER_PREFIX + key);
    return record?.key === key ? record : null;
  }

  async listFolders(): Promise<FolderRecord[]> {
    const entries = await this.ctx.storage.list({ prefix: FOLDER_PREFIX });
    this.auditScan('shared','list-folders',entries);

    return projectSortedCatalogFolders(
      Array.from(entries.values()).map((value) => value as FolderRecord),
    );
  }

  // BOOKS metadata lives in its own Durable Object namespace prefix.
  // No catalog revision, Drive writes, thumbnails or offline cache mutations.
  async listBooks(): Promise<BookRecord[]> {
    const entries = await this.ctx.storage.list<BookRecord>({ prefix: BOOK_PREFIX });
    this.auditScan('books','list-books',entries);
    return [...entries.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async getBook(id: string): Promise<BookRecord | null> {
    this.auditPoint('books','book-by-id','readKeys');
    return await this.ctx.storage.get<BookRecord>(BOOK_PREFIX + id) ?? null;
  }
  async saveBook(record: BookRecord): Promise<void> {
    await this.ctx.storage.put(BOOK_PREFIX + record.id, record);
    this.auditPoint('books','book-save','writeKeys');
  }

  async registerMedia(record: MediaRecord): Promise<void> {
    if (!validMediaProviderIdentity(record)) throw new Error('invalid_media_provider_identity');
    // Protect Drime keys even on generic registration.
    const endDrimeOverwrite=record.key.startsWith('drime:')?this.drimeReadCatalog.begin(record.key):null;
    try {
    this.driveRunCache.clear();
    const writes = projectMediaRegistrationWrites(
      record, MEDIA_PREFIX, remoteMediaIndexKey(record.accountId, record.remoteId),
    );
    this.legacyMediaAbsence.noteIndexedWrite(record.accountId, record.remoteId);
    const transition = await this.ctx.storage.transaction(async tx => {
      const from = await tx.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
      const to = crypto.randomUUID();
      await tx.put(writes);
      if(this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1')await writeTrackedCatalogRevision(tx,CATALOG_REVISION_KEY,from,to,{media:[record.key],accounts:[]});
      else await tx.put(CATALOG_REVISION_KEY, to);
      return { from, to };
    });
    this.legacyMediaAbsence.noteIndexedWrite(record.accountId, record.remoteId);
    this.auditPoint(mediaAuditScope(record.key),'media-registration','readKeys');
    this.auditPoint(mediaAuditScope(record.key),'media-registration','writeKeys',Object.keys(writes).length+1);
    this.catalogRevisionJournal.record(transition.from, transition.to, { media: [record.key], accounts: [] });
    this.notifyCatalogChanged();
    } finally {endDrimeOverwrite?.();}
  }

  /** Internal maintenance RPC only. Prepare one bounded complete snapshot;
   * no write, no HTTP route, no automatic activation or completion marker.
   */
  async prepareGoogleIndexBackfill() {
    if (this.env.GOOGLE_INDEX_BACKFILL_ENABLED !== '1') return { status: 'disabled' as const };
    if (this.googleIndexBackfillBusy) return { status: 'busy' as const };
    this.googleIndexBackfillBusy = true;
    this.googleIndexBackfill = null;
    try {
      const generation = this.legacyMediaAbsence.generation;
      if (!this.legacyMediaAbsence.isQuiescentGeneration(generation)) return { status: 'restart' as const };
      const snapshot = await this.ctx.storage.transaction(async tx => {
        const revision = await tx.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
        const rows = await tx.list<MediaRecord>({ prefix: MEDIA_PREFIX, limit: 20_001 });
        this.auditScan('drive','remote-index-backfill',rows,true,true);
        const plan = planGoogleIndexBackfill(rows.entries(), MEDIA_PREFIX, REMOTE_MEDIA_PREFIX);
        return { revision, plan };
      });
      if (!this.legacyMediaAbsence.isQuiescentGeneration(generation)) return { status: 'restart' as const };
      if (!snapshot.plan) return { status: 'limit' as const };
      const { candidates, scanned, invalid, excluded, ambiguousGroups } = snapshot.plan;
      const token = crypto.randomUUID();
      this.googleIndexBackfill = {
        token, revision: snapshot.revision, generation, expiresAt: Date.now() + 10 * 60_000,
        candidates, offset: 0,
      };
      return { status: 'prepared' as const, token, scanned, invalid, excluded, ambiguousGroups, candidates: candidates.length };
    } finally {
      this.googleIndexBackfillBusy = false;
    }
  }

  /** Advance only the server-owned cursor; at most 64 absent index writes.
   * Existing pointers (even stale ones) and every media record remain untouched.
   */
  async applyGoogleIndexBackfillPage(token: string) {
    if (this.env.GOOGLE_INDEX_BACKFILL_ENABLED !== '1') return { status: 'disabled' as const };
    if (this.googleIndexBackfillBusy) return { status: 'busy' as const };
    const session = this.googleIndexBackfill;
    if (!session || session.token !== token) return { status: 'restart' as const };
    const usable = () => Date.now() < session.expiresAt &&
      this.legacyMediaAbsence.isQuiescentGeneration(session.generation);
    if (!usable()) {
      this.googleIndexBackfill = null;
      return { status: 'restart' as const };
    }
    this.googleIndexBackfillBusy = true;
    try {
      const page = session.candidates.slice(session.offset, session.offset + 64);
      const result = await this.ctx.storage.transaction(async tx => {
        if (!usable() || (await tx.get<string>(CATALOG_REVISION_KEY) ?? 'legacy') !== session.revision) return null;
        const indexes = page.length
          ? await tx.get<unknown>(page.map(record => record.indexKey)) : new Map<string, unknown>();
        const missing = page.filter(record => !indexes.has(record.indexKey));
        const records = missing.length
          ? await tx.get<MediaRecord>(missing.map(record => record.storageKey)) : new Map<string, MediaRecord>();
        const writes: Record<string, string> = {};
        for (const candidate of missing) {
          const current = records.get(candidate.storageKey);
          if (!current || current.key !== candidate.key || current.accountId !== candidate.accountId ||
              current.remoteId !== candidate.remoteId ||
              classifyGoogleRemoteIndex(current, candidate.storageKey, MEDIA_PREFIX, undefined, undefined) !== 'missing') return null;
          writes[candidate.indexKey] = candidate.key;
        }
        if (!usable()) return null;
        if (Object.keys(writes).length) await tx.put(writes);
        return { written: Object.keys(writes).length, preserved: page.length - missing.length };
      });
      if (!result) {
        this.googleIndexBackfill = null;
        return { status: 'restart' as const };
      }
      session.offset += page.length;
      const done = session.offset === session.candidates.length;
      if (done) this.googleIndexBackfill = null;
      return { status: done ? 'pass_finished' as const : 'page' as const, ...result,
        processed: session.offset, total: session.candidates.length };
    } catch (error) {
      this.googleIndexBackfill = null;
      throw error;
    } finally {
      this.googleIndexBackfillBusy = false;
    }
  }

  /** Internal, bounded, read-only migration audit. Not an HTTP endpoint.
   * Results are diagnostic; a page never certifies the whole catalog.
   * No repair, migration marker, provider operation, or revision write.
   */
  async auditGoogleRemoteIndexes(cursor: string | null = null, expectedRevision: string | null = null) {
    if (cursor !== null && (!cursor.startsWith(MEDIA_PREFIX) || cursor.length > 2048 || expectedRevision === null)) {
      throw new Error('invalid_index_audit_cursor');
    }
    const pageSize = 64;
    return this.ctx.storage.transaction(async tx => {
      const revision = await tx.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
      if (expectedRevision !== null && expectedRevision !== revision) {
        return { status: 'restart' as const, revision, nextCursor: null };
      }
      const entries = await tx.list<MediaRecord>({
        prefix: MEDIA_PREFIX,
        ...(cursor === null ? {} : { startAfter: cursor }),
        limit: pageSize + 1,
      });
      const rows = [...entries.entries()].slice(0, pageSize);
      this.auditScan('drive','remote-index-audit',entries,true,true);
      const counts = { excluded: 0, invalid: 0, missing: 0, valid: 0, conflict: 0, stale: 0 };
      const indexKeys = new Set<string>();
      for (const [key, record] of rows) {
        if (classifyGoogleRemoteIndex(record, key, MEDIA_PREFIX, undefined, undefined) === 'missing') {
          indexKeys.add(remoteMediaIndexKey(record.accountId, record.remoteId));
        }
      }
      const indexes = indexKeys.size ? await tx.get<string>([...indexKeys]) : new Map<string, string>();
      const targetKeys = new Set<string>();
      for (const [key, record] of rows) {
        if (classifyGoogleRemoteIndex(record, key, MEDIA_PREFIX, undefined, undefined) !== 'missing') continue;
        const indexedKey = indexes.get(remoteMediaIndexKey(record.accountId, record.remoteId));
        if (typeof indexedKey === 'string' && indexedKey && indexedKey !== record.key) {
          targetKeys.add(MEDIA_PREFIX + indexedKey);
        }
      }
      const targets = targetKeys.size ? await tx.get<MediaRecord>([...targetKeys]) : new Map<string, MediaRecord>();
      for (const [key, record] of rows) {
        const initial = classifyGoogleRemoteIndex(record, key, MEDIA_PREFIX, undefined, undefined);
        if (initial !== 'missing') { counts[initial]++; continue; }
        const indexedKey = indexes.get(remoteMediaIndexKey(record.accountId, record.remoteId));
        const target = typeof indexedKey === 'string' ? targets.get(MEDIA_PREFIX + indexedKey) : undefined;
        counts[classifyGoogleRemoteIndex(record, key, MEDIA_PREFIX, indexedKey, target)]++;
      }
      return {
        status: 'page' as const, revision, scanned: rows.length, counts,
        nextCursor: entries.size > pageSize ? rows[rows.length - 1][0] : null,
      };
    });
  }

  async getMediaByRemoteId(accountId: string, remoteId: string): Promise<MediaRecord | null> {
    const indexKey = remoteMediaIndexKey(accountId, remoteId);
    const indexedMediaKey = await this.ctx.storage.get<string>(indexKey);
    this.auditPoint(isDrimeCatalogAccount(accountId)?'drime':'drive','remote-index','readKeys');

    if (indexedMediaKey) {
      const indexed = await this.ctx.storage.get<MediaRecord>(`${MEDIA_PREFIX}${indexedMediaKey}`);
      this.auditPoint(isDrimeCatalogAccount(accountId)?'drime':'drive','remote-index-target','readKeys');
      if (indexed && indexed.accountId === accountId && indexed.remoteId === remoteId && validMediaProviderIdentity(indexed)) return indexed;
      await this.ctx.storage.delete(indexKey);
    }

    // Drime has no legacy records. A new remote ID never scans Google's entire catalog.
    if (isDrimeCatalogAccount(accountId)) return null;

    // A stale index always uses the original compatibility path.
    if (!indexedMediaKey && this.legacyMediaAbsence.definitelyAbsent(accountId, remoteId)) return null;

    // Revalidate known historical keys atomically; never return cached media.
    if(!indexedMediaKey){
      const knownGeneration=this.legacyMediaAbsence.generation;
      const knownKey=this.legacyMediaAbsence.firstKnownKey(accountId,remoteId);
      if(knownKey){
        const recovered=await this.ctx.storage.transaction(async tx=>{
          if(!this.legacyMediaAbsence.isQuiescentGeneration(knownGeneration)||await tx.get(indexKey)!==undefined)return null;
          const row=await tx.get<MediaRecord>(MEDIA_PREFIX+knownKey);
          if(!row||row.key!==knownKey||row.accountId!==accountId||row.remoteId!==remoteId||!validMediaProviderIdentity(row)||
             !this.legacyMediaAbsence.isQuiescentGeneration(knownGeneration))return null;
          await tx.put(indexKey,row.key);
          return row;
        });
        if(recovered){this.auditPoint('drive','legacy-known-key','writeKeys');return recovered;}
      }
    }

    // Legacy scan preserves order and index backfill.
    const generation = this.legacyMediaAbsence.generation;
    const entries = await this.ctx.storage.list({ prefix: MEDIA_PREFIX });
    // A fixed numeric diagnostic; no keys, names, credentials or SQL writes.
    console.info('hn-sql-scan', { operation: 'legacy-remote-lookup', entries: entries.size });
    this.auditScan('drive','legacy-remote-lookup',entries,false,true);
    this.legacyMediaAbsence.rememberCompleteScan(generation, entries.values() as Iterable<MediaRecord>);
    const legacy = findLegacyMediaByRemoteId(
      entries.values() as Iterable<MediaRecord>, accountId, remoteId,
    );
    if (legacy) {
      await this.ctx.storage.put(indexKey, legacy.key);
      this.auditPoint('drive','remote-index-backfill','writeKeys');
      return legacy;
    }

    return null;
  }

  async registerMediaIdempotent(record: MediaRecord): Promise<MediaRecord> {
    if (!validMediaProviderIdentity(record)) throw new Error('invalid_media_provider_identity');
    const existing = await this.getMediaByRemoteId(record.accountId, record.remoteId);
    if (!existing) {
      await this.registerMedia(record);
      return record;
    }

    const merged = mergeIdempotentMediaRecord(existing, record);
    // A confirmed retry with identical stored metadata must not publish a
    // new catalog revision or trigger a gallery refresh on every device.
    if (JSON.stringify(merged) === JSON.stringify(existing)) return existing;

    await this.registerMedia(merged);
    return merged;
  }

  /** Reserve a provider-generated unused identity before disclosing the upload session.
   * No catalog scan, no change to the revision, no provider credentials in the receipt.
   */
  async reserveFreshNativeGoogleIdentity(accountId: string, remoteId: string, size: number) {
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(remoteId) || !Number.isSafeInteger(size) || size <= 0 ||
        !accountId || accountId.startsWith('drime:')) return false;
    const indexKey = remoteMediaIndexKey(accountId, remoteId);
    const receiptKey = NATIVE_FRESH_PREFIX + indexKey;
    return this.ctx.storage.transaction(async tx => {
      if (await tx.get(indexKey) !== undefined || await tx.get(receiptKey) !== undefined) return false;
      const receipt: NativeFreshReceipt = { accountId, remoteId, size, expiresAt: Date.now() + NATIVE_FRESH_TTL_MS };
      await tx.put(receiptKey, receipt);
      return true;
    });
  }

  /** A provider-reserved identity can never belong to a preexisting legacy file.
   * Consume the receipt and write index, media, revision in ONE transaction.
   * Existing/old sessions use the legacy idempotent path; a receipt without
   * verified provider metadata must wait rather than invent a successful upload.
   */
  async registerFreshNativeGoogleMedia(record: MediaRecord, confirmed: { id?: string; size?: string; trashed?: boolean } | null) {
    if (!validMediaProviderIdentity(record) || record.accountId.startsWith('drime:')) return { kind: 'legacy' as const };
    const indexKey = remoteMediaIndexKey(record.accountId, record.remoteId);
    const receiptKey = NATIVE_FRESH_PREFIX + indexKey;
    const transition = await this.ctx.storage.transaction(async tx => {
      const receipt = await tx.get<NativeFreshReceipt>(receiptKey);
      if (!receipt || receipt.expiresAt <= Date.now()) return { kind: 'legacy' as const };
      if (receipt.accountId !== record.accountId || receipt.remoteId !== record.remoteId ||
          confirmed?.id !== receipt.remoteId || confirmed.trashed !== false ||
          Number(confirmed.size) !== receipt.size || record.size !== receipt.size) return { kind: 'pending' as const };
      const pointer = await tx.get<string>(indexKey);
      if (pointer !== undefined) {
        // Preserve concurrent Drive imports; return only a verified canonical row.
        const existing = typeof pointer === 'string' && pointer ? await tx.get<MediaRecord>(MEDIA_PREFIX + pointer) : undefined;
        if (!existing || existing.key !== pointer || existing.accountId !== record.accountId ||
            existing.remoteId !== record.remoteId || !validMediaProviderIdentity(existing)) return { kind: 'pending' as const };
        await tx.delete(receiptKey);
        return { kind: 'registered' as const, item: existing };
      }
      if (await tx.get(MEDIA_PREFIX + record.key) !== undefined) return { kind: 'pending' as const };
      const folderExists = !record.folderKey || Boolean(await tx.get<FolderRecord>(FOLDER_PREFIX + record.folderKey));
      const item = folderExists ? record : projectTrashedMediaRecord(record, new Date().toISOString(), true);
      const from = await tx.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
      const to = crypto.randomUUID();
      await tx.put(projectMediaRegistrationWrites(item, MEDIA_PREFIX, indexKey));
      if(this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1')await writeTrackedCatalogRevision(tx,CATALOG_REVISION_KEY,from,to,{media:[item.key],accounts:[]});
      else await tx.put(CATALOG_REVISION_KEY, to);
      await tx.delete(receiptKey);
      return { kind: 'committed' as const, item, from, to };
    });
    if (transition.kind === 'committed') {
      this.driveRunCache.clear();
      this.legacyMediaAbsence.noteIndexedWrite(transition.item.accountId, transition.item.remoteId);
      this.catalogRevisionJournal.record(transition.from, transition.to, { media: [transition.item.key], accounts: [] });
      this.notifyCatalogChanged();
      return { kind: 'registered' as const, item: transition.item };
    }
    return transition;
  }

  /** Late native uploads never recreate deleted albums. */
  async registerNativeMediaRecoverable(record: MediaRecord): Promise<MediaRecord> {
    if (record.folderKey && !await this.ctx.storage.get<FolderRecord>(FOLDER_PREFIX + record.folderKey)) {
      const existing = await this.getMediaByRemoteId(record.accountId, record.remoteId);
      if (existing) return existing; // Preserve a prior move, trash or restoration.
      const recovered = projectTrashedMediaRecord(record, new Date().toISOString(), true);
      await this.registerMedia(recovered);
      return recovered;
    }
    return this.registerMediaIdempotent(record);
  }

  /** AUDIO is strictly separate from the existing photo/video catalog and revisions. */
  async listAudio(): Promise<AudioRecord[]> {
    const entries = await this.ctx.storage.list<AudioRecord>({ prefix: AUDIO_STORE_PREFIX });
    this.auditScan('audio','list-audio',entries);
    return Array.from(entries.values()).filter(item => !item.trashedAt)
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  }

  /** Same reversible-delete principle as Photos, but AUDIO stays isolated. */
  async listTrashedAudio(): Promise<AudioRecord[]> {
    const entries = await this.ctx.storage.list<AudioRecord>({ prefix: AUDIO_STORE_PREFIX });
    this.auditScan('audio','trash-audio-list',entries);
    return Array.from(entries.values()).filter(item => Boolean(item.trashedAt))
      .sort((a, b) => (b.trashedAt ?? '').localeCompare(a.trashedAt ?? ''));
  }

  /** Atomic logical AUDIO trash. No Drive API or gallery catalog writes. */
  async trashAudio(keys: string[]): Promise<{ trashedKeys: string[]; failedKeys: string[] }> {
    return this.ctx.storage.transaction(async tx => {
      const trashedKeys: string[] = [];
      const failedKeys: string[] = [];
      const now = new Date().toISOString();
      for (const key of keys) {
        const storageKey = AUDIO_STORE_PREFIX + key;
        const record = await tx.get<AudioRecord>(storageKey);
        if (!record) { failedKeys.push(key); continue; }
        if (!record.trashedAt) await tx.put(storageKey, { ...record, trashedAt: now });
        trashedKeys.push(key);
      }
      return { trashedKeys, failedKeys };
    });
  }

  /** Restoration keeps recordings recoverable even after a folder is deleted. */
  async restoreAudio(keys: string[]): Promise<{ restoredKeys: string[]; restoredItems: AudioRecord[]; failedKeys: string[] }> {
    return this.ctx.storage.transaction(async tx => {
      const restoredKeys: string[] = [];
      const restoredItems: AudioRecord[] = [];
      const failedKeys: string[] = [];
      const folderChecks = new Map<string, boolean>();
      for (const key of keys) {
        const storageKey = AUDIO_STORE_PREFIX + key;
        const record = await tx.get<AudioRecord>(storageKey);
        if (!record || !record.trashedAt) { failedKeys.push(key); continue; }
        const folderKey = record.folderKey;
        if (folderKey && !folderChecks.has(folderKey)) {
          folderChecks.set(folderKey, Boolean(await tx.get<AudioFolderRecord>(AUDIO_FOLDER_PREFIX + folderKey)));
        }
        const folderExists = !folderKey || folderChecks.get(folderKey) === true;
        const restored: AudioRecord = {
          ...record, trashedAt: null,
          folderKey: folderExists ? record.folderKey ?? null : null,
        };
        await tx.put(storageKey, restored);
        restoredKeys.push(key);
        restoredItems.push(restored);
      }
      return { restoredKeys, restoredItems, failedKeys };
    });
  }

  /** AUDIO folders are metadata-only and independent of gallery folders. */
  async listAudioFolders(): Promise<AudioFolderRecord[]> {
    const entries = await this.ctx.storage.list<AudioFolderRecord>({ prefix: AUDIO_FOLDER_PREFIX });
    this.auditScan('audio','list-audio-folders',entries);
    return Array.from(entries.values())
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  /** Atomic name index avoids duplicate folders on slow/repeated submissions. */
  async getAudioFolder(key: string): Promise<AudioFolderRecord | null> {
    return await this.ctx.storage.get<AudioFolderRecord>(`${AUDIO_FOLDER_PREFIX}${key}`) ?? null;
  }

  async createAudioFolder(name: string, parentKey: string | null = null): Promise<{ folder: AudioFolderRecord; created: boolean } | null> {
    return this.ctx.storage.transaction(async (tx) => {
      if (parentKey) {
        const parent = await tx.get<AudioFolderRecord>(`${AUDIO_FOLDER_PREFIX}${parentKey}`);
        if (!parent) return null;
      }
      const indexKey = audioFolderNameIndexKey(name, parentKey);
      const existingKey = await tx.get<string>(indexKey);
      if (existingKey) {
        const existing = await tx.get<AudioFolderRecord>(`${AUDIO_FOLDER_PREFIX}${existingKey}`);
        if (existing) return { folder: existing, created: false };
      }
      const folder: AudioFolderRecord = {
        key: crypto.randomUUID(),
        name,
        parentKey,
        createdAt: new Date().toISOString(),
      };
      await tx.put({
        [`${AUDIO_FOLDER_PREFIX}${folder.key}`]: folder,
        [indexKey]: folder.key,
      });
      return { folder, created: true };
    });
  }

  /** Atomic AUDIO-only rename, reparent and cover; gallery read is validation only. */
  async updateAudioFolder(
    key: string,
    changes: { name?: string; parentKey?: string | null; coverMediaKey?: string | null },
  ): Promise<{ folder: AudioFolderRecord } | { error: 'not_found' | 'parent_missing' | 'cycle' | 'duplicate_name' | 'invalid_cover' }> {
    return this.ctx.storage.transaction(async tx => {
      const entries = await tx.list<AudioFolderRecord>({ prefix: AUDIO_FOLDER_PREFIX });
      const existing = entries.get(AUDIO_FOLDER_PREFIX + key);
      this.auditScan('audio','update-audio-folder',entries);
      if (!existing) return { error: 'not_found' as const };

      const name = changes.name ?? existing.name;
      const parentKey = changes.parentKey === undefined ? existing.parentKey ?? null : changes.parentKey;
      const all = Array.from(entries.values());
      if (parentKey && !entries.has(AUDIO_FOLDER_PREFIX + parentKey)) {
        return { error: 'parent_missing' as const };
      }
      if (parentKey && audioFolderSubtreeKeys(key, all).has(parentKey)) {
        return { error: 'cycle' as const };
      }

      const oldIndex = audioFolderNameIndexKey(existing.name, existing.parentKey ?? null);
      const nextIndex = audioFolderNameIndexKey(name, parentKey);
      if (nextIndex !== oldIndex) {
        const claimed = await tx.get<string>(nextIndex);
        if (claimed && claimed !== key && entries.has(AUDIO_FOLDER_PREFIX + claimed)) {
          return { error: 'duplicate_name' as const };
        }
      }

      const coverMediaKey = changes.coverMediaKey === undefined
        ? existing.coverMediaKey ?? null : changes.coverMediaKey;
      if (coverMediaKey) {
        const image = await tx.get<MediaRecord>(MEDIA_PREFIX + coverMediaKey);
        if (!image || !image.mimeType.startsWith('image/') || image.trashedAt || image.driveTrashed) {
          return { error: 'invalid_cover' as const };
        }
      }
      const folder: AudioFolderRecord = { ...existing, name, parentKey, coverMediaKey };
      await tx.put({ [AUDIO_FOLDER_PREFIX + key]: folder, [nextIndex]: key });
      if (nextIndex !== oldIndex && await tx.get<string>(oldIndex) === key) await tx.delete(oldIndex);
      return { folder };
    });
  }

  /**
   * Deleting a virtual AUDIO folder never destroys an MP3. All its nested
   * tracks move to the deleted root's parent. Batched transactions handle
   * large folder trees without exceeding Durable Object write limits.
   */
  async deleteAudioFolder(
    key: string,
  ): Promise<{ done: boolean; movedAudio: number; removedFolders: number; remaining: number } | null> {
    return this.ctx.storage.transaction(async tx => {
      const entries = await tx.list<AudioFolderRecord>({ prefix: AUDIO_FOLDER_PREFIX });
      const root = entries.get(AUDIO_FOLDER_PREFIX + key);
      this.auditScan('audio','delete-audio-folder',entries);
      if (!root) return null;
      const all = Array.from(entries.values());
      const subtree = audioFolderSubtreeKeys(key, all);
      const audioEntries = await tx.list<AudioRecord>({ prefix: AUDIO_STORE_PREFIX });
      this.auditScan('audio','delete-audio-folder-media',audioEntries);
      const affected = Array.from(audioEntries.entries()).filter(([, audio]) =>
        audio.folderKey != null && subtree.has(audio.folderKey),
      );
      if (affected.length) {
        const batch = affected.slice(0, 80);
        const parentKey = root.parentKey ?? null;
        await tx.put(Object.fromEntries(batch.map(([storageKey, audio]) =>
          [storageKey, { ...audio, folderKey: parentKey }],
        )));
        return { done: false, movedAudio: batch.length, removedFolders: 0,
          remaining: affected.length - batch.length + subtree.size };
      }
      const descendants = all.filter(folder => subtree.has(folder.key));
      const depth = (folder: AudioFolderRecord): number => {
        let value = 0;
        let parent = folder.parentKey ?? null;
        const seen = new Set<string>();
        while (parent && subtree.has(parent) && !seen.has(parent)) {
          seen.add(parent);
          value += 1;
          parent = entries.get(AUDIO_FOLDER_PREFIX + parent)?.parentKey ?? null;
        }
        return value;
      };
      // The root is always last, so an interrupted deletion can be resumed.
      const batch = descendants.sort((left, right) => depth(right) - depth(left)).slice(0, 40);
      await tx.delete(batch.flatMap(folder => [
        AUDIO_FOLDER_PREFIX + folder.key,
        audioFolderNameIndexKey(folder.name, folder.parentKey ?? null),
      ]));
      return { done: batch.length === descendants.length, movedAudio: 0,
        removedFolders: batch.length, remaining: descendants.length - batch.length };
    });
  }

  /** Read only the dedicated AUDIO catalog; never look up gallery records. */
  async getAudio(key: string): Promise<AudioRecord | null> {
    this.auditPoint('audio','audio-by-id','readKeys');
    return await this.ctx.storage.get<AudioRecord>(`${AUDIO_STORE_PREFIX}${key}`) ?? null;
  }

  /**
   * Atomic AUDIO-only logical move. No Drive API, gallery catalog or media revision.
   * Validates the destination and existing audio inside the same transaction.
   */
  async moveAudio(key: string, folderKey: string | null): Promise<AudioRecord | null> {
    return this.ctx.storage.transaction(async (tx) => {
      if (folderKey && !await tx.get<AudioFolderRecord>(AUDIO_FOLDER_PREFIX + folderKey)) return null;
      const storageKey = `${AUDIO_STORE_PREFIX}${key}`;
      const existing = await tx.get<AudioRecord>(storageKey);
      if (!existing || existing.trashedAt) return null;
      if ((existing.folderKey ?? null) === folderKey) return existing;
      const updated: AudioRecord = { ...existing, folderKey };
      await tx.put(storageKey, updated);
      return updated;
    });
  }

  /** Atomic remote-ID index prevents a resumed upload from appearing twice. */
  /** Atomically bind a direct AUDIO session to one confirmed Drive file. */
  async confirmNativeAudioSession(key: string, remoteId: string): Promise<boolean> {
    return this.ctx.storage.transaction(async tx => {
      const storageKey = uploadSessionStorageKey(key, UPLOAD_PREFIX);
      const saved = await tx.get<UploadSessionRecord>(storageKey);
      if (!saved || saved.category !== 'audio' || saved.nativeAudio !== true ||
          (saved.remoteId && saved.remoteId !== remoteId)) return false;
      if(saved.remoteId===remoteId)return true;
      await tx.put(storageKey, { ...saved, remoteId });
      return true;
    });
  }

  async registerAudioIdempotent(record: AudioRecord): Promise<AudioRecord> {
    return this.ctx.storage.transaction(async (tx) => {
      const indexKey = `${AUDIO_REMOTE_PREFIX}${record.accountId}:${record.remoteId}`;
      const savedKey = await tx.get<string>(indexKey);
      if (savedKey) {
        const saved = await tx.get<AudioRecord>(`${AUDIO_STORE_PREFIX}${savedKey}`);
        if (saved) return saved;
      }
      // An audio upload can finish after its destination folder was removed.
      // Keep the confirmed file discoverable in AUDIO root, never orphan it.
      if (record.folderKey && !await tx.get<AudioFolderRecord>(AUDIO_FOLDER_PREFIX + record.folderKey)) {
        record = { ...record, folderKey: null };
      }
      await tx.put({
        [`${AUDIO_STORE_PREFIX}${record.key}`]: record,
        [indexKey]: record.key,
      });
      return record;
    });
  }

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
  async getDrimeTrashReadableMedia(key:string):Promise<MediaRecord|null>{
    return this.ctx.storage.transaction(async tx=>{
      const record=await tx.get<MediaRecord>(MEDIA_PREFIX+key);
      if(!record?.trashedAt||record.driveTrashed||!catalogDrimeIdentity(record)||
         await tx.get(DRIME_DELETE_PREFIX+key))return null;
      return record;
    });
  }

  async restoreDrimeMedia(key:string):Promise<MediaRecord|null>{
    const endReadMutation=this.drimeReadCatalog.begin(key);
    try {
    const item=await this.ctx.storage.transaction(async tx=>{
      const record=await tx.get<MediaRecord>(MEDIA_PREFIX+key);
      if(!record||!catalogDrimeIdentity(record)||record.driveTrashed===true||await tx.get(DRIME_DELETE_PREFIX+key))return null;
      const folderExists=!record.folderKey||Boolean(await tx.get(FOLDER_PREFIX+record.folderKey));
      const restored:MediaRecord={...record,folderKey:folderExists?record.folderKey:null,trashedAt:null,driveTrashed:false};
      await tx.put(MEDIA_PREFIX+key,restored);
      await this.atomicMediaRevision(tx,[key]);
      return restored;
    });
    if(item){this.driveRunCache.clear();this.notifyCatalogChanged();}
    return item;
    } finally {endReadMutation();}
  }

  async deleteDrimeMedia(key:string):Promise<{deleted:boolean;error?:string}>{
    const endReadMutation=this.drimeReadCatalog.begin(key);
    try {
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||!service)return {deleted:false,error:'drime_permanent_delete_not_ready'};
    const claim=await this.ctx.storage.transaction(async tx=>{
      const record=await tx.get<MediaRecord>(MEDIA_PREFIX+key);
      const identity=record?catalogDrimeIdentity(record):null;
      if(!record?.trashedAt||!identity||record.driveTrashed===true)return null;
      const old=await tx.get<DrimeDeleteIntent>(DRIME_DELETE_PREFIX+key);
      if(old)return sameIdentity(old.identity,identity)?{intent:old,first:false}:null;
      const direct=await tx.get<{directThumbnail?:{attached?:true}}>(DRIME_DIRECT_V2_PREFIX+key.slice(6));
      if(direct?.directThumbnail&&!direct.directThumbnail.attached)return null;
      const thumbnail=catalogDrimeThumbnail(record);
      if(record.drimeThumbnail&&!thumbnail)return null;
      const displayJournal=await tx.get<DisplayJournal>(DISPLAY_JOURNAL_PREFIX+key);
      const display=planDisplayDeletion(record,displayJournal);
      if((displayJournal||record.drimeDisplayPreview)&&(!display||!service.deleteDisplayEntry))return null;
      const intent:DrimeDeleteIntent={identity,key,startedAt:Date.now(),...(thumbnail?{thumbnail,originalStarted:false}:{}),...(display?{display:display.identity,displayReleaseBytes:display.releaseBytes,displayDone:false,originalStarted:false}:{})};
      await tx.put(DRIME_DELETE_PREFIX+key,intent);
      return {intent,first:true};
    });
    if(!claim)return {deleted:false,error:'drime_delete_identity_unverified'};
    try{
      // Never retry an ambiguous permanent mutation. A subsequent request may
      // only check absence, even after a Durable Object restart.
      let firstOriginal=claim.first;
      let firstThumbnail=claim.first;
      if(claim.intent.display){
        firstOriginal=false;firstThumbnail=false;
        if(!claim.intent.displayDone){
          const preview=claim.intent.display;
          const removed=claim.first&&service.deleteDisplayEntry?await service.deleteDisplayEntry(claim.intent.identity,preview):await service.confirmCatalogAbsence(preview);
          if(!removed.deleted)return {deleted:false,error:'drime_display_delete_unconfirmed'};
          const advanced=await this.ctx.storage.transaction(async tx=>{
            const current=await tx.get<DrimeDeleteIntent>(DRIME_DELETE_PREFIX+key);
            if(!current||current.displayDone||!sameIdentity(current.identity,claim.intent.identity)||!sameIdentity(current.display,preview))return false;
            await tx.put(DRIME_DELETE_PREFIX+key,{...current,displayDone:true,originalStarted:!current.thumbnail});return true;
          });
          if(!advanced)return {deleted:false,error:'drime_delete_catalog_pending'};
          firstOriginal=!claim.intent.thumbnail;
          firstThumbnail=Boolean(claim.intent.thumbnail);
        }
      }
      if(claim.intent.thumbnail&&!claim.intent.originalStarted){
        const thumb=claim.intent.thumbnail;
        const removed=firstThumbnail?await service.deleteCatalogEntry(thumb):await service.confirmCatalogAbsence(thumb);
        if(!removed.deleted)return {deleted:false,error:'drime_thumbnail_delete_unconfirmed'};
        firstOriginal=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeDeleteIntent>(DRIME_DELETE_PREFIX+key);
          if(!current||current.originalStarted||!sameIdentity(current.identity,claim.intent.identity)||!sameIdentity(current.thumbnail,thumb))return false;
          await tx.put(DRIME_DELETE_PREFIX+key,{...current,originalStarted:true});return true;
        });
      }
      const result=firstOriginal?await service.deleteCatalogEntry(claim.intent.identity):await service.confirmCatalogAbsence(claim.intent.identity);
      if(!result.deleted)return {deleted:false,error:'drime_delete_unconfirmed'};
      const done=await this.ctx.storage.transaction(async tx=>{
        const current=await tx.get<MediaRecord>(MEDIA_PREFIX+key);
        const pending=await tx.get<DrimeDeleteIntent>(DRIME_DELETE_PREFIX+key);
        if(!current?.trashedAt||!pending||!sameIdentity(pending.identity,claim.intent.identity)||!sameIdentity(catalogDrimeIdentity(current),pending.identity))return false;
        const index=remoteMediaIndexKey(current.accountId,current.remoteId);
        if(await tx.get<string>(index)!==key)return false;
        if(pending.display){
          if(!pending.displayDone||!pending.originalStarted)return false;
          const journal=await tx.get<DisplayJournal>(DISPLAY_JOURNAL_PREFIX+key);
          const plan=planDisplayDeletion(current,journal);
          if(!plan||!sameIdentity(plan.identity,pending.display)||plan.releaseBytes!==pending.displayReleaseBytes)return false;
          const release=plan.releaseBytes;
          if(release){const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;if(reserved<release)return false;await tx.put(DRIME_RESERVATION_KEY,reserved-release);}
          await tx.delete(DISPLAY_JOURNAL_PREFIX+key);
        }
        await tx.delete([MEDIA_PREFIX+key,index,DRIME_DELETE_PREFIX+key]);
        await this.atomicMediaRevision(tx,null);
        return true;
      });
      if(done){this.driveRunCache.clear();this.notifyCatalogChanged();}
      return done?{deleted:true}:{deleted:false,error:'drime_delete_catalog_pending'};
    }catch{return {deleted:false,error:'drime_delete_unconfirmed'};}
    } finally {endReadMutation();}
  }

  private atomicMediaRevision(tx:DurableObjectTransaction,keys:string[]|null){return writeAtomicMediaRevision(tx,CATALOG_REVISION_KEY,this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1',keys);}
  private historyEnabled(){return this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1';}
  private durableMediaRevisionWriter(){return this.historyEnabled()?(tx:import('./catalog-durable-history').CatalogHistoryTransaction,from:string,to:string,key:string)=>writeTrackedCatalogRevision(tx,CATALOG_REVISION_KEY,from,to,{media:[key],accounts:[]}):undefined;}
  async finishDrimeDisplayPreview(key:string,sourceSha256:string,buffer:ArrayBuffer):Promise<DisplayResult>{
    const endReadMutation=this.drimeReadCatalog.begin(key);
    try {
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||this.env.DRIME_DISPLAY_PREVIEW_ENABLED!=='1'||!service?.verifyDisplayReceipt||!/^drime:[a-f0-9-]{36}$/i.test(key))return {status:'rejected'};
    const result=await finishDisplay(this.ctx.storage,{
      media:MEDIA_PREFIX+key,journal:DISPLAY_JOURNAL_PREFIX+key,deletion:DRIME_DELETE_PREFIX+key,reservation:DRIME_RESERVATION_KEY,revision:CATALOG_REVISION_KEY,writeRevision:this.durableMediaRevisionWriter()
    },sourceSha256,buffer,service as DisplayMutationPort,DRIME_DISPLAY_PILOT);
    if(result.transition){
      this.driveRunCache.clearForAccount('drime:primary');
      this.catalogRevisionJournal.record(result.transition.from,result.transition.to,{media:[key],accounts:[]});
      this.notifyCatalogChanged();
    }
    return {status:result.status};
    } finally {endReadMutation();}
  }

  private readonly drimeDisplayRecoveryAdmission=new DisplayRecoveryAdmission();
  private readonly drimePreparedWindows=new PreparedDirectWindows();
  private readonly drimeAdmissionQuotaFlight=new ReadOnlyQuotaFlight();
  async recoverDrimeDisplayPreview(id:string,sourceSha256:string):Promise<DisplayResult>{
    const endReadMutation=this.drimeReadCatalog.begin('drime:'+id);
    try {
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||this.env.DRIME_DISPLAY_PREVIEW_ENABLED!=='1'||!service?.findDisplayReceipt||!service.verifyDisplayReceipt||!/^[a-f0-9-]{36}$/i.test(id)||!/^[a-f0-9]{64}$/.test(sourceSha256))return {status:'rejected'};
    return this.drimeDisplayRecoveryAdmission.run(async()=>{
      const key='drime:'+id;
      const upload=await this.ctx.storage.get<DrimeUploadJournal>(DRIME_UPLOAD_PREFIX+id);
      const confirmed=upload?publicDrimeJournal(upload):null;
      if(confirmed?.stage!=='catalogued'||confirmed.item?.key!==key||confirmed.item.sha256Checksum!==sourceSha256)return {status:'rejected'};
      const result=await recoverDisplayReceipt(this.ctx.storage,{
        media:MEDIA_PREFIX+key,journal:DISPLAY_JOURNAL_PREFIX+key,deletion:DRIME_DELETE_PREFIX+key,reservation:DRIME_RESERVATION_KEY,revision:CATALOG_REVISION_KEY,writeRevision:this.durableMediaRevisionWriter()
      },sourceSha256,service as DisplayRecoveryPort);
      if(result.transition){
        this.driveRunCache.clearForAccount('drime:primary');
        this.catalogRevisionJournal.record(result.transition.from,result.transition.to,{media:[key],accounts:[]});
        this.notifyCatalogChanged();
      }
      return {status:result.status};
    });
    } finally {endReadMutation();}
  }

  // Read-only remote reconciliation; never resubmit registration or bytes.
  private async recoverDrimeRegistration(key:string,previous:DrimeUploadJournal):Promise<DrimeUploadJournal>{
    const service=this.env.DRIME_STORAGE;
    if(!service)return previous;
    // Same durable journal and shared budget for both resume and explicit finish.
      if(previous.stage==='registering'&&previous.session&&service.findRegisteredMultipart&&
        Date.now()-previous.updatedAt>=300000&&(previous.registrationRecovery?.attempts??0)<2&&
        Date.now()-(previous.registrationRecovery?.lastAt??0)>=900000){
        const claimed=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          if(!current||current.stage!=='registering'||!current.session||current.updatedAt!==previous.updatedAt||
            (current.registrationRecovery?.attempts??0)!==(previous.registrationRecovery?.attempts??0)||
            Date.now()-current.updatedAt<300000||Date.now()-(current.registrationRecovery?.lastAt??0)<900000||
            (current.registrationRecovery?.attempts??0)>=2)return null;
          const next={...current,registrationRecovery:{attempts:(current.registrationRecovery?.attempts??0)+1,lastAt:Date.now()}};
          await tx.put(key,next);return next;
        });
        if(claimed){
          try{
            const found=await service.findRegisteredMultipart(claimed.session!,claimed.spec.sha256);
            if(found?.privateEntry===true&&safeDrimeRemote(claimed,found)){
              const recovered=await this.ctx.storage.transaction(async tx=>{
                const current=await tx.get<DrimeUploadJournal>(key);
                if(!current||current.stage!=='registering'||current.updatedAt!==claimed.updatedAt||
                  current.registrationRecovery?.lastAt!==claimed.registrationRecovery?.lastAt||
                  current.session?.key!==claimed.session?.key||!sameDrimeSpec(current.spec,claimed.spec))return null;
                const next:DrimeUploadJournal={...current,stage:'verified',remote:found,updatedAt:Date.now()};
                await tx.put(key,next);return next;
              });
              if(recovered)return recovered;
            }
          }catch{/* Ambiguous remote evidence remains protected. */}
        }
        const latest=await this.ctx.storage.get<DrimeUploadJournal>(key);
        if(latest&&sameDrimeSpec(latest.spec,previous.spec))return latest;
      }
    return previous;
  }

  async beginDrimeUpload(spec:DrimeUploadSpec,preferDrime=false,resumeOnly=false):Promise<{selected:boolean;journal?:ReturnType<typeof publicDrimeJournal>;error?:string}>{
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||!service)return {selected:false};
    if(!validDrimeSpec(spec))return {selected:false,error:'invalid_drime_upload'};
    const key=DRIME_UPLOAD_PREFIX+spec.id;
    const previous=await this.ctx.storage.get<DrimeUploadJournal>(key);
    if(previous){
      if(!sameDrimeSpec(previous.spec,spec))return {selected:true,error:'drime_upload_identity_mismatch'};
      const resumed=await this.recoverDrimeRegistration(key,previous);
      return {selected:true,journal:publicDrimeJournal(resumed)};
    }
    if(resumeOnly)return {selected:true,error:'legacy_session_missing'};
    const quota=await service.getQuota().catch(()=>null);
    if(!validQuota(quota))return {selected:false};
    const accounts=preferDrime?[]:await this.listStoredGoogleAccounts();
    const bestGoogleFree=eligibleDriveUploadAccounts(accounts,spec.size)[0]?.freeBytes??-1;
    const claim=await this.ctx.storage.transaction(async tx=>{
      const existing=await tx.get<DrimeUploadJournal>(key);
      if(existing)return {journal:existing,first:false};
      if(await tx.get(DRIME_DIRECT_V2_PREFIX+spec.id))return {conflict:true} as const;
      if(spec.folderKey&&!await tx.get(FOLDER_PREFIX+spec.folderKey))return null;
      const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
      if(!chooseDrimeForUpload(true,spec.size,quota.availableBytes!,reserved,bestGoogleFree))return null;
      const journal=newDrimeJournal(spec,Date.now());
      await tx.put(key,journal);
      await tx.put(DRIME_RESERVATION_KEY,reserved+spec.size);
      return {journal,first:true};
    });
    if(!claim)return {selected:false};
    if('conflict' in claim)return {selected:true,error:'direct_v2_upload_exists'};
    if(!sameDrimeSpec(claim.journal.spec,spec))return {selected:true,error:'drime_upload_identity_mismatch'};
    if(!claim.first||claim.journal.stage==='small')return {selected:true,journal:publicDrimeJournal(claim.journal)};
    try{
      const session=await service.startMultipart({name:spec.name,size:spec.size,mime:spec.mime});
      if('rejected' in session){
        await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
          if(current?.stage==='creating'&&reserved>=current.spec.size){
            await tx.put(key,{...current,stage:'aborted',updatedAt:Date.now()});
            await tx.put(DRIME_RESERVATION_KEY,reserved-current.spec.size);
          }
        });
        return {selected:true,error:'drime_private_acl_unconfirmed'};
      }
      const updated:DrimeUploadJournal={...claim.journal,session,stage:'parts',updatedAt:Date.now()};
      await this.ctx.storage.put(key,updated);
      return {selected:true,journal:publicDrimeJournal(updated)};
    }catch{return {selected:true,error:'drime_initialization_unconfirmed'};}
  }

  /** Internal-only, bounded read-only diagnostic. Cursor is a journal key,
   * not a public token. Page totals must not be mistaken for global counts. */
  async inspectDrimeUploads(cursor:string|null=null){
    if(cursor==='direct'||cursor?.startsWith(DRIME_DIRECT_V2_PREFIX))return inspectDirectDiagnosticPage(this.ctx.storage,cursor,DRIME_RESERVATION_KEY,rows=>this.auditScan('drime','upload-diagnostics',rows,true));
    if(cursor!==null&&!/^drime-upload:[a-f0-9-]{36}$/i.test(cursor))throw Error('invalid_drime_diagnostic_cursor');
    const [journals,reserved]=await Promise.all([
      this.ctx.storage.list<DrimeUploadJournal>({prefix:DRIME_UPLOAD_PREFIX,limit:51,...(cursor===null?{}:{startAfter:cursor})}),
      this.ctx.storage.get<number>(DRIME_RESERVATION_KEY),
    ]);
    const page=Array.from(journals.entries()).slice(0,50);
    this.auditScan('drime','upload-diagnostics',journals,true);
    const rows=page.map(([,j])=>inspectDrimeJournal(j));
    const localChecks=page.map(([,j])=>j).filter(j=>j.stage==='parts'&&j.session&&!j.pending&&j.nextPart===Math.ceil(j.spec.size/(5*1024*1024))+1).map(j=>{
      const local=confirmedDrimeParts(j);
      return {size:j.spec.size,ledger:Boolean(local),parts:local?.length??0,valid:local!==null};
    });
    const cutoff=Date.now()-DRIME_CLEANUP_AGE_MS;
    const cleanupEligible=page.filter(([,j])=>isStaleIncompleteDrimeUpload(j,cutoff)).length;
    return {pageCount:rows.length,reservedBytes:reserved??0,localChecks,cleanupEligible,
      nextCursor:journals.size>50?page[page.length-1][0]:null,
      stages:rows.reduce<Record<string,number>>((counts,row)=>{counts[row.stage]=(counts[row.stage]??0)+1;return counts;},{}),
      rows};
  }

  async checkDrimeRecovery(spec:DrimeUploadSpec,compareGoogle=false){
    const free=compareGoogle?eligibleDriveUploadAccounts(await this.listStoredGoogleAccounts(),spec.size)[0]?.freeBytes??-1:-1;
    return checkLegacyDrimeRecovery(this.ctx.storage,this.env.DRIME_STORAGE,this.env.DRIME_WRITE_ENABLED,spec,FOLDER_PREFIX,free,this.drimeAdmissionQuotaFlight);
  }
  async reserveDrimeDirectV2(spec:DrimeUploadSpec,owner:string,partBytes:number){
    return beginDirectV2(this.ctx.storage,this.env.DRIME_STORAGE,this.env.DRIME_WRITE_ENABLED==='1'&&this.env.DRIME_DIRECT_V2_ENABLED==='1',spec,owner,partBytes,FOLDER_PREFIX,MEDIA_PREFIX,Date.now(),this.drimePreparedWindows);
  }

  async controlDrimeDirectV2(id:string,owner:string,command:DirectCommand){
    return directControl(this.ctx.storage,this.env.DRIME_STORAGE,this.env.DRIME_WRITE_ENABLED==='1'&&this.env.DRIME_DIRECT_V2_ENABLED==='1',id,owner,command,undefined,{recoveryGate:this.drimeDisplayRecoveryAdmission,displayEnabled:this.env.DRIME_DISPLAY_PREVIEW_ENABLED==='1',folderPrefix:FOLDER_PREFIX,mediaPrefix:MEDIA_PREFIX,revisionKey:CATALOG_REVISION_KEY,writeRevision:this.durableMediaRevisionWriter(),remoteIndex:remoteMediaIndexKey,changed:(from,to,key)=>{this.drimeReadCatalog.begin(key)();this.driveRunCache.clearForAccount('drime:primary');this.catalogRevisionJournal.record(from,to,{media:[key],accounts:[]});this.notifyCatalogChanged();}},this.drimePreparedWindows);
  }
  async getDrimeUpload(id:string){
    if(!/^[a-f0-9-]{36}$/i.test(id))return null;
    const j=await this.ctx.storage.get<DrimeUploadJournal>(DRIME_UPLOAD_PREFIX+id);
    this.auditPoint('drime','upload-journal-by-id','readKeys');
    return j?publicDrimeJournal(j):null;
  }

  async putDrimeUploadPart(id:string,part:number,bytes:ArrayBuffer,sha256:string):Promise<{journal?:ReturnType<typeof publicDrimeJournal>;error?:string}>{
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||!service||!/^[a-f0-9-]{36}$/i.test(id)||bytes.byteLength>5*1024*1024||bytes.byteLength<1)return {error:'drime_upload_unavailable'};
    const computed=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');
    if(computed!==sha256)return {error:'drime_part_checksum_mismatch'};
    const key=DRIME_UPLOAD_PREFIX+id, attempt=crypto.randomUUID();
    const claim=await this.ctx.storage.transaction(async tx=>{
      const j=await tx.get<DrimeUploadJournal>(key);
      if(!j)return null;
      if(j.stage==='small'){
        if(part!==1||bytes.byteLength!==j.spec.size||computed!==j.spec.sha256)return {kind:'reject' as const,journal:j};
        const updated:DrimeUploadJournal={...j,stage:'small_pending',updatedAt:Date.now()};
        await tx.put(key,updated);return {kind:'small' as const,journal:updated};
      }
      const result=claimDrimePart(j,part,bytes.byteLength,computed,attempt,Date.now());
      if(result.kind==='send')await tx.put(key,result.journal);
      return result;
    });
    if(!claim)return {error:'drime_upload_not_found'};
    if(claim.kind==='already')return {journal:publicDrimeJournal(claim.journal)};
    if(claim.kind==='busy')return {error:'drime_part_busy'};
    if(claim.kind==='reject')return {error:'drime_upload_state_conflict'};
    try{
      if(claim.kind==='small'){
        const remote=await service.storeSmall({name:claim.journal.spec.name,size:claim.journal.spec.size,mime:claim.journal.spec.mime},bytes);
        if(!safeDrimeRemote(claim.journal,remote))return {error:'drime_remote_identity_unverified'};
        const updated:DrimeUploadJournal={...claim.journal,stage:'remote_saved',remote,updatedAt:Date.now()};
        await this.ctx.storage.put(key,updated);
        return {journal:publicDrimeJournal(updated)};
      }
      const result=await service.sendPart(claim.journal.session!,part,bytes);
      const updated=await this.ctx.storage.transaction(async tx=>{
        const current=await tx.get<DrimeUploadJournal>(key);
        const next=current&&result.PartNumber===part?ackDrimePart(current,attempt,part,result.ETag,Date.now()):null;
        if(next)await tx.put(key,next);
        return next;
      });
      return updated?{journal:publicDrimeJournal(updated)}:{error:'drime_part_confirmation_pending'};
    }catch{return {error:'drime_transfer_unconfirmed'};}
  }

  async finishDrimeUpload(id:string,thumbnailBase64?:string):Promise<{journal?:ReturnType<typeof publicDrimeJournal>;error?:string}>{
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||!service||!/^[a-f0-9-]{36}$/i.test(id))return {error:'drime_upload_unavailable'};
    const key=DRIME_UPLOAD_PREFIX+id;
    let j=await this.ctx.storage.get<DrimeUploadJournal>(key);
    if(!j)return {error:'drime_upload_not_found'};
    if(j.stage==='catalogued')return {journal:publicDrimeJournal(j)};
    try{
      if(j.stage==='registering')j=await this.recoverDrimeRegistration(key,j);
      if(j.stage==='parts'&&j.session){
        const parts=confirmedDrimeParts(j)??await service.getParts(j.session);
        const claimed=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          if(!current||!completeDrimeParts(current,parts))return null;
          const next:DrimeUploadJournal={...current,stage:'completing',updatedAt:Date.now()};
          await tx.put(key,next);return next;
        });
        if(!claimed)return {error:'drime_upload_incomplete'};
        const result=await service.finishMultipart(claimed.session!,parts);
        if(!result.bytesComplete)return {error:'drime_completion_unconfirmed'};
        j={...claimed,stage:'bytes_complete',updatedAt:Date.now()};
        await this.ctx.storage.put(key,j);
      }
      if(j.stage==='bytes_complete'){
        const claimed=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          if(current?.stage!=='bytes_complete')return null;
          const next:DrimeUploadJournal={...current,stage:'registering',updatedAt:Date.now()};
          await tx.put(key,next);return next;
        });
        if(!claimed)return {error:'drime_registration_pending'};
        const remote=await service.registerMultipart(claimed.session!,claimed.spec.sha256);
        if(!safeDrimeRemote(claimed,remote))return {error:'drime_remote_identity_unverified'};
        j={...claimed,stage:'remote_saved',remote,updatedAt:Date.now()};
        await this.ctx.storage.put(key,j);
      }
      if(j.stage==='remote_saved'&&j.remote){
        // Read-only verification is safe to repeat. Do not re-upload/register.
        const result=await service.verifyStored(j.remote,j.spec.sha256);
        if(!result.verified)return {error:'drime_integrity_unconfirmed'};
        const verified=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          if(!current||current.stage!=='remote_saved'||!sameIdentity(current.remote,j!.remote))return current??null;
          const next:DrimeUploadJournal={...current,stage:'verified',remote:{...current.remote!,privateEntry:true},updatedAt:Date.now()};
          await tx.put(key,next);return next;
        });
        if(!verified)return {error:'drime_upload_not_found'};
        j=verified;
      }
      if(j.stage==='catalogued')return {journal:publicDrimeJournal(j)};
      if(j.stage!=='verified')return {error:'drime_upload_reconciliation_required'};
      // Persist derivative intent before mutation; never replay a lost receipt.
      if(!j.thumbnail&&thumbnailBase64!==undefined){
        if(typeof thumbnailBase64!=='string'||thumbnailBase64.length>Math.ceil(DRIME_THUMB_MAX/3)*4||!/^[-+A-Za-z0-9/]*={0,2}$/.test(thumbnailBase64))return {error:'drime_thumbnail_invalid'};
        const bytes=Uint8Array.from(atob(thumbnailBase64),v=>v.charCodeAt(0));
        if(!validDrimeThumbnailBytes(bytes))return {error:'drime_thumbnail_invalid'};
        const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
        const quota=await service.getQuota().catch(()=>null) as {connected?:boolean;availableBytes?:number}|null;
        const claim=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          if(!current||current.stage!=='verified'||!current.remote)return null;
          if(current.thumbnail)return {journal:current,first:false};
          const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
          // Unknown or insufficient quota must not block the verified master.
          if(!quota?.connected||!Number.isSafeInteger(quota.availableBytes)||quota.availableBytes!-reserved<bytes.length)return {journal:current,first:false};
          const next:DrimeUploadJournal={...current,thumbnail:{stage:'creating',size:bytes.length,sha256},updatedAt:Date.now()};
          await tx.put(key,next);await tx.put(DRIME_RESERVATION_KEY,reserved+bytes.length);
          return {journal:next,first:true};
        });
        if(!claim)return {error:'drime_thumbnail_capacity_pending'};
        j=claim.journal;
        if(claim.first){
          const thumb=await service.storeSmall({name:'HAVANA-DRIME-THUMB-'+j.remote!.remoteId+'.jpg',size:bytes.length,mime:'image/jpeg'},bytes.buffer);
          if(!safeDrimeThumbnail(j,thumb))return {error:'drime_thumbnail_identity_unverified'};
          j={...j,thumbnail:{...j.thumbnail!,stage:'saved',remote:thumb},updatedAt:Date.now()};
          await this.ctx.storage.put(key,j);
        }
      }
      if(j.thumbnail?.stage==='creating')return {error:'drime_thumbnail_reconciliation_required'};
      if(j.thumbnail?.stage==='saved'){
        const thumb=j.thumbnail.remote;
        if(!thumb||!safeDrimeThumbnail(j,thumb)||!service.readStoredThumbnail)return {error:'drime_thumbnail_identity_unverified'};
        const response=await service.readStoredThumbnail(j.remote!,{remoteId:thumb.remoteId,remoteHash:thumb.remoteHash,size:thumb.size,sha256:j.thumbnail.sha256});
        const verified=response.status===200&&Number(response.headers.get('content-length'))===thumb.size;
        if(response.body)await response.body.cancel().catch(()=>{});
        if(!verified)return {error:'drime_thumbnail_integrity_unconfirmed'};
        const next=await this.ctx.storage.transaction(async tx=>{
          const current=await tx.get<DrimeUploadJournal>(key);
          if(!current||current.stage!=='verified'||current.thumbnail?.stage!=='saved'||!sameIdentity(current.thumbnail.remote,thumb))return current??null;
          const updated:DrimeUploadJournal={...current,thumbnail:{...current.thumbnail,stage:'verified'},updatedAt:Date.now()};
          await tx.put(key,updated);return updated;
        });
        if(!next)return {error:'drime_thumbnail_reconciliation_required'};
        j=next;
      }
      if(j.stage==='catalogued')return {journal:publicDrimeJournal(j)};
      const commit=await this.ctx.storage.transaction(async tx=>{
        const current=await tx.get<DrimeUploadJournal>(key);
        if(current?.stage==='catalogued')return {kind:'existing' as const,journal:current};
        if(current?.stage!=='verified'||(current.thumbnail&&current.thumbnail.stage!=='verified'))return null;
        const folderExists=!current.spec.folderKey||Boolean(await tx.get(FOLDER_PREFIX+current.spec.folderKey));
        const record=projectDrimeMedia(current,folderExists,new Date().toISOString());
        const remoteIndex=remoteMediaIndexKey(record.accountId,record.remoteId);
        const existingKey=await tx.get<string>(remoteIndex);
        const existing=await tx.get<MediaRecord>(MEDIA_PREFIX+record.key);
        if(existingKey||existing)return null; // Never adopt or overwrite an unrelated entry.
        const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
        const thumbnailSize=current.thumbnail?.size??0;
        if(reserved<record.size+thumbnailSize)return null;
        const from=await tx.get<string>(CATALOG_REVISION_KEY)??'legacy';
        const to=crypto.randomUUID();
        const next:DrimeUploadJournal={...current,stage:'catalogued',item:record,updatedAt:Date.now()};
        await tx.put(MEDIA_PREFIX+record.key,record);
        await tx.put(remoteIndex,record.key);
        await tx.put(key,next);
        await tx.put(DRIME_RESERVATION_KEY,reserved-record.size-thumbnailSize);
        if(this.env?.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1')await writeTrackedCatalogRevision(tx,CATALOG_REVISION_KEY,from,to,{media:[record.key],accounts:[]});
        else await tx.put(CATALOG_REVISION_KEY,to);
        return {kind:'committed' as const,journal:next,from,to,mediaKey:record.key};
      });
      if(!commit)return {error:'drime_catalog_registration_pending'};
      if(commit.kind==='committed'){
        this.driveRunCache.clearForAccount('drime:primary');
        this.catalogRevisionJournal.record(commit.from,commit.to,{media:[commit.mediaKey],accounts:[]});
        this.notifyCatalogChanged();
      }
      return {journal:publicDrimeJournal(commit.journal)};
    }catch{return {error:'drime_upload_reconciliation_required'};}
  }

  async abortDrimeUpload(id:string,guard?:{updatedAt:number;cutoff:number}):Promise<{aborted:boolean}>{
    const service=this.env.DRIME_STORAGE;
    if(this.env.DRIME_WRITE_ENABLED!=='1'||!service||!/^[a-f0-9-]{36}$/i.test(id))return {aborted:false};
    const key=DRIME_UPLOAD_PREFIX+id;
    const claim=await this.ctx.storage.transaction(async tx=>{
      const j=await tx.get<DrimeUploadJournal>(key);
      if(!j)return null;
      if(guard){
        if(j.updatedAt!==guard.updatedAt||!isStaleIncompleteDrimeUpload(j,guard.cutoff))return null;
      }else if(!['small','parts'].includes(j.stage)||j.pending)return null;
      const next:DrimeUploadJournal={...j,stage:'aborting',updatedAt:Date.now()};
      await tx.put(key,next);return next;
    });
    if(!claim)return {aborted:false};
    try{
      if(claim.session&&!(await service.abortMultipart(claim.session)).aborted)return {aborted:false};
      return await this.ctx.storage.transaction(async tx=>{
        const j=await tx.get<DrimeUploadJournal>(key);
        const reserved=await tx.get<number>(DRIME_RESERVATION_KEY)??0;
        if(j?.stage!=='aborting'||reserved<j.spec.size)return {aborted:false};
        await tx.put(key,{...j,stage:'aborted',pending:undefined,updatedAt:Date.now()});
        await tx.put(DRIME_RESERVATION_KEY,reserved-j.spec.size);
        return {aborted:true};
      });
    }catch{return {aborted:false};}
  }

  /** Explicit owner action only; no scheduled cleanup or catalog deletion. */
  async cleanupStaleDrimeUploads(){
    const cutoff=Date.now()-DRIME_CLEANUP_AGE_MS;
    const journals=await this.ctx.storage.list<DrimeUploadJournal>({prefix:DRIME_UPLOAD_PREFIX,limit:51});
    this.auditScan('drime','upload-cleanup',journals,true);
    if(journals.size>50)return {cancelled:0,releasedBytes:0,requiresReview:true};
    const candidates=Array.from(journals.values()).filter(j=>isStaleIncompleteDrimeUpload(j,cutoff));
    if(candidates.length>DRIME_CLEANUP_LIMIT)return {cancelled:0,releasedBytes:0,requiresReview:true};
    let cancelled=0,releasedBytes=0;
    for(const j of candidates){
      const result=await this.abortDrimeUpload(j.spec.id,{updatedAt:j.updatedAt,cutoff});
      if(result.aborted){cancelled++;releasedBytes+=j.spec.size;}
    }
    const protectedCount=Array.from(journals.values()).filter(j=>j.stage!=='aborted'&&j.stage!=='catalogued').length-cancelled;
    return {cancelled,releasedBytes,requiresReview:protectedCount>0};
  }

  async getCachedDrimeReadableMedia(key:string) {
    const generation=this.catalogRevisionJournal.drimeGeneration;
    return this.drimeReadCatalog.peek(key,generation,()=>this.catalogRevisionJournal.isDrimeQuiescent(generation));
  }

  async getDrimeReadableMedia(key:string) {
    const generation=this.catalogRevisionJournal.drimeGeneration;
    return this.drimeReadCatalog.read(key,generation,()=>this.catalogRevisionJournal.isDrimeQuiescent(generation),
      ()=>this.getMedia(key),error=>classifyBootstrapStorageFailure(error)==='daily_quota');
  }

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

  async syncDriveBatch(
    account: StoredGoogleAccount,
    rootRemoteId: string,
    runId: string,
    files: DriveSyncFile[],
    auto = false,
  ): Promise<{ folders: number; media: number; updated: number }> {
    const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation(account.id.startsWith('drime:')?'all':'google-only');
    let endDrimeMutation:(()=>void)|undefined;
    try {
      const now = new Date().toISOString();
      const accountFolderKey = driveAccountFolderKey(account.id);
      const [hiddenFolderIds, autoCutoff] = await Promise.all([
        this.getHiddenDriveFolderIds(account.id),
        auto ? this.getAutoDriveSyncCutoff(account.id) : Promise.resolve(null),
      ]);
      const allowAutoImport = (file: DriveSyncFile) => allowDriveAutoImport(file.createdTime, autoCutoff);
      // Reuse only the same account/run snapshot.
      const snapshot = await this.driveRunCache.getOrLoad(account.id, runId, async () => {
        // Retain legacy scan until account index coverage is proven.
        const [folderEntries, rootFolder, mediaEntries] = await Promise.all([
          this.ctx.storage.list({ prefix: FOLDER_PREFIX + driveFolderKey(account.id, '') }),
          this.ctx.storage.get<FolderRecord>(FOLDER_PREFIX + accountFolderKey),
          this.ctx.storage.list({ prefix: MEDIA_PREFIX }),
        ]);
        const foldersByKey = new Map<string, FolderRecord>();
        this.auditScan('drive','sync-snapshot-folders',folderEntries);
        this.auditPoint('drive','sync-snapshot-root','readKeys');
        if (rootFolder?.key === accountFolderKey) foldersByKey.set(rootFolder.key, rootFolder);
        this.auditScan('drive','sync-snapshot-media',mediaEntries,false,true);
        const mediaByRemoteId = new Map<string, MediaRecord>();
        for (const value of folderEntries.values()) {
          const folder = value as FolderRecord;
          foldersByKey.set(folder.key, folder);
        }
        for (const value of mediaEntries.values()) {
          const record = value as MediaRecord;
          if (record.accountId === account.id && record.remoteId) {
            mediaByRemoteId.set(record.remoteId, record);
          }
        }
        return { foldersByKey, mediaByRemoteId };
      });
      const existingFoldersByKey = snapshot.foldersByKey;
      const existingByRemote = snapshot.mediaByRemoteId;
      const previousAccountFolder = existingFoldersByKey.get(accountFolderKey);
      const accountFolder: FolderRecord = projectDriveAccountRootFolder(
        account, rootRemoteId, runId, now, previousAccountFolder,
      );
      // Never resurrect an intentionally hidden root.
      const allowAccountRoot = !hiddenFolderIds.has(rootRemoteId) &&
        (!auto || Boolean(previousAccountFolder));
      let wroteRoot = false;
      if (allowAccountRoot && JSON.stringify(previousAccountFolder) !== JSON.stringify(accountFolder)) {
        try {
          if(this.historyEnabled())await this.writeFolderCatalog({[FOLDER_PREFIX+accountFolderKey]:accountFolder});
          else await this.ctx.storage.put(`${FOLDER_PREFIX}${accountFolderKey}`, accountFolder);
          this.auditPoint('drive','sync-root','writeKeys');
        } catch (error) {
          this.driveRunCache.clear();
          throw error;
        }
        existingFoldersByKey.set(accountFolderKey, accountFolder);
        wroteRoot = true;
      }

      let folderCount = 0;
      let mediaCount = 0;
      let updatedCount = 0;
      const pendingWrites: Record<string, FolderRecord | MediaRecord | string> = {};
      const newMedia: MediaRecord[] = [];

      for (const file of files) {
        if (!file.id || !file.mimeType) continue;

        const { parentRemoteId, parentKey } = resolveDriveParent(
          account.id, rootRemoteId, file.parents,
        );

        if (file.mimeType === 'application/vnd.google-apps.folder') {
          // Retain hidden parent links for final reconciliation.
          pendingWrites[`${DRIVE_FOLDER_PARENT_PREFIX}${account.id}:${file.id}`] = parentRemoteId;
          if (hiddenFolderIds.has(file.id) || hiddenFolderIds.has(parentRemoteId)) {
            hiddenFolderIds.add(file.id);
            continue;
          }

          const recordKey = driveFolderKey(account.id, file.id);
          const existingFolder = existingFoldersByKey.get(recordKey);
          if (auto && !existingFolder && !allowAutoImport(file)) continue;
          if (auto && !existingFolder && !existingFoldersByKey.has(parentKey)) continue;
          const record: FolderRecord = projectSyncedDriveFolder(
            file, account.id, parentKey, runId, now, existingFolder,
          );

          // Keep the new run marker for final reconciliation.
          if (JSON.stringify(existingFolder) !== JSON.stringify(record)) {
            pendingWrites[`${FOLDER_PREFIX}${record.key}`] = record;
            existingFoldersByKey.set(record.key, record);
          }
          folderCount += 1;
          continue;
        }

        if (!isVisualDriveMimeType(file.mimeType)) {
          continue;
        }

        const existing = existingByRemote.get(file.id);
        const oldRemoteParentId = existing?.driveParentId ?? rootRemoteId;
        const oldDriveFolderKey = driveParentFolderKey(account.id, rootRemoteId, oldRemoteParentId);
        const manuallyPlaced = isManuallyPlacedDriveMedia(existing, oldDriveFolderKey);
        // Preserve manual album placement even under a hidden Drive parent.
        if (hiddenFolderIds.has(parentRemoteId) && !manuallyPlaced) continue;
        if (auto && !existing) {
          // Auto-import only new files in visible folders.
          if (!allowAutoImport(file) || !existingFoldersByKey.has(parentKey)) continue;
        }
        const safeSize = safeDriveMediaSize(file.size);

        if (existing) {
          const updated: MediaRecord = projectUpdatedDriveMedia(
            existing, file, file.mimeType, safeSize, parentKey,
            parentRemoteId, runId, manuallyPlaced,
          );

          if (JSON.stringify(existing) !== JSON.stringify(updated)) {
            pendingWrites[`${MEDIA_PREFIX}${updated.key}`] = updated;
            existingByRemote.set(file.id, updated);
          }
          updatedCount += 1;
          continue;
        }

        const record: MediaRecord = projectNewDriveMedia(
          crypto.randomUUID(), file, file.mimeType, account,
          parentKey, parentRemoteId, runId, now, safeSize,
        );

        pendingWrites[`${MEDIA_PREFIX}${record.key}`] = record;
        existingByRemote.set(file.id, record);
        newMedia.push(record);
        mediaCount += 1;
      }

      // Malformed legacy key: fall back to the global barrier BEFORE writing.
      if(Object.keys(pendingWrites).some(key=>key.startsWith(MEDIA_PREFIX+'drime:')))endDrimeMutation=this.catalogRevisionJournal.beginUntrackedMutation();
      const wroteEntries = Object.keys(pendingWrites).length > 0;
      try {
        if (wroteEntries) await this.withLegacyMediaMutation(async () => {
          if (!newMedia.length) {
            if(this.historyEnabled()){
              await commitTrackedMediaChange(this.ctx.storage,CATALOG_REVISION_KEY,projectSyncHistoryKeys(pendingWrites,MEDIA_PREFIX),tx=>tx.put(pendingWrites));
              this.notifyCatalogChanged();
            }else await this.ctx.storage.put(pendingWrites);
            this.auditPoint('drive','sync-page','writeKeys',Object.keys(pendingWrites).length);
            return;
          }
          // New imports only; never overwrite historical pointers.
          await this.ctx.storage.transaction(async tx => {
            const indexKeys = [...new Set(newMedia.map(record =>
              remoteMediaIndexKey(record.accountId, record.remoteId)))];
            const indexes = await tx.get<string>(indexKeys);
            const targets = [...new Set([...indexes.values()]
              .filter(key => typeof key === 'string' && key)
              .map(key => MEDIA_PREFIX + key))];
            const indexedRecords = targets.length
              ? await tx.get<MediaRecord>(targets) : new Map<string, MediaRecord>();
            const indexWrites: Record<string, string> = {};
            for (const record of newMedia) {
              const indexKey = remoteMediaIndexKey(record.accountId, record.remoteId);
              if (!validMediaProviderIdentity(record) || isDrimeCatalogAccount(record.accountId)) {
                throw new Error('invalid_google_import_identity');
              }
              const pointer = indexes.get(indexKey);
              const target = typeof pointer === 'string' ? indexedRecords.get(MEDIA_PREFIX + pointer) : undefined;
              const decision = classifyNewGoogleImportIndex(record, pointer, target);
              if (decision === 'conflict') throw new Error('google_import_index_conflict_retry');
              if (decision === 'create') {
                if (indexWrites[indexKey] && indexWrites[indexKey] !== record.key) {
                  throw new Error('google_import_index_conflict_retry');
                }
                indexWrites[indexKey] = record.key;
              }
            }
            await tx.put(pendingWrites);
            if (Object.keys(indexWrites).length) await tx.put(indexWrites);
            if(this.historyEnabled())await this.atomicMediaRevision(tx,projectSyncHistoryKeys(pendingWrites,MEDIA_PREFIX));
            this.auditPoint('drive','sync-page-transaction','writeKeys',Object.keys(pendingWrites).length+Object.keys(indexWrites).length);
          });
          if(this.historyEnabled())this.notifyCatalogChanged();
        });
        if(!this.historyEnabled()){if (wroteRoot || wroteEntries) await this.catalogChanged();}
      } catch (error) {
        // Discard potentially unsaved snapshot.
        this.driveRunCache.clear();
        throw error;
      }
      return {
        folders: folderCount,
        media: mediaCount,
        updated: updatedCount,
      };
    } finally { endDrimeMutation?.(); endCatalogMutation(); }
  }

  async finishDriveSync(
    accountId: string,
    rootRemoteId: string,
    runId: string,
  ): Promise<{ removedMedia: number; removedFolders: number }> {
    const endCatalogMutation = this.catalogRevisionJournal.beginUntrackedMutation(accountId.startsWith('drime:')?'all':'google-only');
    let endDrimeMutation:(()=>void)|undefined;
    try {
      // Final reconciliation requires current SQL state.
      this.driveRunCache.clear();
      let removedMedia = 0;
      let removedFolders = 0;

      // Resolve hidden descendants regardless of page order.
      const originalHidden = await this.getHiddenDriveFolderIds(accountId);
      const parentPrefix = `${DRIVE_FOLDER_PARENT_PREFIX}${accountId}:`;
      const remoteParentEntries = originalHidden.size
        ? await this.ctx.storage.list({ prefix: parentPrefix })
        : new Map<string, unknown>();
      if (originalHidden.size) this.auditScan('drive','sync-finish-parents',remoteParentEntries);
      const hiddenIds = expandHiddenDriveDescendants(
        originalHidden, remoteParentEntries, parentPrefix,
      );
      const newlyHidden = new Set([...hiddenIds].filter(id => !originalHidden.has(id)));
      const newHidden = projectHiddenDriveSyncFlags(newlyHidden, accountId, HIDDEN_DRIVE_FOLDER_PREFIX);
      if (Object.keys(newHidden).length){if(this.historyEnabled())await this.writeFolderCatalog(newHidden);else await this.ctx.storage.put(newHidden);}

      const mediaEntries = await this.ctx.storage.list({ prefix: MEDIA_PREFIX });
      this.auditScan('drive','sync-finish-media',mediaEntries,false,true);
      for (const [storageKey, value] of mediaEntries.entries()) {
        const record = value as MediaRecord;
        if (shouldRemoveHiddenDriveMedia(record, accountId, rootRemoteId, hiddenIds)) {
          await this.deleteMedia(record.key);
          removedMedia += 1;
          continue;
        }
        if (shouldRemoveStaleDriveMedia(record, accountId, runId)) {
          if(storageKey.startsWith(MEDIA_PREFIX+'drime:'))endDrimeMutation??=this.catalogRevisionJournal.beginUntrackedMutation();
          if(this.historyEnabled())await this.writeFolderCatalog([storageKey]);else await this.ctx.storage.delete(storageKey);
          removedMedia += 1;
        }
      }

      const folderEntries = await this.ctx.storage.list({ prefix: FOLDER_PREFIX });
      this.auditScan('drive','sync-finish-folders',folderEntries);
      for (const [storageKey, value] of folderEntries.entries()) {
        const record = value as FolderRecord;
        if (
          shouldRemoveHiddenDriveFolder(record, accountId, hiddenIds) ||
          shouldRemoveStaleDriveFolder(record, accountId, rootRemoteId, runId)
        ) {
          if(this.historyEnabled())await this.writeFolderCatalog([storageKey]);else await this.ctx.storage.delete(storageKey);
          removedFolders += 1;
        }
      }

      const account = await this.getStoredGoogleAccount(accountId);
      if (account) {
        await this.upsertGoogleAccount(
          projectFinishedDriveSyncAccount(account, rootRemoteId, new Date().toISOString()),
        );
      }

      if(!this.historyEnabled()){if (removedMedia || removedFolders) await this.catalogChanged();}
      return { removedMedia, removedFolders };
    } finally { endDrimeMutation?.(); endCatalogMutation(); }
  }

  async registerUploadSession(record: UploadSessionRecord): Promise<void> {
    if (record.opfsSourceKey) {
      // A secondary upload's source identity survives a lost browser reply.
      // This OPFS pointer is stored only in the separate secondary DO instance.
      const end=this.opfsSessionAbsence.beginUnindexedWrite();
      try {
        await this.ctx.storage.put(
          projectSecondaryUploadWrites(record, UPLOAD_PREFIX, record.opfsSourceKey),
        );
      } finally {end();}
    } else {
      await this.ctx.storage.put(uploadSessionStorageKey(record.key, UPLOAD_PREFIX), record);
    }
  }

  /**
   * AUDIO-only maintenance, throttled to one metadata scan per week on
   * successful audio session creation. No timers, cron or additional DO binding.
   */
  async pruneAbandonedAudioUploadSessions(now = Date.now()): Promise<number> {
    const shouldScan = await this.ctx.storage.transaction(async tx => {
      const nextAt = await tx.get<number>(AUDIO_UPLOAD_CLEANUP_NEXT_AT_KEY);
      if (nextAt && nextAt > now) return false;
      await tx.put(AUDIO_UPLOAD_CLEANUP_NEXT_AT_KEY, now + AUDIO_UPLOAD_CLEANUP_INTERVAL_MS);
      return true;
    });
    if (!shouldScan) return 0;

    const candidates = await this.ctx.storage.list<UploadSessionRecord>({ prefix: UPLOAD_PREFIX });
    this.auditScan('audio','upload-cleanup-sessions',candidates);
    let removed = 0;
    for (const [storageKey, candidate] of candidates) {
      if (!isExpiredIncompleteAudioUpload(candidate, now)) continue;
      // Recheck atomically: registration may just have saved a real Drive ID.
      const deleted = await this.ctx.storage.transaction(async tx => {
        const latest = await tx.get<UploadSessionRecord>(storageKey);
        if (!isExpiredIncompleteAudioUpload(latest, now)) return false;
        await tx.delete(storageKey);
        return true;
      });
      if (deleted) removed += 1;
    }
    return removed;
  }

  async getUploadSession(key: string): Promise<UploadSessionRecord | null> {
    this.auditPoint('shared','upload-session-by-id','readKeys');
    return await this.ctx.storage.get<UploadSessionRecord>(uploadSessionStorageKey(key, UPLOAD_PREFIX)) ?? null;
  }

  async getOpfsActiveUpload(sourceKey: string): Promise<UploadSessionRecord | null> {
    const pointer = opfsActiveUploadPointerKey(sourceKey);
    const uploadKey = await this.ctx.storage.get<string>(pointer);
    this.auditPoint('opfs','upload-session-pointer','readKeys');
    if (uploadKey) {
      const upload = await this.getUploadSession(uploadKey);
      if (matchesOpfsIndexedSession(upload, sourceKey)) return upload;
    }
    // A proven absence in the separate secondary instance skips repeated
    // full recovery scans. Existing or stale pointers retain legacy recovery.
    if(!uploadKey&&this.opfsSessionAbsence.definitelyAbsent('opfs',sourceKey))return null;
    const generation=this.opfsSessionAbsence.generation;
    // Recovery for sessions created before the active-index migration.
    // Read-only scan of THIS secondary DO's upload records, not primary Drive.
    const sessions = await this.ctx.storage.list<UploadSessionRecord>({ prefix: UPLOAD_PREFIX });
    this.opfsSessionAbsence.rememberCompleteScan(generation,Array.from(sessions.values()).filter(row=>typeof row.opfsSourceKey==='string'&&row.opfsSourceKey).map(row=>({accountId:'opfs',remoteId:row.opfsSourceKey!})));
    this.auditScan('opfs','legacy-upload-session-lookup',sessions);
    const previous = projectLatestLegacyOpfsSession(sessions.values(), sourceKey);
    if (!previous) return null;
    await this.ctx.storage.put(pointer, previous.key);
    return previous;
  }

  /**
   * Durable, per-source initialization lease. Two phones must never open
   * different Google resumable sessions for the same original video while
   * the first request awaits Google OAuth/quota/network APIs.
   *
   * Acquiring this lease is atomic in the secondary account Durable Object;
   * unrelated source keys can continue independently. Expiry recovers a
   * request whose Worker was terminated before its finally block.
   */
  async claimOpfsUploadInitialization(sourceKey: string): Promise<string | null> {
    const key = opfsUploadInitializationLeaseKey(sourceKey);
    return this.ctx.storage.transaction(async tx => {
      const existing = await tx.get<{ token: string; expiresAt: number }>(key);
      if (existing && isActiveOpfsUploadLease(existing, Date.now())) return null;
      const token = crypto.randomUUID();
      await tx.put(key, projectOpfsUploadLease(token, Date.now()));
      return token;
    });
  }

  async releaseOpfsUploadInitialization(sourceKey: string, token: string): Promise<void> {
    const key = opfsUploadInitializationLeaseKey(sourceKey);
    await this.ctx.storage.transaction(async tx => {
      const existing = await tx.get<{ token: string; expiresAt: number }>(key);
      if (isOwnedOpfsUploadLease(existing, token)) await tx.delete(key);
    });
  }

  async deleteUploadSession(key: string): Promise<void> {
    const record = await this.getUploadSession(key);
    if (record?.opfsSourceKey) {
      const pointer = opfsActiveUploadPointerKey(record.opfsSourceKey);
      const current = await this.ctx.storage.get<string>(pointer);
      if (shouldDeleteOpfsActivePointer(current, key)) await this.ctx.storage.delete(pointer);
    }
    await this.ctx.storage.delete(uploadSessionStorageKey(key, UPLOAD_PREFIX));
  }

  // Stored ONLY in the secondary GoogleAccountStore Durable Object instance.
  async getOpfsVideo(sourceKey: string): Promise<OpfsVideoRecord | null> {
    this.auditPoint('opfs','video-by-source','readKeys');
    return await this.ctx.storage.get<OpfsVideoRecord>(opfsVideoStorageKey(sourceKey)) ?? null;
  }

  async putOpfsVideo(record: OpfsVideoRecord): Promise<void> {
    await this.ctx.storage.put(opfsVideoStorageKey(record.sourceKey), record);
    this.auditPoint('opfs','video-register','writeKeys');
  }

  async listOpfsVideos(): Promise<OpfsVideoRecord[]> {
    const records = await this.ctx.storage.list<OpfsVideoRecord>({ prefix: 'opfs-video:' });
    this.auditScan('opfs','list-opfs-videos',records);
    return projectSortedOpfsVideoRecords(records.values());
  }

  async canAttemptLogin(key: string): Promise<number> {
    const state = await this.ctx.storage.get<LoginState>(`login:${key}`);

    if (!state || state.blockedUntil <= Date.now()) {
      return 0;
    }

    return state.blockedUntil - Date.now();
  }

  async recordLoginFailure(key: string): Promise<void> {
    const storageKey = `login:${key}`;
    const previous = await this.ctx.storage.get<LoginState>(storageKey);
    const failures = (previous?.blockedUntil && previous.blockedUntil > Date.now())
      ? previous.failures
      : (previous?.failures ?? 0) + 1;

    await this.ctx.storage.put<LoginState>(storageKey, {
      failures,
      blockedUntil: failures >= LOGIN_LIMIT ? Date.now() + LOGIN_BLOCK_MS : 0,
    });
  }

  async clearLoginFailures(key: string): Promise<void> {
    await this.ctx.storage.delete(`login:${key}`);
  }
}

function json(data: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('cache-control', 'no-store');

  return new Response(JSON.stringify(data), {
    ...init,
    headers,
  });
}

function readCookie(request: Request, name: string) {
  const cookie = request.headers.get('cookie') ?? '';

  for (const part of cookie.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) {
      return decodeURIComponent(value.join('='));
    }
  }

  return null;
}

function constantTimeStringEqual(left: string, right: string) {
  if (left.length !== right.length) {
    return false;
  }

  let result = 0;
  for (let index = 0; index < left.length; index += 1) {
    result |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }

  return result === 0;
}

async function passwordMatches(candidate: string, expected: string) {
  const [candidateHash, expectedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(candidate)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);

  const left = new Uint8Array(candidateHash);
  const right = new Uint8Array(expectedHash);

  let result = 0;
  for (let index = 0; index < left.length; index += 1) {
    result |= left[index] ^ right[index];
  }

  return result === 0;
}

function base64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

async function signSession(payload: string, secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return base64Url(new Uint8Array(signature));
}

async function createSessionCookie(secret: string) {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = `v1.${expires}`;
  const signature = await signSession(payload, secret);
  const value = `${payload}.${signature}`;

  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_SECONDS}`;
}

async function createDeviceToken(secret: string) {
  const expires = Math.floor(Date.now() / 1000) + DEVICE_TOKEN_SECONDS;
  const nonce = crypto.randomUUID();
  const payload = `d1.${expires}.${nonce}`;
  const signature = await signSession(payload, secret);
  return `${payload}.${signature}`;
}

async function deviceTokenMatches(token: string, secret: string) {
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'd1') return false;

  const expires = Number(parts[1]);
  if (!Number.isFinite(expires) || expires <= Math.floor(Date.now() / 1000)) {
    return false;
  }

  const payload = `${parts[0]}.${parts[1]}.${parts[2]}`;
  const expected = await signSession(payload, secret);
  return constantTimeStringEqual(parts[3], expected);
}


function getAppAccessPassword(env: Env) {
  return env.APP_ACCESS_PASSWORD ?? env.App_access_password;
}

async function isAuthenticated(request: Request, env: Env) {
  const accessPassword = getAppAccessPassword(env);

  if (!accessPassword) {
    return false;
  }

  const token = readCookie(request, SESSION_COOKIE);
  if (!token) {
    return false;
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    return false;
  }

  const expires = Number(parts[1]);
  if (!Number.isFinite(expires) || expires <= Math.floor(Date.now() / 1000)) {
    return false;
  }

  const payload = `${parts[0]}.${parts[1]}`;
  const expected = await signSession(payload, accessPassword);
  return constantTimeStringEqual(parts[2], expected);
}

async function admitDrimeDelivery(env: Env, kind: 'thumbnail'|'media', read: () => Promise<Response>): Promise<Response> {
  // Dedicated instance of the existing DO class; memory only, no catalog scans or SQL writes.
  const admission = env.GOOGLE_ACCOUNTS.getByName('drime-read-admission');
  const retry = await admission.admitDrimeRead(kind);
  if(retry > 0) return json({error:'drime_read_deferred'},{status:429,headers:{'retry-after':String(retry),'cache-control':'private, no-store','x-hn-drime-admission':'local'}});
  const response = await read();
  if(response.status===429) await admission.noteDrimeReadCooldown(Number(response.headers.get('retry-after') || 60));
  return response;
}

/** Authenticated owner read: exact immutable JPEG cache first, provider on
 * miss. Reuse an exact confirmed in-memory catalog record when available;
 * otherwise the provider independently verifies the parent and sidecar.
 * No SQL or R2 lookup, and no original download for a gallery tile. */
async function directDrimeDerivative(request:Request,url:URL,mediaKey:string,env:Env,ctx:ExecutionContext,display=false):Promise<Response|null>{
 const identity=drimeDirectIdentity(url.searchParams);
 if(!identity)return ['drimeId','drimeHash','drimeSize'].some(k=>url.searchParams.has(k))?json({error:'invalid_drime_source'},{status:400,headers:{'cache-control':'private, no-store'}}):null;
 const headerHint=request.headers.get('x-hn-drime-snapshot');
 // Native and browser video posters cannot set this header. Accept only the
 // same bounded descriptor on thumbnail GET, never an arbitrary URL or token.
 const posterHint=url.searchParams.get('drimePoster');
 if(url.searchParams.has('drimePoster')&&(display||!url.pathname.endsWith('/thumbnail')||url.searchParams.getAll('drimePoster').length!==1||!posterHint||headerHint&&headerHint!==posterHint))return json({error:'invalid_drime_source'},{status:400,headers:{'cache-control':'private, no-store'}});
 // Native image loading cannot attach a custom header. The same exact
 // immutable descriptor is accepted on authenticated derivative GETs only.
 const imageHint=url.searchParams.get('drimeImage');
 if(url.searchParams.has('drimeImage')&&(url.searchParams.getAll('drimeImage').length!==1||!imageHint||imageHint.length>8192||posterHint||headerHint&&headerHint!==imageHint))return json({error:'invalid_drime_source'},{status:400,headers:{'cache-control':'private, no-store'}});
 const hint=headerHint||posterHint||imageHint;
 if(hint){
  const media=drimeSnapshotRecord(mediaKey,hint,display);
  if(!media||media.remoteId!==identity.remoteId||media.remoteHash!==identity.remoteHash||media.size!==identity.size)return json({error:'invalid_drime_source'},{status:400,headers:{'cache-control':'private, no-store'}});
  return deliverDrimeEdgeThumbnail(caches.default,url.origin,media,async()=>{
   const admission=env.GOOGLE_ACCOUNTS.getByName('drime-read-admission');
   if(display)return admission.readDrimeDisplay(media);
   // On an edge miss only, reuse a matching immutable, server-owned receipt.
   // A cold/invalidated catalog record still uses the existing live model check.
   const cached=await Promise.resolve().then(()=>googleStore(env).getCachedDrimeReadableMedia(mediaKey)).catch(()=>null);
   const receipt=drimeDerivativeDescriptor(media);
   const trusted=cached&&receipt&&drimeDerivativeDescriptor(cached)?.identity===receipt.identity?cached:null;
   return trusted?admission.readDrimeThumbnail(trusted,true):admission.readDrimeThumbnail(media);
  },task=>ctx.waitUntil(task),display,request);
 }
 if(display)return json({error:'invalid_drime_display_source'},{status:400,headers:{'cache-control':'private, no-store'}});
 return admitDrimeDelivery(env,'thumbnail',()=>deliverDrimeDirectThumbnail(env.DRIME_STORAGE,url.searchParams));
}

function googleStore(env: Env) {
  return env.GOOGLE_ACCOUNTS.getByName('primary');
}

function clearCookie(name: string) {
  return `${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

async function exchangeAuthorizationCode(
  code: string,
  callback: string,
  env: Env,
) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new Error('google_oauth_not_configured');
  }

  const body = new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: callback,
    grant_type: 'authorization_code',
  });

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  if (!response.ok) {
    throw new Error('google_token_exchange_failed');
  }

  return response.json() as Promise<{
    access_token: string;
    refresh_token?: string;
    scope?: string;
  }>;
}

const googleAccessTokenCache = new Map<string, { token: string; expiresAt: number }>();

async function refreshGoogleAccessToken(refreshToken: string, env: Env) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new Error('google_oauth_not_configured');
  }

  const cached = googleAccessTokenCache.get(refreshToken);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  if (!response.ok) {
    googleAccessTokenCache.delete(refreshToken);
    throw new Error('google_refresh_failed');
  }

  const data = await response.json() as {
    access_token?: string;
    expires_in?: number;
  };

  if (!data.access_token) {
    throw new Error('google_refresh_missing_access_token');
  }

  const ttlMs = Math.max(5 * 60_000, (Number(data.expires_in) || 3600) * 1000);
  googleAccessTokenCache.set(refreshToken, {
    token: data.access_token,
    expiresAt: Date.now() + ttlMs,
  });

  return data.access_token;
}

async function generateFreshNativeGoogleId(accessToken: string): Promise<string> {
  const response = await fetch('https://www.googleapis.com/drive/v3/files/generateIds?count=1&space=drive&type=files', {
    headers: { authorization: 'Bearer ' + accessToken },
  });
  if (!response.ok) throw new Error('google_upload_identity_failed');
  const data = await response.json() as { ids?: unknown };
  const id = Array.isArray(data.ids) && data.ids.length === 1 ? data.ids[0] : null;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(id)) throw new Error('google_upload_identity_invalid');
  return id;
}

async function initiateDriveUpload(
  accessToken: string,
  fileName: string,
  mimeType: string,
  size: number,
  freshRemoteId?: string,
) {
  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,mimeType,md5Checksum,sha256Checksum,webViewLink',
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json; charset=UTF-8',
        'x-upload-content-type': mimeType || 'application/octet-stream',
        'x-upload-content-length': String(size),
      },
      body: JSON.stringify({
        name: fileName,
        mimeType: mimeType || 'application/octet-stream',
        ...(freshRemoteId ? { id: freshRemoteId } : {}),
      }),
    },
  );

  if (!response.ok) {
    throw new Error('google_upload_session_failed');
  }

  const sessionUrl = response.headers.get('location');
  if (!sessionUrl) {
    throw new Error('google_upload_session_missing_location');
  }

  return sessionUrl;
}

async function getDriveAccount(accessToken: string) {
  const response = await fetch(
    'https://www.googleapis.com/drive/v3/about?fields=user,storageQuota',
    {
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (!response.ok) {
    throw new Error('google_drive_about_failed');
  }

  return response.json() as Promise<{
    user?: {
      displayName?: string;
      emailAddress?: string;
      permissionId?: string;
    };
    storageQuota?: {
      limit?: string;
      usage?: string;
    };
  }>;
}

async function getDriveFileMetadata(accessToken: string, remoteId: string) {
  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(remoteId)}?fields=id,name,size,mimeType,createdTime,modifiedTime,trashed,md5Checksum,sha256Checksum&supportsAllDrives=true`,
    {
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (!response.ok) {
    throw new Error(`google_drive_file_metadata_failed_${response.status}`);
  }

  return response.json() as Promise<{
    id?: string;
    name?: string;
    size?: string;
    mimeType?: string;
    createdTime?: string;
    modifiedTime?: string;
    trashed?: boolean;
    md5Checksum?: string;
    sha256Checksum?: string;
  }>;
}


const httpSqlAudit=new SqlAudit();
export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if(url.pathname.startsWith(DRIME_EDGE_PREFIX))return new Response(null,{status:404,headers:{'cache-control':'private, no-store'}});
    const accessPassword = getAppAccessPassword(env);
    const authenticated = await isAuthenticated(request, env);

    if (url.pathname === '/api/health') {
      return json({ ok: true, service: 'havana-nice-cloud', catalogProtocol: 'etag-v1' });
    }

    if (url.pathname === '/api/auth/status') {
      const headers = new Headers();

      // Ordinary status checks must not rotate the exact session token
      // bound to native offline receipts. Renew only near expiry.
      if (authenticated && accessPassword) {
        const token = readCookie(request, SESSION_COOKIE);
        const expires = Number(token?.split('.')[1]);
        if (Number.isFinite(expires) && expires - Math.floor(Date.now() / 1000) <= 7 * 86400) {
          headers.append('set-cookie', await createSessionCookie(accessPassword));
        }
      }

      return json(
        {
          configured: Boolean(accessPassword),
          authenticated,
        },
        { headers },
      );
    }

    if (url.pathname === '/api/auth/device' && request.method === 'POST') {
      if (!accessPassword) {
        return json({ error: 'app_access_not_configured' }, { status: 503 });
      }

      const body = await request.json().catch(() => null) as { token?: string } | null;
      const valid = Boolean(
        body?.token &&
        await deviceTokenMatches(body.token, accessPassword),
      );

      if (!valid) {
        return json({ error: 'invalid_device_token' }, { status: 401 });
      }

      const headers = new Headers();
      headers.append('set-cookie', await createSessionCookie(accessPassword));

      return json(
        {
          ok: true,
          deviceToken: await createDeviceToken(accessPassword),
        },
        { headers },
      );
    }

    if (url.pathname === '/api/auth/login' && request.method === 'POST') {
      if (!accessPassword) {
        return json({ error: 'app_access_not_configured' }, { status: 503 });
      }

      const clientKey = request.headers.get('cf-connecting-ip') ?? 'unknown';
      const store = googleStore(env);
      const blockedFor = await store.canAttemptLogin(clientKey);

      if (blockedFor > 0) {
        return json(
          { error: 'too_many_attempts', retryAfterSeconds: Math.ceil(blockedFor / 1000) },
          { status: 429 },
        );
      }

      const body = await request.json().catch(() => null) as { password?: string } | null;
      const valid = Boolean(
        body?.password &&
        await passwordMatches(body.password, accessPassword),
      );

      if (!valid) {
        await store.recordLoginFailure(clientKey);
        return json({ error: 'invalid_password' }, { status: 401 });
      }

      await store.clearLoginFailures(clientKey);

      const headers = new Headers();
      headers.append('set-cookie', await createSessionCookie(accessPassword));

      return json(
        {
          ok: true,
          deviceToken: await createDeviceToken(accessPassword),
        },
        { headers },
      );
    }

    if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
      const headers = new Headers();
      headers.append('set-cookie', clearCookie(SESSION_COOKIE));
      return json({ ok: true }, { headers });
    }

    if (!authenticated) {
      return json({ error: 'authentication_required' }, { status: 401 });
    }
    httpSqlAudit.request(url,request.method,request.headers.has('range'),Date.now(),request.headers.get('x-hn-offline-sync')==='1');

    if(url.pathname==='/api/catalog/maintenance')return handleNativeMaintenance(request,q=>googleStore(env).readNativeMaintenance(q));

    if(url.pathname==='/api/admin/catalog-history-status'&&request.method==='GET'){
const headers={'cache-control':'private,no-store'};
try{return json({ready:await googleStore(env).durableArmReady()},{headers});}catch{return json({ready:false},{status:503,headers});}
}
    if(url.pathname==='/api/catalog/events'&&request.method==='GET'){
      if(request.headers.get('origin')!==url.origin||request.headers.get('upgrade')?.toLowerCase()!=='websocket'){
        return new Response(null,{status:403});
      }
      return googleStore(env).fetch(request);
    }

    if(url.pathname==='/api/storage/drime/cleanup'&&request.method==='POST'){
      const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff'};
      if(request.headers.get('origin')!==url.origin)return json({error:'invalid_origin'},{status:403,headers});
      const body=await request.json().catch(()=>null) as {confirm?:string}|null;
      if(body?.confirm!=='cancel-stale-incomplete')return json({error:'confirmation_required'},{status:400,headers});
      try{return json(await googleStore(env).cleanupStaleDrimeUploads(),{headers});}
      catch{return json({error:'drime_cleanup_unconfirmed'},{status:503,headers});}
    }

    if (url.pathname === '/api/storage/drime/diagnostics' && request.method === 'POST') {
      return handleDrimeDiagnostics(request,url.origin,cursor=>googleStore(env).inspectDrimeUploads(cursor));
    }

    // Existing private session; no Google catalog read, token exposure or polling.
    if (url.pathname === '/api/storage/drime' && request.method === 'GET') {
      const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
      try {
        if (!env.DRIME_STORAGE) return json({ connected: false, error: 'not_configured' }, { status: 503, headers });
        const quota = await env.DRIME_STORAGE.getQuota() as { connected?: boolean; usedBytes?: number; totalBytes?: number; availableBytes?: number } | null;
        if (!quota?.connected || typeof quota.usedBytes !== 'number' || typeof quota.totalBytes !== 'number' || typeof quota.availableBytes !== 'number' ||
            !Number.isSafeInteger(quota.usedBytes) || !Number.isSafeInteger(quota.totalBytes) || !Number.isSafeInteger(quota.availableBytes) ||
            quota.usedBytes < 0 || quota.totalBytes < 0 || quota.availableBytes !== Math.max(0,quota.totalBytes-quota.usedBytes)) {
          return json({ connected: false, error: 'provider_unavailable' }, { status: 502, headers });
        }
        return json({ connected: true, usedBytes: quota.usedBytes, totalBytes:quota.totalBytes, availableBytes: quota.availableBytes, writeReady: env.DRIME_WRITE_ENABLED==='1' }, { headers });
      } catch {
        return json({ connected: false, error: 'provider_unavailable' }, { status: 502, headers });
      }
    }

    if (url.pathname === '/api/storage/drime/test' && request.method === 'POST') {
      const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
      if (request.headers.get('origin') !== url.origin ||
          !request.headers.get('content-type')?.startsWith('application/json')) {
        return json({ error: 'invalid_origin' }, { status: 403, headers });
      }
      try {
        if (!env.DRIME_STORAGE) return json({ ok: false, stage: 'configuration', cleaned: false }, { status: 503, headers });
        const result = await env.DRIME_STORAGE.testStorage() as { ok?: boolean; stage?: string; cleaned?: boolean } | null;
        const allowed = ['configuration', 'presign', 'transfer', 'register', 'download', 'integrity', 'verified'];
        const stage = result?.stage && allowed.includes(result.stage) ? result.stage : 'service';
        return json({ ok: result?.ok === true && stage === 'verified', stage, cleaned: result?.cleaned === true }, { headers });
      } catch {
        return json({ ok: false, stage: 'service', cleaned: false }, { status: 502, headers });
      }
    }

    if (url.pathname === '/api/admin/cloudflare-usage' && request.method === 'GET') {
      // Authenticated usage; no DO read or private identifiers.
      const usage = await readCloudflareUsage(env, new Date(), url.searchParams.get('fresh') === '1');
      return json(usage, {
        headers: {
          'cache-control': 'private, no-store, max-age=0',
          'x-content-type-options': 'nosniff',
        },
      });
    }

    // Private point lookup; no scan, provider or mutation.
    if (url.pathname === '/api/catalog/item' && request.method === 'GET') {
      const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
      const key = url.searchParams.get('key');
      const kind = url.searchParams.get('kind');
      if (!key || key.length > 512 || /[\u0000-\u001f\u007f]/u.test(key) ||
          url.searchParams.getAll('key').length !== 1 || url.searchParams.getAll('kind').length !== 1 ||
          (kind !== 'photo' && kind !== 'video' && kind !== 'audio')) {
        return json({ error: 'invalid_catalog_item' }, { status: 400, headers });
      }
      try {
        const store = googleStore(env);
        const row = kind === 'audio' ? await store.getAudio(key) : await store.getMedia(key);
        if (!row || row.key !== key || row.trashedAt ||
            (kind !== 'audio' && !row.mimeType.startsWith(kind === 'photo' ? 'image/' : 'video/')) ||
            ('driveTrashed' in row && row.driveTrashed)) return json({ item: null }, { headers });
        return json({ item: {
          key: row.key, accountId: row.accountId, remoteId: row.remoteId,
          name: row.name, size: row.size, mimeType: row.mimeType, uploadedAt: row.uploadedAt,
          driveModifiedAt: 'driveModifiedAt' in row ? row.driveModifiedAt : null,
          sha256Checksum: 'sha256Checksum' in row ? row.sha256Checksum : null,
          trashedAt: null, driveTrashed: false,
        } }, { headers });
      } catch (error) {
        return json({ error: 'catalog_item_unavailable', reason: classifyBootstrapStorageFailure(error) },
          { status: 503, headers });
      }
    }

    if (url.pathname === '/api/bootstrap' && request.method === 'GET') {
      const store = googleStore(env);
      let etag = '';
      let stage = 'accounts';
      let recoveredSnapshotProof: string | null = null;
      let accounts: PublicGoogleAccount[];
      let folders: FolderRecord[];
      let items: MediaRecord[];
      try {
        const revision = await store.getCatalogRevision();
        etag = '"hn-catalog-' + revision + '"';
        if (clientHasCurrentCatalogVersion(request.headers, etag)) {
          const proof=request.headers.get('x-hn-catalog-snapshot-proof');
          if(env.CATALOG_DELTA_ENABLED==='1' && request.headers.get('x-hn-catalog-delta')==='1' &&
             proof && /^[0-9a-f-]{36}$/i.test(proof)){
            await store.renewCatalogProof(revision,proof).catch(()=>false);
          }
          return new Response(null, { status: 304, headers: { etag, 'cache-control': 'no-store' } });
        }
        console.info('hn-catalog-request',{delta:request.headers.get('x-hn-catalog-delta')==='1',base:request.headers.has('x-hn-catalog-version')||request.headers.has('if-none-match'),proof:request.headers.get('x-hn-catalog-snapshot-proof')?.startsWith('c1.')?'signed':request.headers.has('x-hn-catalog-snapshot-proof')?'other':'absent',native:/^okhttp\//i.test(request.headers.get('user-agent')??'')});
        if (env.CATALOG_DELTA_ENABLED === '1' &&
            request.headers.get('x-hn-catalog-delta') === '1') {
          stage = 'catalog';
          const applicationTag = request.headers.get('x-hn-catalog-version')?.replace(/^W\//,'');
          const standardTag = request.headers.get('if-none-match')?.replace(/^W\//,'');
          const baseTag = applicationTag ?? standardTag;
          const baseMatch = baseTag?.match(/^"hn-catalog-([A-Za-z0-9_-]{1,128})"$/);
          const snapshotProof = request.headers.get('x-hn-catalog-snapshot-proof');
          if (baseMatch && (!applicationTag || !standardTag || applicationTag === standardTag) &&
              validSnapshotCertificate(snapshotProof)) {
            const delta = await store.readCatalogDelta(baseMatch[1], snapshotProof, request.headers.get('x-hn-catalog-folders')==='1', request.headers.get('x-hn-catalog-large')==='1');
            console.info('hn-catalog-delta-result',{ok:!!delta});
            if (delta) {
              const deltaTag = '"hn-catalog-' + delta.revision + '"';
              return json({ kind: 'catalog-delta-v1', ...delta }, {
                headers: { 'cache-control': 'private, no-store', etag: deltaTag },
              });
            }
          } else console.info('hn-catalog-delta-skip',{base:!!baseMatch,agree:!applicationTag||!standardTag||applicationTag===standardTag,proof:validSnapshotCertificate(snapshotProof)});
            const snapshot = await store.readCertifiedCatalogSnapshot();
          if (!snapshot) {
            return json({ error: 'bootstrap_catalog_changed_during_read' }, {
              status: 503, headers: { 'cache-control': 'private, no-store' },
            });
          }
          const snapshotTag = '"hn-catalog-' + snapshot.revision + '"';
          return json(buildBootstrapCatalogResponse({
            configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
            callback: `${url.origin}/api/oauth/google/callback`,
            scope: DRIVE_SCOPE,
          }, snapshot.accounts, snapshot.folders, snapshot.items, snapshotTag), {
            headers: { 'cache-control': 'private, no-store', etag: snapshotTag,
              'x-hn-catalog-snapshot-proof': snapshot.snapshotProof },
          });
        }
        const legacySnapshot = await store.readCertifiedCatalogSnapshot();
        if (legacySnapshot && legacySnapshot.revision === revision) {
          ({ accounts, folders, items } = legacySnapshot);
          if (env.CATALOG_DELTA_ENABLED === '1') recoveredSnapshotProof = legacySnapshot.snapshotProof;
        } else {
          if (await store.getCatalogRevision() !== revision) {
            return json({error: 'bootstrap_catalog_changed_during_read'}, {status: 503});
          }
          accounts = await store.listBootstrapAccounts(revision);
          stage = 'folders';
          folders = await store.listBootstrapFolders(revision);
          stage = 'media';
          items = await store.listBootstrapMedia(revision);
        }
        if (await store.getCatalogRevision() !== revision) {
          return json({error: 'bootstrap_catalog_changed_during_read'}, {status: 503});
        }
      } catch (error) {
        console.error('bootstrap storage read failed', stage, error);
        const reason = classifyBootstrapStorageFailure(error);
        return json(
          { error: 'bootstrap_storage_read_failed', stage, reason },
          { status: 503 },
        );
      }

      return json(buildBootstrapCatalogResponse({
        configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
        callback: `${url.origin}/api/oauth/google/callback`,
        scope: DRIVE_SCOPE,
      }, accounts, folders, items, etag), {
        headers: {
          'cache-control': 'private, no-cache',
          etag,
          ...(recoveredSnapshotProof ? { 'x-hn-catalog-snapshot-proof': recoveredSnapshotProof } : {}),
        },
      });
    }

    // OPFS secondary Google Drive: separate namespace; never mix with primary.
    if (url.pathname === '/api/opfs/google/status') {
      const accounts = await env.GOOGLE_ACCOUNTS.getByName('opfs-video-secondary').listGoogleAccounts();
      const account = accounts[0];
      return json({ linked: Boolean(account), email: account?.email ?? null, configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) }, { headers: { 'cache-control': 'no-store' } });
    }

    // Live, read-only storage quota for the OPFS secondary Google account.
    // Never query or mutate the primary gallery account to populate this bar.
    if (url.pathname === '/api/opfs/google/quota' && request.method === 'GET') {
      const accounts = await env.GOOGLE_ACCOUNTS.getByName('opfs-video-secondary').listStoredGoogleAccounts();
      if (accounts.length !== 1) {
        return json({ error: 'secondary_account_not_connected' }, { status: 409, headers: { 'cache-control': 'private, no-store' } });
      }
      try {
        const accessToken = await refreshGoogleAccessToken(accounts[0].refreshToken, env);
        const about = await getDriveAccount(accessToken);
        const limit = Number(about.storageQuota?.limit);
        const usage = Number(about.storageQuota?.usage);
        if (!about.storageQuota?.limit || !about.storageQuota?.usage ||
            !Number.isSafeInteger(limit) || limit <= 0 ||
            !Number.isSafeInteger(usage) || usage < 0) {
          return json({ error: 'secondary_quota_unavailable' }, { status: 503, headers: { 'cache-control': 'private, no-store' } });
        }
        return json({
          email: accounts[0].email,
          usedBytes: usage,
          totalBytes: limit,
          freeBytes: Math.max(0, limit - usage),
          checkedAt: new Date().toISOString(),
        }, { headers: { 'cache-control': 'private, no-store' } });
      } catch (error) {
        console.error('Secondary Drive quota refresh failed', error);
        return json({ error: 'secondary_quota_refresh_failed' }, { status: 502, headers: { 'cache-control': 'private, no-store' } });
      }
    }

    if (url.pathname === '/api/opfs/google/start') {
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return json({ error: 'google_oauth_not_configured' }, { status: 503 });
      const state = crypto.randomUUID();
      const callback = `${url.origin}/api/opfs/google/callback`;
      const authorization = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authorization.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
      authorization.searchParams.set('redirect_uri', callback);
      authorization.searchParams.set('response_type', 'code');
      authorization.searchParams.set('scope', DRIVE_SCOPE);
      authorization.searchParams.set('access_type', 'offline');
      authorization.searchParams.set('prompt', 'consent select_account');
      authorization.searchParams.set('state', state);
      const headers = new Headers({ location: authorization.toString(), 'cache-control': 'no-store' });
      headers.append('set-cookie', `hn_opfs_oauth_state=${encodeURIComponent(state)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
      return new Response(null, { status: 302, headers });
    }

    if (url.pathname === '/api/opfs/google/callback') {
      const expected = readCookie(request, 'hn_opfs_oauth_state');
      const returned = url.searchParams.get('state');
      const code = url.searchParams.get('code');
      if (!expected || !returned || expected !== returned || !code) return json({ error: 'invalid_opfs_oauth_response' }, { status: 400 });
      try {
        const token = await exchangeAuthorizationCode(code, `${url.origin}/api/opfs/google/callback`, env);
        if (!token.refresh_token) return json({ error: 'missing_google_refresh_token' }, { status: 400 });
        const about = await getDriveAccount(token.access_token);
        const googleUser = about.user;
        if (!googleUser?.permissionId || !googleUser.emailAddress) return json({ error: 'missing_google_account_identity' }, { status: 502 });
        const store = env.GOOGLE_ACCOUNTS.getByName('opfs-video-secondary');
        const existing = await store.listGoogleAccounts();
        if (existing.length && existing[0].id !== googleUser.permissionId) return json({ error: 'opfs_account_already_linked' }, { status: 409 });
        await store.upsertGoogleAccount({
          id: googleUser.permissionId, email: googleUser.emailAddress,
          displayName: googleUser.displayName ?? googleUser.emailAddress,
          refreshToken: token.refresh_token,
          quotaLimit: about.storageQuota?.limit ? Number(about.storageQuota.limit) : null,
          quotaUsage: about.storageQuota?.usage ? Number(about.storageQuota.usage) : null,
          connectedAt: new Date().toISOString(), lastOAuthAuthorizationAt: new Date().toISOString(),
          driveScope: token.scope || DRIVE_SCOPE, fullDriveAccess: true,
        });
        const headers = new Headers({ location: '/?opfs=connected', 'cache-control': 'no-store' });
        headers.append('set-cookie', clearCookie('hn_opfs_oauth_state'));
        return new Response(null, { status: 302, headers });
      } catch (error) {
        console.error('OPFS Google OAuth callback failed', error);
        const headers = new Headers({ location: '/?opfs=error', 'cache-control': 'no-store' });
        headers.append('set-cookie', clearCookie('hn_opfs_oauth_state'));
        return new Response(null, { status: 302, headers });
      }
    }

    // Separate compressed-video uploads never touch the primary catalog.
    if (url.pathname.startsWith('/api/opfs/video/')) {
      const response = await handleOpfsVideoRequest(
        request, url,
        env.GOOGLE_ACCOUNTS.getByName('opfs-video-secondary'),
        {
          accessToken: (refreshToken) => refreshGoogleAccessToken(refreshToken, env),
          initiateUpload: initiateDriveUpload,
          quota: getDriveAccount,
          metadata: getDriveFileMetadata,
          sourceProof: async sourceKey => {
            const item=await googleStore(env).getMedia(sourceKey);
            return item ? videoSourceProof(item) : null;
          },
          sourceAllowed: async (sourceKey) => {
            const item = await googleStore(env).getMedia(sourceKey);
            return Boolean(item && !item.trashedAt && item.mimeType.startsWith('video/'));
          },
        },
      );
      if (response) return response;
    }

    if (url.pathname === '/api/oauth/google/status') {
      return json({
        configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
        callback: `${url.origin}/api/oauth/google/callback`,
        scope: DRIVE_SCOPE,
      });
    }

    if (url.pathname === '/api/books') {
      return handleBookRequest(request, googleStore(env));
    }

    if (url.pathname === '/api/google/accounts') {
      return json({
        accounts: await googleStore(env).listGoogleAccounts(),
      });
    }

    if (url.pathname === '/api/folders') {
      const store = googleStore(env);

      if (request.method === 'GET') {
        return json({
          folders: await store.listFolders(),
        });
      }

      if (request.method === 'POST') {
        const body = await request.json().catch(() => null) as {
          name?: string;
          parentKey?: string | null;
        } | null;

        const { name, parentKey } = normalizeFolderCreateInput(body);

        if (!name) {
          return json({ error: 'folder_name_required' }, { status: 400 });
        }

        // One authoritative folder snapshot covers parent validation and order.
        const folders = await store.listFolders();
        if (parentKey && !folders.some((folder) => folder.key === parentKey)) {
          return json({ error: 'parent_folder_not_found' }, { status: 400 });
        }

        const record: FolderRecord = {
          key: crypto.randomUUID(),
          name,
          parentKey,
          createdAt: new Date().toISOString(),
          sortOrder: nextFolderSiblingOrder(folders, parentKey),
        };

        await store.registerFolder(record);
        return json({ folder: record }, { status: 201 });
      }
    }

    if (url.pathname === '/api/folders/update' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        key?: unknown;
        name?: unknown;
        parentKey?: unknown;
      } | null;

      const key = typeof body?.key === 'string' ? body.key.trim() : '';
      if (!key) {
        return json({ error: 'folder_key_required' }, { status: 400 });
      }

      const store = googleStore(env);
      const folders = await store.listFolders();
      const existing = folders.find((folder) => folder.key === key);

      if (!existing) {
        return json({ error: 'folder_not_found' }, { status: 404 });
      }

      const { name, parentKey, hasParentKey } = normalizeFolderUpdateInput(body, existing);
      if (!name) {
        return json({ error: 'folder_name_required' }, { status: 400 });
      }

      const parentError = folderParentChangeError(key, parentKey, folders);
      if (parentError) {
        return json({ error: parentError }, { status: 400 });
      }

      const { updated, parentChanged, updates } = buildFolderReparentProjection(
        existing, name, parentKey, hasParentKey, folders, compareFolderDisplayOrder,
      );

      if (parentChanged) {
        await store.updateFolders(updates);
      } else {
        await store.updateFolder(updated);
      }

      return json({ folder: updated });
    }

    if (url.pathname === '/api/folders/reorder' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        parentKey?: unknown;
        orderedKeys?: unknown;
      } | null;

      const store = googleStore(env);
      const folders = await store.listFolders();
      const updated = buildFolderReorderProjection(body, folders);
      if (!updated) {
        return json({ error: 'invalid_folder_order' }, { status: 400 });
      }

      await store.updateFolders(updated);
      return json({ folders: updated });
    }

    if (url.pathname === '/api/folders/group' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        sourceKey?: unknown;
        targetKey?: unknown;
        orderedKeys?: unknown;
      } | null;

      const { sourceKey, targetKey } = normalizeFolderGroupKeys(body);

      if (!sourceKey || !targetKey || sourceKey === targetKey) {
        return json({ error: 'invalid_folder_group' }, { status: 400 });
      }

      const store = googleStore(env);
      const folders = await store.listFolders();
      const source = folders.find((folder) => folder.key === sourceKey);
      const target = folders.find((folder) => folder.key === targetKey);

      if (!source || !target) {
        return json({ error: 'folder_not_found' }, { status: 404 });
      }

      if (source.parentKey !== target.parentKey) {
        return json({ error: 'folders_must_share_parent' }, { status: 409 });
      }

      const wrapperDraft: FolderRecord = {
        key: crypto.randomUUID(),
        name: 'Nueva carpeta',
        parentKey: source.parentKey,
        createdAt: new Date().toISOString(),
      };
      const grouping = buildFolderGroupProjection(
        folders, source, target, body?.orderedKeys, wrapperDraft, compareFolderDisplayOrder,
      );

      await store.updateFolders(grouping.updates);
      return json({
        folder: grouping.folder,
        children: grouping.children,
      }, { status: 201 });
    }

    if (url.pathname === '/api/folders/delete' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { key?: unknown } | null;
      const key = typeof body?.key === 'string' ? body.key.trim() : '';

      if (!key) {
        return json({ error: 'folder_key_required' }, { status: 400 });
      }

      const store = googleStore(env);
      const folders = await store.listFolders();
      const rootFolder = folders.find((folder) => folder.key === key);

      if (!rootFolder) {
        return json({ error: 'folder_not_found' }, { status: 404 });
      }

      // A connected storage account can remain available for capacity/uploads even
      // when its old imported Google Drive root is removed from the HAVANA NICE CLOUD
      // gallery. Deleting this folder is therefore a logical gallery operation only.
      const deleteKeys = new Set<string>([key]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const folder of folders) {
          if (folder.parentKey && deleteKeys.has(folder.parentKey) && !deleteKeys.has(folder.key)) {
            deleteKeys.add(folder.key);
            changed = true;
          }
        }
      }

      const media = await store.listMedia('folder-delete');
      const affectedMediaKeys = media
        .filter((item) => item.folderKey !== null && deleteKeys.has(item.folderKey))
        .map((item) => item.key);

      // A Durable Object trash batch is capped at 500 records. Deleting all
      // folders after just the first batch would orphan any remaining media.
      // Process large folders over repeatable requests, and never remove their
      // structure until every visible media record has reached the recycle bin.
      const pendingBatch = affectedMediaKeys.length > 500
        ? affectedMediaKeys.slice(0, 250)
        : affectedMediaKeys;
      const trashed = pendingBatch.length
        ? await store.trashMediaFast(
            pendingBatch,
            new Date().toISOString(),
            true,
          )
        : [];
      const trashedKeys = trashed.map((item) => item.key);

      if (trashedKeys.length !== pendingBatch.length) {
        // Fail closed: leave the folder tree intact for a safe retry/reconcile.
        return json({
          ok: false,
          error: 'folder_trash_incomplete',
          trashedMediaKeys: trashedKeys,
          remaining: Math.max(0, affectedMediaKeys.length - trashedKeys.length),
        }, { status: 409 });
      }

      if (affectedMediaKeys.length > pendingBatch.length) {
        // Older frontends correctly treat ok:false as an error rather than
        // incorrectly announcing that the folder has been deleted.
        return json({
          ok: false,
          partial: true,
          trashedMediaKeys: trashedKeys,
          remaining: affectedMediaKeys.length - trashedKeys.length,
        }, { status: 202 });
      }

      // Persist logical Drive-folder exclusions BEFORE removing their
      // gallery records. This protects manual and future background sync.
      await store.markDriveFoldersHidden(
        folders.filter((folder) => deleteKeys.has(folder.key)),
      );
      await store.deleteFolders([...deleteKeys]);

      return json({
        ok: true,
        deletedFolderKeys: [...deleteKeys],
        trashedMediaKeys: trashedKeys,
        remaining: 0,
      });
    }

    if (url.pathname === '/api/media/delete' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { keys?: unknown; duplicateKeepKey?:unknown } | null;
      const keys = Array.isArray(body?.keys)
        ? [...new Set(body.keys.filter(
            (key): key is string => typeof key === 'string' && key.trim().length > 0,
          ))]
        : [];

      if (!keys.length || keys.length > 500) {
        return json({ error: 'invalid_media_selection' }, { status: 400 });
      }

      // Moving to HAVANA NICE CLOUD's recycle bin is intentionally local-only.
      // The original stays untouched in its Google Drive account until permanent delete.
      const keep=body?.duplicateKeepKey;
      if(keep!==undefined&&(typeof keep!=='string'||!keep.trim()||keep.length>256||keys.includes(keep)||keys.length>25)){
        return json({error:'invalid_duplicate_selection'},{status:400});
      }
      const trashed = typeof keep==='string'
        ? await googleStore(env).trashExactDuplicateCopies(keys,keep,new Date().toISOString())
        : await googleStore(env).trashMediaFast(keys, new Date().toISOString());

      return json({
        trashedKeys: trashed.map((item) => item.key),
        failed: keys
          .filter((key) => !trashed.some((item) => item.key === key))
          .map((key) => ({ key, error: 'media_not_found' })),
      });
    }

    if (url.pathname === '/api/trash' && request.method === 'GET') {
      return json({
        items: await googleStore(env).listTrashedMedia(),
      }, {
        headers: {
          'cache-control': 'private, no-cache',
        },
      });
    }

    if (url.pathname === '/api/trash/restore' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { keys?: unknown } | null;
      const keys = Array.isArray(body?.keys)
        ? [...new Set(body.keys.filter(
            (key): key is string => typeof key === 'string' && key.trim().length > 0,
          ))]
        : [];

      if (!keys.length || keys.length > 30) {
        return json({ error: 'invalid_media_selection' }, { status: 400 });
      }

      const store = googleStore(env);
      const restored: MediaRecord[] = [];
      const failed: Array<{ key: string; error: string }> = [];
      // At most 30 selected media. Read only their referenced folders;
      // share repeated lookups within this request, never across requests.
      // Drime still validates its folder in its own deletion-safe transaction.
      const folderChecks = new Map<string, boolean>();
      const restoreFolderKey = async (media: MediaRecord): Promise<string | null> => {
        const key = media.folderKey;
        if (!key) return null;
        if (!folderChecks.has(key)) folderChecks.set(key, Boolean(await store.getFolder(key)));
        return folderChecks.get(key) ? key : null;
      };

      for (const key of keys) {
        const media = await store.getMedia(key);
        if (!media) {
          failed.push({ key, error: 'media_not_found' });
          continue;
        }

        // Drime restoration and permanent deletion share a transactional intent.
        if (media.storageProvider === 'drime' || media.accountId.startsWith('drime:')) {
          const updated=await store.restoreDrimeMedia(key);
          if(!updated)failed.push({key,error:'drime_restore_identity_unverified'});
          else restored.push(updated);
          continue;
        }

        if (!media.trashedAt) {
          const targetFolderKey = await restoreFolderKey(media);
          if (targetFolderKey !== media.folderKey) {
            const repaired: MediaRecord = {
              ...media,
              folderKey: targetFolderKey,
            };
            await store.updateMedia(repaired);
            restored.push(repaired);
          } else {
            restored.push(media);
          }
          continue;
        }

        if (media.driveTrashed === false) {
          const updated: MediaRecord = {
            ...media,
            folderKey: await restoreFolderKey(media),
            trashedAt: null,
            driveTrashed: false,
          };
          await store.updateMedia(updated);
          restored.push(updated);
          continue;
        }

        // Compatibility for items moved to Google Drive trash by the first recycle-bin version.
        const account = await store.getStoredGoogleAccount(media.accountId);
        if (!account) {
          failed.push({ key, error: 'storage_account_not_found' });
          continue;
        }

        try {
          const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
          const driveResponse = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(media.remoteId)}?supportsAllDrives=true`,
            {
              method: 'PATCH',
              headers: {
                authorization: `Bearer ${accessToken}`,
                'content-type': 'application/json',
              },
              body: JSON.stringify({ trashed: false }),
            },
          );

          if (!driveResponse.ok) {
            failed.push({ key, error: 'google_restore_http_' + driveResponse.status });
            continue;
          }

          const updated: MediaRecord = {
            ...media,
            folderKey: await restoreFolderKey(media),
            trashedAt: null,
            driveTrashed: false,
          };
          await store.updateMedia(updated);
          restored.push(updated);
        } catch (error) {
          console.error('Trash restore failed', media.key, error);
          failed.push({ key, error: 'google_restore_failed' });
        }
      }

      return json({ restored, failed });
    }

    if (url.pathname === '/api/trash/delete' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { keys?: unknown } | null;
      const keys = Array.isArray(body?.keys)
        ? [...new Set(body.keys.filter(
            (key): key is string => typeof key === 'string' && key.trim().length > 0,
          ))]
        : [];

      if (!keys.length || keys.length > 30) {
        return json({ error: 'invalid_media_selection' }, { status: 400 });
      }

      const store = googleStore(env);
      const deletedKeys: string[] = [];
      const failed: Array<{ key: string; error: string }> = [];
      const affectedAccountIds = new Set<string>();

      for (const key of keys) {
        const media = await store.getMedia(key);

        if (!media) {
          // Without the catalog entry we cannot verify the remote Drive file
          // or even determine which connected account owns it. Never report
          // permanent deletion as successful without that confirmation.
          failed.push({ key, error: 'media_not_found_delete_unverified' });
          continue;
        }

        if (!media.trashedAt) {
          failed.push({ key, error: 'media_not_in_trash' });
          continue;
        }

        // Drime never enters Google deletion or quota refresh.
        if (media.storageProvider === 'drime' || media.accountId.startsWith('drime:')) {
          const result=await store.deleteDrimeMedia(key);
          if(result.deleted)deletedKeys.push(key);
          else failed.push({key,error:result.error||'drime_delete_unconfirmed'});
          continue;
        }

        const account = await store.getStoredGoogleAccount(media.accountId);
        if (!account) {
          failed.push({ key, error: 'storage_account_not_found' });
          continue;
        }

        try {
          const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
          const driveResponse = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(media.remoteId)}?supportsAllDrives=true`,
            {
              method: 'DELETE',
              headers: {
                authorization: `Bearer ${accessToken}`,
              },
            },
          );

          if (!driveResponse.ok && driveResponse.status !== 404) {
            failed.push({ key, error: 'google_delete_http_' + driveResponse.status });
            continue;
          }

          await store.deleteMedia(key);
          deletedKeys.push(key);
          affectedAccountIds.add(media.accountId);

          const thumbnailCacheKey = new Request(
            `${url.origin}/__hn_thumb_cache/${encodeURIComponent(key)}`,
            { method: 'GET' },
          );
          ctx.waitUntil(caches.default.delete(thumbnailCacheKey));
        } catch (error) {
          console.error('Permanent trash delete failed', media.key, error);
          failed.push({ key, error: 'google_delete_failed' });
        }
      }

      for (const accountId of affectedAccountIds) {
        try {
          const account = await store.getStoredGoogleAccount(accountId);
          if (!account) continue;

          const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
          const about = await getDriveAccount(accessToken);
          const quotaLimit = about.storageQuota?.limit ? Number(about.storageQuota.limit) : null;
          const quotaUsage = about.storageQuota?.usage ? Number(about.storageQuota.usage) : null;

          const nextQuota = {
            quotaLimit: Number.isFinite(quotaLimit) ? quotaLimit : null,
            quotaUsage: Number.isFinite(quotaUsage) ? quotaUsage : null,
          };
          // Reuse the existing atomic quota observation owner. Equal values
          // need no revision; a late observation cannot revert a newer one.
          if (googleQuotaChanged(account, nextQuota)) {
            await store.applyGoogleQuotaObservations([{ account, next: nextQuota }]);
          }
        } catch (error) {
          console.error('Quota refresh after trash delete failed', accountId, error);
        }
      }

      return json({ deletedKeys, failed });
    }

    if (url.pathname === '/api/media/duplicates' && request.method === 'GET') {
      const store = googleStore(env);
      let items = (await store.listDuplicateUploadCandidates('duplicates-analysis')).filter((item) => !item.trashedAt);

      // Older records predate checksum capture. Enrich a small batch per request so
      // analysis stays responsive and never blocks normal gallery work.
      const missing = items
        .filter((item) => duplicateProvider(item)==='google' && !item.sha256Checksum && !item.md5Checksum)
        .slice(0, 36);

      const byAccount = new Map<string, MediaRecord[]>();
      missing.forEach((item) => {
        const list = byAccount.get(item.accountId) ?? [];
        list.push(item);
        byAccount.set(item.accountId, list);
      });

      let enriched = 0;

      for (const [accountId, accountItems] of byAccount.entries()) {
        const account = await store.getStoredGoogleAccount(accountId);
        if (!account) continue;

        try {
          const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);

          for (let offset = 0; offset < accountItems.length; offset += 6) {
            const batch = accountItems.slice(offset, offset + 6);
            const results = await Promise.all(
              batch.map(async (item) => {
                try {
                  const metadata = await getDriveFileMetadata(accessToken, item.remoteId);
                  const updated: MediaRecord = {
                    ...item,
                    name: metadata.name?.trim() || item.name,
                    size: Number(metadata.size ?? item.size) || item.size,
                    mimeType: metadata.mimeType || item.mimeType,
                    driveModifiedAt: metadata.modifiedTime ?? item.driveModifiedAt ?? null,
                    md5Checksum: metadata.md5Checksum ?? null,
                    sha256Checksum: metadata.sha256Checksum ?? null,
                  };
                  // Skip only an exact no-op projection of the record already
                  // read above. Changed metadata keeps the existing write path.
                  if (JSON.stringify(updated) !== JSON.stringify(item)) {
                    await store.updateMedia(updated);
                  }
                  return Boolean(updated.sha256Checksum || updated.md5Checksum);
                } catch (error) {
                  console.error('Duplicate checksum enrichment failed', item.key, error);
                  return false;
                }
              }),
            );

            enriched += results.filter(Boolean).length;
          }
        } catch (error) {
          console.error('Duplicate account scan failed', accountId, error);
        }
      }

      if (enriched > 0) {
        items = (await store.listDuplicateUploadCandidates('duplicates-analysis-recheck')).filter((item) => !item.trashedAt);
      }

      // The catalog/Drive enrichment above stays in this authorized route.
      // Only its deterministic, read-only duplicate projection is delegated.
      return json({
        engine: 'multi-provider-checksum',
        ...buildExactDuplicateCatalogProjection(items, enriched),
      });
    }

    if (url.pathname === '/api/media/duplicates' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { files?: unknown } | null;
      const files = normalizeDuplicateUploadCheck(body);

      if (!files) {
        return json({ error: 'invalid_duplicate_check' }, { status: 400 });
      }

      const existing = (await googleStore(env).listDuplicateUploadCandidates())
        .filter((item) => !item.trashedAt);

      return json(buildDuplicateUploadCheckProjection(files, existing));
    }

    if (url.pathname === '/api/media/group' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        keys?: unknown;
        targetKey?: unknown;
      } | null;

      const parsed = normalizeMediaGroupRequest(body);
      if (!parsed) {
        return json({ error: 'invalid_media_group' }, { status: 400 });
      }
      const { keys, targetKey } = parsed;

      const store = googleStore(env);
      const sourceItems = (await Promise.all(keys.map((key) => store.getMedia(key))))
        .filter((item): item is MediaRecord => Boolean(item && !item.trashedAt));
      const target = await store.getMedia(targetKey);

      const catalogValidation = validateMediaGroupCatalog(keys, sourceItems, target);
      if ('error' in catalogValidation) {
        return json({ error: catalogValidation.error }, { status: catalogValidation.status });
      }
      const { parentKey } = catalogValidation;

      const folders = await store.listFolders();


      const folder: FolderRecord = {
        key: crypto.randomUUID(),
        name: 'Nueva carpeta',
        parentKey,
        createdAt: new Date().toISOString(),
        sortOrder: nextFolderSiblingOrder(folders, parentKey),
      };

      await store.registerFolder(folder);

      const moveKeys = [...keys, targetKey];
      const items = await store.moveMedia(moveKeys, folder.key);

      if (items.length !== moveKeys.length) {
        await store.deleteFolders([folder.key]);
        return json({ error: 'media_group_move_failed' }, { status: 500 });
      }

      return json({ folder, items }, { status: 201 });
    }

    if (url.pathname === '/api/media/move' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        keys?: unknown;
        folderKey?: unknown;
      } | null;

      const parsed = normalizeMediaMoveRequest(body);
      if (!parsed) {
        return json({ error: 'invalid_media_selection' }, { status: 400 });
      }
      const { keys, folderKey } = parsed;

      const store = googleStore(env);

      // SQL07C: canonical destination lookup, never enumerate unrelated folders.
      if (folderKey && !await store.getFolder(folderKey)) {
        return json({ error: 'folder_not_found' }, { status: 400 });
      }

      const items = await store.moveMedia(keys, folderKey);

      if (!items.length) {
        return json({ error: 'media_not_found' }, { status: 404 });
      }

      return json({ items });
    }

    // AUDIO folder metadata is its own Durable Object namespace.
    // Neither endpoint creates or changes a Drive directory or photo album.
    if (url.pathname === '/api/audio/folders' && request.method === 'GET') {
      return json({ folders: await googleStore(env).listAudioFolders() }, {
        headers: { 'cache-control': 'private, no-store' },
      });
    }
    if (url.pathname === '/api/audio/folders' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { name?: unknown; parentKey?: unknown } | null;
      const name = normalizeAudioFolderName(body?.name);
      const parentKey = body?.parentKey == null ? null : body.parentKey;
      if (!name || (parentKey !== null && (typeof parentKey !== 'string' || !/^[a-f0-9-]{36}$/i.test(parentKey)))) {
        return json({ error: 'invalid_audio_folder_name' }, { status: 400 });
      }
      const result = await googleStore(env).createAudioFolder(name, parentKey);
      if (!result) return json({ error: 'audio_parent_folder_not_found' }, { status: 404 });
      return json(result, {
        status: result.created ? 201 : 200,
        headers: { 'cache-control': 'private, no-store' },
      });
    }

    // Authenticated AUDIO folder settings. Gallery media are read only as cover IDs.
    if (url.pathname === '/api/audio/folders/update' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as Record<string, unknown> | null;
      const key = body?.key;
      const isKey = (value: unknown): value is string =>
        typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
      // Existing gallery imports can use legacy media keys, not only UUIDs.
      // The Durable Object checks that the reference is an actual live image.
      const isPhotoReference = (value: unknown): value is string =>
        typeof value === 'string' && value.length > 0 && value.length <= 256 &&
        !/[\/\\\u0000-\u001f\u007f]/u.test(value);
      if (!isKey(key) || !body || !['name', 'parentKey', 'coverMediaKey'].some(field =>
        Object.prototype.hasOwnProperty.call(body, field))) {
        return json({ error: 'invalid_audio_folder_update' }, { status: 400 });
      }
      const changes: { name?: string; parentKey?: string | null; coverMediaKey?: string | null } = {};
      if (Object.prototype.hasOwnProperty.call(body, 'name')) {
        const name = normalizeAudioFolderName(body.name);
        if (!name) return json({ error: 'invalid_audio_folder_name' }, { status: 400 });
        changes.name = name;
      }
      if (Object.prototype.hasOwnProperty.call(body, 'parentKey')) {
        if (body.parentKey !== null && !isKey(body.parentKey)) {
          return json({ error: 'invalid_audio_folder_parent' }, { status: 400 });
        }
        changes.parentKey = body.parentKey as string | null;
      }
      if (Object.prototype.hasOwnProperty.call(body, 'coverMediaKey')) {
        if (body.coverMediaKey !== null && !isPhotoReference(body.coverMediaKey)) {
          return json({ error: 'invalid_audio_folder_cover' }, { status: 400 });
        }
        changes.coverMediaKey = body.coverMediaKey as string | null;
      }
      const result = await googleStore(env).updateAudioFolder(key, changes);
      if ('error' in result) {
        const status = result.error === 'not_found' || result.error === 'parent_missing' ? 404
          : result.error === 'invalid_cover' ? 400 : 409;
        return json({ error: result.error }, { status, headers: { 'cache-control': 'private, no-store' } });
      }
      return json(result, { headers: { 'cache-control': 'private, no-store' } });
    }

    // Folder removal never deletes physical audio files; it rehomes nested files.
    if (url.pathname === '/api/audio/folders/delete' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { key?: unknown } | null;
      if (typeof body?.key !== 'string' || !/^[a-f0-9-]{36}$/i.test(body.key)) {
        return json({ error: 'invalid_audio_folder_key' }, { status: 400 });
      }
      const result = await googleStore(env).deleteAudioFolder(body.key);
      if (!result) return json({ error: 'audio_folder_not_found' }, { status: 404 });
      return json(result, {
        status: result.done ? 200 : 202,
        headers: { 'cache-control': 'private, no-store' },
      });
    }

    // Private AUDIO-only move; do not forward to gallery /api/media/move.
    if (url.pathname === '/api/audio/move' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { key?: unknown; folderKey?: unknown } | null;
      const key = body?.key;
      const folderKey = body?.folderKey;
      if (
        typeof key !== 'string' || !/^[a-f0-9-]{36}$/i.test(key) ||
        (folderKey !== null && (typeof folderKey !== 'string' || !/^[a-f0-9-]{36}$/i.test(folderKey)))
      ) {
        return json({ error: 'invalid_audio_move' }, { status: 400 });
      }
      const item = await googleStore(env).moveAudio(key, folderKey);
      if (!item) return json({ error: 'audio_or_folder_not_found' }, { status: 404 });
      return json({ item }, { headers: { 'cache-control': 'private, no-store' } });
    }

    // AUDIO's reversible recycle bin matches Photos' first BORRAR action.
    // No destructive Drive call, no gallery/trash cross-contamination.
    if (url.pathname === '/api/audio/delete' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { keys?: unknown } | null;
      const keys = Array.isArray(body?.keys) ? [...new Set(body.keys)] : [];
      if (!keys.length || keys.length > 30 ||
          keys.some(key => typeof key !== 'string' || !/^[a-f0-9-]{36}$/i.test(key))) {
        return json({ error: 'invalid_audio_selection' }, { status: 400 });
      }
      const result = await googleStore(env).trashAudio(keys as string[]);
      return json({ trashedKeys: result.trashedKeys,
        failed: result.failedKeys.map(key => ({ key, error: 'audio_not_found' })) },
        { headers: { 'cache-control': 'private, no-store' } });
    }

    if (url.pathname === '/api/audio/trash' && request.method === 'GET') {
      return json({ items: await googleStore(env).listTrashedAudio() }, {
        headers: { 'cache-control': 'private, no-store' },
      });
    }

    if (url.pathname === '/api/audio/trash/restore' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { keys?: unknown } | null;
      const keys = Array.isArray(body?.keys) ? [...new Set(body.keys)] : [];
      if (!keys.length || keys.length > 30 ||
          keys.some(key => typeof key !== 'string' || !/^[a-f0-9-]{36}$/i.test(key))) {
        return json({ error: 'invalid_audio_selection' }, { status: 400 });
      }
      const result = await googleStore(env).restoreAudio(keys as string[]);
      return json({ restoredKeys: result.restoredKeys, items: result.restoredItems,
        failed: result.failedKeys.map(key => ({ key, error: 'audio_not_in_trash' })) },
        { headers: { 'cache-control': 'private, no-store' } });
    }

    // Dedicated authenticated AUDIO list; never reads or repairs the gallery.
    if (url.pathname === '/api/audio' && request.method === 'GET') {
      return json({ items: await googleStore(env).listAudio() }, {
        headers: { 'cache-control': 'private, no-store' },
      });
    }

    // Range-capable, authenticated AUDIO stream. Never falls back to /api/media,
    // caches.default, OPFS or public Google Drive URLs.
    const audioContentMatch = url.pathname.match(/^\/api\/audio\/([^/]+)\/content$/);
    if (audioContentMatch && request.method === 'GET') {
      let audioKey: string;
      try {
        audioKey = decodeURIComponent(audioContentMatch[1]);
      } catch {
        return json({ error: 'invalid_audio_key' }, { status: 400 });
      }

      const store = googleStore(env);
      let audio: AudioRecord | null;
      let account: StoredGoogleAccount | null;
      try {
        audio = await store.getAudio(audioKey);
        if (!audio || audio.trashedAt) return json({ error: 'audio_not_found' }, { status: 404 });
        account = await store.getStoredGoogleAccount(audio.accountId);
        if (!account) return json({ error: 'storage_account_not_found' }, { status: 404 });
      } catch (error) {
        console.error('Audio source catalog read failed', error);
        const quota = isMediaCatalogQuotaFailure(error);
        const retrySeconds = mediaCatalogRetryAfterSeconds(new Date(), Date.now());
        return json(
          { error: 'audio_catalog_unavailable', reason: quota ? 'daily_quota' : 'storage_unavailable' },
          { status: 503, headers: { 'retry-after': String(quota ? retrySeconds : 60), 'cache-control': 'no-store' } },
        );
      }

      const requestedRange = request.headers.get('range');
      // Mobile HTML5 players send single byte ranges such as bytes=0-.
      // Reject malformed and multipart ranges instead of forwarding them.
      if (requestedRange && (requestedRange.length > 128 || !/^bytes=(?:\d+-\d*|-\d+)$/.test(requestedRange))) {
        return json({ error: 'invalid_audio_range' }, { status: 416 });
      }

      try {
        const token = await refreshGoogleAccessToken(account.refreshToken, env);
        const driveHeaders = new Headers({ authorization: `Bearer ${token}` });
        if (requestedRange) driveHeaders.set('range', requestedRange);
        const driveResponse = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(audio.remoteId)}?alt=media`,
          { headers: driveHeaders },
        );

        if (driveResponse.status === 416) {
          const headers = new Headers({ 'cache-control': 'private, no-store', 'accept-ranges': 'bytes' });
          const contentRange = driveResponse.headers.get('content-range');
          if (contentRange) headers.set('content-range', contentRange);
          return new Response(null, { status: 416, headers });
        }
        if ((driveResponse.status !== 200 && driveResponse.status !== 206) || !driveResponse.body) {
          return json({ error: 'audio_fetch_failed' }, { status: 502 });
        }

        const headers = new Headers({
          'content-type': audioMimeType(audio.name),
          'cache-control': 'private, no-store, no-transform',
          'accept-ranges': preferredMediaAcceptRanges(driveResponse.headers.get('accept-ranges')),
          'x-content-type-options': 'nosniff',
          'vary': 'Cookie',
        });
        if (url.searchParams.get('download') === '1') {
          headers.set('content-disposition', mediaAttachmentDisposition(audio.name));
        }
        for (const [name, value] of projectedDriveMediaResponseHeaders(driveResponse.headers)) {
          headers.set(name, value);
        }

        return new Response(driveResponse.body, { status: driveResponse.status, headers });
      } catch (error) {
        console.error('Audio streaming proxy failed', audio.key, error);
        return json({ error: 'audio_fetch_failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/api/media') {
      return json({
        items: await googleStore(env).listMedia('media-list'),
      });
    }

    const mediaContentMatch = url.pathname.match(/^\/api\/media\/([^/]+)\/content$/);
    if (mediaContentMatch && request.method === 'GET') {
      const mediaKey = decodeURIComponent(mediaContentMatch[1]);
      if(mediaKey.startsWith('drime:')&&url.searchParams.get('trash')==='1'){
        try{
          const media=await googleStore(env).getDrimeTrashReadableMedia(mediaKey);
          if(!media)return json({error:'drime_trash_read_unavailable'},{status:404,headers:{'cache-control':'private, no-store'}});
          return await admitDrimeDelivery(env,'media',()=>deliverDrimeMedia(env.DRIME_STORAGE,media,request.headers.get('range'),url.searchParams.get('download')==='1'));
        }catch{return json({error:'drime_trash_read_pending'},{status:503,headers:{'cache-control':'private, no-store'}});}
      }
      // Explicit direct provider locator. Authenticated shared-owner workspace
      // reads do not need the HAVANA SQL catalog. Never use it for Google.
      if(mediaKey.startsWith('drime:')&&['drimeId','drimeHash','drimeSize'].some(k=>url.searchParams.has(k))) {
        const identity=drimeDirectIdentity(url.searchParams);
        const cached=identity?await Promise.resolve().then(()=>googleStore(env).getCachedDrimeReadableMedia(mediaKey)).catch(()=>null):null;
        const original=drimeCatalogOriginal(cached,identity);
        return await admitDrimeDelivery(env,'media',()=>original
          ? deliverDrimeMedia(env.DRIME_STORAGE,original,request.headers.get('range'),url.searchParams.get('download')==='1')
          : deliverDrimeDirectOriginal(env.DRIME_STORAGE,url.searchParams,request.headers.get('range'),url.searchParams.get('download')==='1'));
      }
      const store = googleStore(env);

      // Catalog errors return 503 without altering offline copies.
      let media: MediaRecord | null;
      let account: {refreshToken:string} | null;
      try {
        if(mediaKey.startsWith('drime:')){
          const resolved=await store.getDrimeReadableMedia(mediaKey);
          if(resolved.unavailable)return drimeCatalogUnavailableResponse(resolved);
          if(resolved.missing)return json({error:'media_not_found'},{status:404,headers:{'cache-control':'private, no-store'}});
          // Legacy fallback only for existing ineligible records (including trash).
          media=resolved.record??await store.getMedia(mediaKey,'content');
        }else media = await store.getMedia(mediaKey,'content');
        if (!media) return json({ error: 'media_not_found' }, { status: 404 });
        if (media.storageProvider === 'drime' || isDrimeCatalogAccount(media.accountId)) {
          return await admitDrimeDelivery(env,'media',()=>deliverDrimeMedia(env.DRIME_STORAGE, media!, request.headers.get('range'), url.searchParams.get('download') === '1'));
        }
        account = await store.getGoogleDeliveryAccount(media.accountId);
        if (!account) return json({ error: 'storage_account_not_found' }, { status: 404 });
      } catch (error) {
        console.error('Media source Durable Object lookup failed', error);
        const quota = isMediaCatalogQuotaFailure(error);
        const reason = quota ? 'daily_quota' : 'storage_unavailable';
        const retrySeconds = mediaCatalogRetryAfterSeconds(new Date(), Date.now());
        return json(
          { error: 'media_catalog_unavailable', reason },
          { status: 503, headers: { 'retry-after': String(quota ? retrySeconds : 60), 'cache-control': 'no-store' } },
        );
      }

      try {
        const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
        const driveHeaders = new Headers({
          authorization: `Bearer ${accessToken}`,
        });
        const requestedRange = request.headers.get('range');
        if (requestedRange) {
          driveHeaders.set('range', requestedRange);
        }

        const driveResponse = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(media.remoteId)}?alt=media`,
          { headers: driveHeaders },
        );

        if (!driveResponse.ok || !driveResponse.body) {
          return json({ error: 'media_fetch_failed' }, { status: 502 });
        }

        const headers = new Headers();
        headers.set('content-type', preferredMediaContentType(media.mimeType, driveResponse.headers.get('content-type')));
        headers.set('cache-control', 'private, max-age=3600, no-transform');
        headers.set('accept-ranges', preferredMediaAcceptRanges(driveResponse.headers.get('accept-ranges')));

        if (url.searchParams.get('download') === '1') {
          headers.set('content-disposition', mediaAttachmentDisposition(media.name));
        }

        for (const [name, value] of projectedDriveMediaResponseHeaders(driveResponse.headers)) {
          headers.set(name, value);
        }

        return new Response(driveResponse.body, {
          status: driveResponse.status,
          headers,
        });
      } catch (error) {
        console.error('Media proxy failed', media.key, error);
        return json({ error: 'media_fetch_failed' }, { status: 502 });
      }
    }


    // HD retains its separate receipt and edge identity. Authenticated direct
    // sources must supply the exact HD descriptor; no catalog read on that path.
    const drimeDisplayMatch=url.pathname.match(/^\/api\/media\/([^/]+)\/display$/);
    if(drimeDisplayMatch&&request.method==='GET'){
      const mediaKey=decodeURIComponent(drimeDisplayMatch[1]);
      if(!mediaKey.startsWith('drime:'))return new Response(null,{status:404,headers:{'cache-control':'private, no-store'}});
      const direct=await directDrimeDerivative(request,url,mediaKey,env,ctx,true);
      if(direct)return direct;
      const result=await googleStore(env).getDrimeReadableMedia(mediaKey).catch(()=>({record:null,unavailable:true}));
      if(result.unavailable)return drimeCatalogUnavailableResponse(result);
      const media=result.record;
      if(!media||media.storageProvider!=='drime'||media.accountId!=='drime:primary'||media.trashedAt||media.driveTrashed||!media.drimeDisplayPreview)return new Response(null,{status:404,headers:{'cache-control':'private, no-store'}});
      return deliverDrimeEdgeThumbnail(caches.default,url.origin,media,()=>env.GOOGLE_ACCOUNTS.getByName('drime-read-admission').readDrimeDisplay(media),task=>ctx.waitUntil(task),true,request);
    }

    // Intermediate display-resolution JPEG/PNG preview. The URL is protected by
    // the same session authentication as originals; never store private bytes
    // in the shared Cloudflare cache. Browsers may privately cache the response.
    const mediaPreviewMatch = url.pathname.match(/^\/api\/media\/([^/]+)\/preview$/);
    if (mediaPreviewMatch && request.method === 'GET') {
      const mediaKey = decodeURIComponent(mediaPreviewMatch[1]);
      if(mediaKey.startsWith('drime:')){
        const direct=await directDrimeDerivative(request,url,mediaKey,env,ctx);
        if(direct)return direct;
        const result=await googleStore(env).getDrimeReadableMedia(mediaKey).catch(()=>({record:null,unavailable:true}));
        if(result.unavailable){
          if('quota' in result&&result.quota===true){
            const cached=await readDrimeCachedSnapshot(caches.default,url.origin,mediaKey,request);
            if(cached)return cached;
          }
          return drimeCatalogUnavailableResponse(result);
        }
        const media=result.record;
        if(!media)return json({error:'media_not_found'},{status:404});
        if(!media.mimeType.startsWith('image/'))return new Response(null,{status:415});
        return await deliverDrimeEdgeThumbnail(caches.default,url.origin,media,()=>env.GOOGLE_ACCOUNTS.getByName('drime-read-admission').readDrimeThumbnail(media),task=>ctx.waitUntil(task),false,request);
      }
      const store = googleStore(env);
      const media = await store.getMedia(mediaKey,'preview');
      if (!media) return json({ error: 'media_not_found' }, { status: 404 });
      if (!media.mimeType.startsWith('image/')) {
        return json({ error: 'preview_only_for_images' }, { status: 415 });
      }
      if (media.storageProvider === 'drime' || isDrimeCatalogAccount(media.accountId)) {
        return await deliverDrimeEdgeThumbnail(caches.default,url.origin,media,()=>env.GOOGLE_ACCOUNTS.getByName('drime-read-admission').readDrimeThumbnail(media),task=>ctx.waitUntil(task));
      }
      const account = await store.getGoogleDeliveryAccount(media.accountId);
      if (!account) return json({ error: 'storage_account_not_found' }, { status: 404 });

      try {
        const token = await refreshGoogleAccessToken(account.refreshToken, env);
        const authorization = { authorization: `Bearer ${token}` };
        const metadataResult = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(media.remoteId)}?fields=thumbnailLink`,
          { headers: authorization },
        );
        if (!metadataResult.ok) {
          return json({ error: 'preview_metadata_failed' }, { status: 502 });
        }
        const metadata = await metadataResult.json() as { thumbnailLink?: string };
        if (!metadata.thumbnailLink) {
          return json({ error: 'preview_unavailable' }, { status: 404 });
        }

        // Google documents =s220 thumbnails. Larger sizes are a best-effort
        // convention, not a documented API guarantee. Never expose this URL
        // to the browser: it is short-lived and requires Google credentials.
        const requested = preferredDrivePreviewUrl(metadata.thumbnailLink);
        const enlarged = requested !== metadata.thumbnailLink;
        let imageResponse = await fetch(requested, { headers: authorization });
        let resolution = drivePreviewQuality(enlarged, false);

        if ((!imageResponse.ok || !imageResponse.body) && enlarged) {
          imageResponse = await fetch(metadata.thumbnailLink, { headers: authorization });
          resolution = drivePreviewQuality(enlarged, true);
        }
        if (!imageResponse.ok || !imageResponse.body) {
          return json({ error: 'preview_fetch_failed' }, { status: 502 });
        }
        const mimeType = imageResponse.headers.get('content-type') || 'image/jpeg';
        if (!isImagePreviewContentType(mimeType)) {
          return json({ error: 'invalid_preview_content_type' }, { status: 502 });
        }
        const headers = privateMediaPreviewHeaders(
          mimeType, resolution, imageResponse.headers.get('content-length'),
        );
        return new Response(imageResponse.body, { status: 200, headers });
      } catch (error) {
        console.error('Display preview failed', media.key, error);
        return json({ error: 'preview_fetch_failed' }, { status: 502 });
      }
    }

    const mediaThumbnailMatch = url.pathname.match(/^\/api\/media\/([^/]+)\/thumbnail$/);
    if (mediaThumbnailMatch && request.method === 'GET') {
      const mediaKey = decodeURIComponent(mediaThumbnailMatch[1]);
      if(mediaKey.startsWith('drime:')&&url.searchParams.get('trash')==='1'){
        try{
          const media=await googleStore(env).getDrimeTrashReadableMedia(mediaKey);
          if(!media)return json({error:'drime_trash_read_unavailable'},{status:404,headers:{'cache-control':'private, no-store'}});
          // The same bounded provider derivative; do not download originals
          // for grid tiles or authorize a new active-gallery cache receipt.
          return await env.GOOGLE_ACCOUNTS.getByName('drime-read-admission').readDrimeThumbnail(media);
        }catch{return json({error:'drime_trash_read_pending'},{status:503,headers:{'cache-control':'private, no-store'}});}
      }
      // Reserved Drime gallery keys bypass the Google edge-cache namespace.
      if (mediaKey.startsWith('drime:')) {
        const direct=await directDrimeDerivative(request,url,mediaKey,env,ctx);
        if(direct)return direct;
        const result=await googleStore(env).getDrimeReadableMedia(mediaKey).catch(()=>({record:null,unavailable:true}));
        if(result.unavailable){
          if('quota' in result&&result.quota===true){
            const cached=await readDrimeCachedSnapshot(caches.default,url.origin,mediaKey,request);
            if(cached)return cached;
          }
          return drimeCatalogUnavailableResponse(result);
        }
        const media=result.record;
        if(!media)return json({error:'media_not_found'},{status:404});
        return await deliverDrimeEdgeThumbnail(caches.default,url.origin,media,()=>env.GOOGLE_ACCOUNTS.getByName('drime-read-admission').readDrimeThumbnail(media),task=>ctx.waitUntil(task),false,request);
      }
      const thumbnailCache = caches.default;
      // Preserve existing versioned edge keys; retry is diagnostic only.
      const requestedVersion = url.searchParams.get('v');
      const cacheVersion = requestedVersion &&
        requestedVersion.length <= 128 &&
        /^[A-Za-z0-9_:.+\-]+$/.test(requestedVersion)
        ? requestedVersion : null;
      const thumbnailCacheKey = new Request(
        `${url.origin}/__hn_thumb_cache/${encodeURIComponent(mediaKey)}${cacheVersion ? `?v=${encodeURIComponent(cacheVersion)}` : ''}`,
        { method: 'GET' },
      );
      const cachedThumbnail = await thumbnailCache.match(thumbnailCacheKey);

      if (cachedThumbnail) {
        const headers = new Headers(cachedThumbnail.headers);
        headers.set('x-hn-thumbnail-cache', 'HIT');
        return new Response(cachedThumbnail.body, {
          status: cachedThumbnail.status,
          headers,
        });
      }

      const store = googleStore(env);
      const media = await store.getMedia(mediaKey,'thumbnail');

      if (!media) {
        return json({ error: 'media_not_found' }, { status: 404 });
      }

      if (media.storageProvider === 'drime' || isDrimeCatalogAccount(media.accountId)) {
        return json({ error: 'drime_thumbnail_identity_unverified' }, { status: 502, headers: { 'cache-control': 'no-store' } });
      }
      const account = await store.getGoogleDeliveryAccount(media.accountId);
      if (!account) {
        return json({ error: 'storage_account_not_found' }, { status: 404 });
      }

      try {
        const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
        // One fallback for the three thumbnail failure branches. Never cache
        // original bytes at the edge; preserve existing response headers.
        const legacyTrashedImageFallback = async (): Promise<Response | null> => {
          if (!media.trashedAt || !media.mimeType.startsWith('image/')) return null;
          const original = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(media.remoteId)}?alt=media`,
            { headers: { authorization: `Bearer ${accessToken}` } },
          );
          if (!original.ok || !original.body) return null;
          return new Response(original.body, {
            status: 200,
            headers: {
              'content-type': media.mimeType || 'image/jpeg',
              'cache-control': 'private, max-age=3600',
              'x-hn-thumbnail-cache': 'LEGACY-ORIGINAL',
            },
          });
        };
        const metadataResponse = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(media.remoteId)}?fields=thumbnailLink,mimeType,modifiedTime`,
          {
            headers: {
              authorization: `Bearer ${accessToken}`,
            },
          },
        );

        if (!metadataResponse.ok) {
          const legacyOriginal = await legacyTrashedImageFallback();
          if (legacyOriginal) return legacyOriginal;
          return json({ error: 'thumbnail_metadata_failed' }, { status: 502 });
        }

        const metadata = await metadataResponse.json() as {
          thumbnailLink?: string;
          mimeType?: string;
          modifiedTime?: string;
        };

        if (!metadata.thumbnailLink) {
          const legacyOriginal = await legacyTrashedImageFallback();
          if (legacyOriginal) return legacyOriginal;
          return new Response(null, { status: 404 });
        }

        const thumbnailResponse = await fetch(metadata.thumbnailLink, {
          headers: {
            authorization: `Bearer ${accessToken}`,
          },
        });

        if (!thumbnailResponse.ok || !thumbnailResponse.body) {
          const legacyOriginal = await legacyTrashedImageFallback();
          if (legacyOriginal) return legacyOriginal;
          return new Response(null, { status: 404 });
        }

        const headers = new Headers();
        headers.set(
          'content-type',
          thumbnailResponse.headers.get('content-type') || 'image/jpeg',
        );
        headers.set('cache-control', 'public, max-age=86400, s-maxage=604800, immutable');
        headers.set('x-hn-thumbnail-cache', 'MISS');
        if(cacheVersion&&cacheVersion===media.driveModifiedAt&&cacheVersion===metadata.modifiedTime&&!media.trashedAt&&!media.driveTrashed)headers.set('x-hn-google-thumb',encodeURIComponent(JSON.stringify([media.key,media.accountId,media.remoteId,cacheVersion])));
        const contentLength = thumbnailResponse.headers.get('content-length');
        if (contentLength) headers.set('content-length', contentLength);

        const response = new Response(thumbnailResponse.body, {
          status: 200,
          headers,
        });

        ctx.waitUntil(
          thumbnailCache.put(
            thumbnailCacheKey,
            new Response(response.clone().body, {
              status: 200,
              headers: response.headers,
            }),
          ),
        );

        return response;
      } catch (error) {
        console.error('Thumbnail proxy failed', media.key, error);
        return new Response(null, { status: 404 });
      }
    }

    if(url.pathname==='/api/drime/upload/direct-v2')return handleDirectV2Request(request,env.DRIME_WRITE_ENABLED==='1'&&env.DRIME_NATIVE_WRITE_ENABLED==='1'&&env.DRIME_DIRECT_V2_ENABLED==='1',googleStore(env));
    if (url.pathname === '/api/drime/upload/capability' && request.method === 'GET') {
      const enabled=env.DRIME_WRITE_ENABLED==='1'&&Boolean(env.DRIME_STORAGE);
      return json({enabled,nativeEnabled:enabled&&env.DRIME_NATIVE_WRITE_ENABLED==='1',directEnabled:enabled&&env.DRIME_NATIVE_WRITE_ENABLED==='1'&&env.DRIME_DIRECT_V2_ENABLED==='1',displayEnabled:enabled&&env.DRIME_DISPLAY_PREVIEW_ENABLED==='1'},{headers:{'cache-control':'private, no-store'}});
    }
    if (url.pathname.startsWith('/api/drime/upload/') && request.method === 'POST') {
      const headers={'cache-control':'private, no-store'};
      if(env.DRIME_WRITE_ENABLED!=='1'||!env.DRIME_STORAGE)return json({error:'drime_upload_unavailable'},{status:503,headers});
      if(request.headers.get('origin')!==url.origin)return json({error:'invalid_origin'},{status:403,headers});
      const store=googleStore(env);
      const path=url.pathname;
      if(path==='/api/drime/upload/recovery-check'){
        if(request.headers.get('x-havana-native-drime')!=='1')return json({error:'invalid_native_request'},{status:400,headers});
        const body=await request.json().catch(()=>null) as Omit<DrimeUploadSpec,'sha256'>|null;
        const spec=body?{...body,sha256:'0'.repeat(64)}:null;
        if(!spec||!validDrimeSpec(spec))return json({ready:false,reason:'invalid_file'},{headers});
        const mode=url.searchParams.get('direct');
        if(mode==='primary'){
          const enabled=env.DRIME_DIRECT_V2_ENABLED==='1'&&env.DRIME_NATIVE_WRITE_ENABLED==='1';
          const result=enabled&&validDirectPilotGeometry(spec.size,DRIME_PART_BYTES)
            ?await store.checkDrimeRecovery(spec,false)
            :{ready:false,reason:enabled?'invalid_file':'disabled'};
          return json({...result,primary:true},{headers});
        }
        if(mode)return json(env.DRIME_DIRECT_V2_ENABLED==='1'&&env.DRIME_NATIVE_WRITE_ENABLED==='1'&&validDirectPilotGeometry(spec.size,DRIME_PART_BYTES)?await store.checkDrimeRecovery(spec,mode!=='recovery'):{ready:false,reason:'disabled'},{headers});
        if(!nativeDrimeAllowsNew(env.DRIME_NATIVE_WRITE_ENABLED,env.DRIME_NATIVE_PILOT_MIB,spec.size))return json({ready:false,reason:'native_limit_or_disabled'},{headers});
        return json(await store.checkDrimeRecovery(spec),{headers});
      }
      if(path==='/api/drime/upload/begin'){
        const spec=await request.json().catch(()=>null) as DrimeUploadSpec|null;
        if(!spec||!validDrimeSpec(spec))return json({error:'invalid_drime_upload'},{status:400,headers});
        const nativeRequest=request.headers.get('x-havana-native-drime')==='1';
        const nativePilotAllowsNew=nativeDrimeAllowsNew(env.DRIME_NATIVE_WRITE_ENABLED,env.DRIME_NATIVE_PILOT_MIB,spec.size);
        if(nativeRequest&&!nativePilotAllowsNew&&!await store.getDrimeUpload(spec.id))return json({selected:false},{headers});
        const preferDrime=nativeRequest&&request.headers.get('x-havana-drime-recovery')==='1';
        const resumeOnly=nativeRequest&&request.headers.get('x-havana-drime-resume-only')==='1';
        const result=resumeOnly?await store.beginDrimeUpload(spec,true,true):preferDrime?await store.beginDrimeUpload(spec,true):await store.beginDrimeUpload(spec);
        return json(result,{status:result.error?409:200,headers});
      }
      if(path==='/api/drime/upload/display'){
        if(env.DRIME_DISPLAY_PREVIEW_ENABLED!=='1')return json({status:'rejected'},{status:404,headers});
        const id=request.headers.get('x-drime-upload-id')||'';
        const sha=request.headers.get('x-drime-sha256')||'';
        const expected=Number(request.headers.get('content-length'));
        if(!/^[a-f0-9-]{36}$/i.test(id)||!/^[a-f0-9]{64}$/.test(sha)||request.headers.get('content-type')!=='image/jpeg'||!Number.isSafeInteger(expected)||expected<12||expected>1024*1024||!request.body)return json({status:'rejected'},{status:400,headers});
        const journal=await store.getDrimeUpload(id);
        if(journal?.stage!=='catalogued'||journal.item?.key!=='drime:'+id||journal.item.sha256Checksum!==sha)return json({status:'rejected'},{status:409,headers});
        const bytes=new Uint8Array(expected);let offset=0;const reader=request.body.getReader();
        try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.length>expected)return json({status:'rejected'},{status:400,headers});bytes.set(value,offset);offset+=value.length;}}
        finally{await reader.cancel().catch(()=>{});}
        if(offset!==expected)return json({status:'rejected'},{status:400,headers});
        return json(await store.finishDrimeDisplayPreview('drime:'+id,sha,bytes.buffer),{headers});
      }
      if(path==='/api/drime/upload/part'){
        const id=request.headers.get('x-drime-upload-id')||'';
        const part=Number(request.headers.get('x-drime-part'));
        const hash=request.headers.get('x-drime-sha256')||'';
        const expected=Number(request.headers.get('content-length'));
        if(!Number.isSafeInteger(expected)||expected<=0||expected>5*1024*1024||!request.body)return json({error:'invalid_drime_part'},{status:400,headers});
        const reader=request.body.getReader();
        const bytes=new Uint8Array(expected);let offset=0;
        try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.length>expected)return json({error:'invalid_drime_part'},{status:400,headers});bytes.set(value,offset);offset+=value.length;}}
        finally{await reader.cancel().catch(()=>{});}
        if(offset!==expected)return json({error:'invalid_drime_part'},{status:400,headers});
        const result=await store.putDrimeUploadPart(id,part,bytes.buffer,hash);
        return json(result,{status:result.error?409:200,headers});
      }
      if(path==='/api/drime/upload/display-recover'){
        if(env.DRIME_DISPLAY_PREVIEW_ENABLED!=='1')return json({status:'rejected'},{status:404,headers});
        const id=request.headers.get('x-drime-upload-id')||'';
        const sha=request.headers.get('x-drime-sha256')||'';
        if(!/^[a-f0-9-]{36}$/i.test(id)||!/^[a-f0-9]{64}$/.test(sha)||request.body!==null)return json({status:'rejected'},{status:400,headers});
        return json(await store.recoverDrimeDisplayPreview(id,sha),{headers});
      }
      const body=await request.json().catch(()=>null) as {id?:string;thumbnail?:string}|null;
      const id=typeof body?.id==='string'?body.id:'';
      if(path==='/api/drime/upload/status')return json({journal:await store.getDrimeUpload(id)},{headers});
      if(path==='/api/drime/upload/finish'){
        const result=await store.finishDrimeUpload(id,body?.thumbnail);
        if(!result.error&&result.journal?.stage==='catalogued'&&result.journal.item&&body?.thumbnail){
          ctx.waitUntil(seedDrimeEdgeThumbnail(caches.default,url.origin,result.journal.item,body.thumbnail));
        }
        return json(result,{status:result.error?409:200,headers});
      }
      if(path==='/api/drime/upload/abort')return json(await store.abortDrimeUpload(id),{headers});
      return json({error:'not_found'},{status:404,headers});
    }

    if (url.pathname === '/api/media/register' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        remoteId?: string;
        accountId?: string;
        accountEmail?: string;
        name?: string;
        size?: number;
        mimeType?: string;
        eventName?: string;
        folderKey?: string | null;
      } | null;

      const remoteId = body?.remoteId?.trim();
      const accountId = body?.accountId?.trim();
      const accountEmail = body?.accountEmail?.trim();
      const name = body?.name?.trim();
      const size = Number(body?.size ?? 0);
      const mimeType = body?.mimeType?.trim() || 'application/octet-stream';
      const eventName = body?.eventName?.trim() || 'UNSORTED';
      const folderKey = body?.folderKey?.trim() || null;

      if (!remoteId || !accountId || !accountEmail || !name || !Number.isFinite(size) || size < 0) {
        return json({ error: 'invalid_media_record' }, { status: 400 });
      }

      const store = googleStore(env);
      const validAccount = await store.getStoredGoogleAccount(accountId);

      if (!validAccount || validAccount.id !== accountId || validAccount.email !== accountEmail) {
        return json({ error: 'unknown_storage_account' }, { status: 400 });
      }

      let driveMetadata: Awaited<ReturnType<typeof getDriveFileMetadata>> | null = null;
      try {
        const accessToken = await refreshGoogleAccessToken(validAccount.refreshToken, env);
        driveMetadata = await getDriveFileMetadata(accessToken, remoteId);
      } catch (error) {
        console.error('Checksum enrichment after media registration failed', remoteId, error);
      }

      const record: MediaRecord = {
        key: crypto.randomUUID(),
        remoteId,
        accountId,
        accountEmail,
        name: driveMetadata?.name?.trim() || name,
        size: Number(driveMetadata?.size ?? size) || size,
        mimeType: driveMetadata?.mimeType || mimeType,
        eventName,
        folderKey,
        uploadedAt: new Date().toISOString(),
        source: 'app',
        driveModifiedAt: driveMetadata?.modifiedTime ?? null,
        md5Checksum: driveMetadata?.md5Checksum ?? null,
        sha256Checksum: driveMetadata?.sha256Checksum ?? null,
      };

      // Check issued receipts even after the admission gate is turned OFF,
      // so already-started sessions can finish without a new identity or scan.
      const direct = await store.registerFreshNativeGoogleMedia(record, driveMetadata);
      if (direct.kind === 'registered') return json({ item: direct.item }, { status: 201 });
      if (direct.kind === 'pending') return json({ error: 'native_google_registration_pending' }, { status: 409 });
      const item = await store.registerNativeMediaRecoverable(record);
      return json({ item }, { status: 201 });
    }

    // Record the first foreground-sync boundary as soon as the application
    // opens. Old Drive items not already in the catalog are intentionally not
    // reimported by background sync: some were removed from the gallery earlier.
    if (url.pathname === '/api/google/auto-sync/baseline' && request.method === 'POST') {
      const store = googleStore(env);
      const accounts = (await store.listStoredGoogleAccounts())
        .filter((account) => account.fullDriveAccess && account.lastSyncAt);
      for (const account of accounts) {
        await store.getAutoDriveSyncCutoff(account.id);
      }
      return json({ ok: true, prepared: accounts.length });
    }

    if (url.pathname === '/api/google/sync' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        accountId?: string;
        pageToken?: string | null;
        runId?: string;
        auto?: boolean;
      } | null;

      if(body?.auto===true&&env.GOOGLE_AUTO_FULL_SYNC_PAUSED==='1')return json({error:'drive_auto_sync_paused'},{status:409});
      const accountId = body?.accountId?.trim();
      const runId = body?.runId?.trim();

      if (!accountId || !runId) {
        return json({ error: 'invalid_sync_request' }, { status: 400 });
      }

      const store = googleStore(env);
      const account = await store.getStoredGoogleAccount(accountId);

      if (!account) {
        return json({ error: 'storage_account_not_found' }, { status: 404 });
      }

      if (!account.fullDriveAccess) {
        return json({
          error: 'drive_full_access_required',
          accountId,
          email: account.email,
        }, { status: 409 });
      }

      // Recheck first-page automatic sync against authoritative time.
      if (body?.auto === true && !body.pageToken && isRecentDriveFullSync(account.lastSyncAt, Date.now())) {
        return json({
          accountId: account.id, email: account.email, done: true, nextPageToken: null,
          counts: { folders: 0, media: 0, updated: 0 }, cleanup: null,
        });
      }

      let syncStage = 'token';

      try {
        const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
        let rootRemoteId = account.rootRemoteId ?? null;
        syncStage = 'root';

        if (!rootRemoteId) {
          const rootResponse = await fetch(
            'https://www.googleapis.com/drive/v3/files/root?fields=id',
            {
              headers: {
                authorization: `Bearer ${accessToken}`,
              },
            },
          );

          if (!rootResponse.ok) {
            return json({ error: 'google_drive_root_failed' }, { status: 502 });
          }

          const root = await rootResponse.json() as { id?: string };
          rootRemoteId = root.id ?? null;

          if (!rootRemoteId) {
            return json({ error: 'google_drive_root_missing' }, { status: 502 });
          }

          await store.upsertGoogleAccount({
            ...account,
            rootRemoteId,
          });
        }

        // The first actual Drive page initializes the account root inside
        // syncDriveBatch. Avoid an extra empty batch and full catalog read.
        syncStage = 'list';
        const driveUrl = new URL('https://www.googleapis.com/drive/v3/files');
        driveUrl.searchParams.set(
          'q',
          "trashed = false and (mimeType = 'application/vnd.google-apps.folder' or mimeType contains 'image/' or mimeType contains 'video/')",
        );
        driveUrl.searchParams.set(
          'fields',
          'nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime,parents,md5Checksum,sha256Checksum)',
        );
        driveUrl.searchParams.set('pageSize', '40');
        driveUrl.searchParams.set('spaces', 'drive');
        driveUrl.searchParams.set('corpora', 'user');
        driveUrl.searchParams.set('supportsAllDrives', 'true');
        driveUrl.searchParams.set('includeItemsFromAllDrives', 'true');

        if (body?.pageToken) {
          driveUrl.searchParams.set('pageToken', body.pageToken);
        }

        const driveResponse = await fetch(driveUrl.toString(), {
          headers: {
            authorization: `Bearer ${accessToken}`,
          },
        });

        if (!driveResponse.ok) {
          const detail = await driveResponse.text().catch(() => '');
          console.error('Google Drive sync page failed', account.email, driveResponse.status, detail.slice(0, 1000));
          return json({
            error: driveResponse.status === 403
              ? 'drive_full_access_required'
              : 'google_drive_sync_failed',
            stage: 'list',
            httpStatus: driveResponse.status,
            detail: detail.slice(0, 500),
          }, { status: driveResponse.status === 403 ? 409 : 502 });
        }

        const page = await driveResponse.json() as {
          nextPageToken?: string;
          files?: DriveSyncFile[];
        };

        syncStage = 'catalog';
        const counts = await store.syncDriveBatch(
          account,
          rootRemoteId,
          runId,
          page.files ?? [],
          body?.auto === true,
        );

        let cleanup: { removedMedia: number; removedFolders: number } | null = null;
        const done = !page.nextPageToken;

        if (done) {
          cleanup = await store.finishDriveSync(account.id, rootRemoteId, runId);
        }

        return json({
          accountId: account.id,
          email: account.email,
          done,
          nextPageToken: page.nextPageToken ?? null,
          counts,
          cleanup,
        });
      } catch (error) {
        console.error('Google Drive sync failed', account.email, syncStage, error);
        return json({
          error: 'google_drive_sync_failed',
          stage: syncStage,
          detail: error instanceof Error ? error.message : 'unknown_sync_error',
        }, { status: 502 });
      }
    }

        if (url.pathname === '/api/google/accounts/refresh' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { id?: string; ids?: unknown } | null;
      const store = googleStore(env);
      let ids: string[] | null = null;
      if (body?.ids !== undefined) {
        if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 64 ||
            body.ids.some(id => typeof id !== 'string' || !id || id.length > 256) ||
            body.id !== undefined) return json({ error: 'invalid_quota_targets' }, { status: 400 });
        ids = [...new Set(body.ids as string[])];
      } else if (body?.id) {
        if (typeof body.id !== 'string' || body.id.length > 256) return json({ error: 'invalid_quota_targets' }, { status: 400 });
        ids = [body.id];
      }
      // Targeted native requests no longer enumerate all stored credentials.
      const targets = ids ? await store.getStoredGoogleAccountsByIds(ids) : await store.listStoredGoogleAccounts();
      const observations: Array<{ account: StoredGoogleAccount; next: GoogleQuotaValues }> = [];

      for (const account of targets) {
        try {
          const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
          const about = await getDriveAccount(accessToken);
          const quotaLimit = about.storageQuota?.limit ? Number(about.storageQuota.limit) : null;
          const quotaUsage = about.storageQuota?.usage ? Number(about.storageQuota.usage) : null;

          const nextQuota = {
            quotaLimit: Number.isFinite(quotaLimit) ? quotaLimit : null,
            quotaUsage: Number.isFinite(quotaUsage) ? quotaUsage : null,
          };
          // Most foreground resumes return the same quota. An identical
          // Durable Object put would increment catalog revision, causing every
          // phone's next ETag check to download and scan the complete library.
          if (googleQuotaChanged(account, nextQuota)) {
            observations.push({ account, next: nextQuota });
          }
        } catch (error) {
          console.error('Google quota refresh failed', account.email, error);
        }
      }

      // A full refresh can include more than 64 accounts; bound each storage batch.
      // In normal use all changed accounts share exactly one revision.
      for (let offset = 0; offset < observations.length; offset += 64) {
        try {
          await store.applyGoogleQuotaObservations(observations.slice(offset, offset + 64));
        } catch (error) {
          console.error('Google quota observation commit failed', error);
        }
      }
      return json({
        accounts: await store.listGoogleAccounts(),
      });
    }

    if (url.pathname === '/api/google/upload/fast' && request.method === 'POST') {
      const rawName = request.headers.get('x-file-name')?.trim();
      const name = rawName ? decodeURIComponent(rawName) : '';
      const size = normalizeDriveUploadSize(request.headers.get('x-file-size'));
      const type = normalizeDriveUploadMimeType(request.headers.get('x-file-type'));

      if (!request.body || !isValidDriveUploadInput(name, size)) {
        return json({ error: 'invalid_fast_upload_request' }, { status: 400 });
      }

      const store = googleStore(env);
      const accounts = await store.listStoredGoogleAccounts();
      const eligible = eligibleDriveUploadAccounts(accounts, size);

      if (!eligible.length) {
        return json({ error: 'no_google_account_has_enough_space' }, { status: 413 });
      }

      const selected = eligible[0].account;

      try {
        const accessToken = await refreshGoogleAccessToken(selected.refreshToken, env);
        const sessionUrl = await initiateDriveUpload(accessToken, name, type, size);

        const googleResponse = await fetch(sessionUrl, {
          method: 'PUT',
          redirect: 'manual',
          headers: {
            'content-type': type,
            'content-length': String(size),
            'content-range': `bytes 0-${size - 1}/${size}`,
          },
          body: request.body,
        });

        if (!googleResponse.ok) {
          const detail = await googleResponse.text().catch(() => '');
          console.error('Google fast upload failed', googleResponse.status, detail);
          return json({ error: 'google_fast_upload_failed' }, { status: 502 });
        }

        const file = await googleResponse.json() as {
          id?: string;
          name?: string;
          size?: string;
          mimeType?: string;
        };

        if (!file.id) {
          return json({ error: 'google_upload_missing_file_id' }, { status: 502 });
        }

        return json({
          file,
          account: projectDriveUploadAccountSummary(selected, eligible[0].freeBytes),
        });
      } catch (error) {
        console.error('Google fast upload failed', selected.email, error);
        return json({ error: 'google_fast_upload_failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/api/google/upload/native-session' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        name?: string;
        size?: number;
        type?: string;
        folderKey?: string | null;
      } | null;

      const name = normalizeDriveUploadName(body?.name);
      const size = normalizeDriveUploadSize(body?.size);
      const type = normalizeDriveUploadMimeType(body?.type);

      if (!isValidDriveUploadInput(name, size)) {
        return json({ error: 'invalid_upload_request' }, { status: 400 });
      }

      const store = googleStore(env);
      const folderKey = normalizeDriveUploadFolderKey(body?.folderKey);
      if (folderKey && !await store.getFolder(folderKey)) {
        return json({ error: 'folder_not_found' }, { status: 409 });
      }
      const accounts = await store.listStoredGoogleAccounts();
      const eligible = eligibleDriveUploadAccounts(accounts, size);

      if (!eligible.length) {
        return json({ error: 'no_google_account_has_enough_space' }, { status: 413 });
      }

      // Near the capacity boundary, confirm actual Google quota before
      // admitting a new native transfer. This protects batched quota updates;
      // it is not a reservation against concurrent remote usage.
      let selected = eligible[0].account;
      let selectedFreeBytes = eligible[0].freeBytes;
      try {
        const observations: Array<{ account: StoredGoogleAccount; next: GoogleQuotaValues }> = [];
        let admission: { account: StoredGoogleAccount; freeBytes: number } | null = null;
        for (const candidate of eligible) {
          if (!needsNativeGoogleQuotaPreflight(candidate.freeBytes, size)) {
            admission = candidate;
            break;
          }
          const accessToken = await refreshGoogleAccessToken(candidate.account.refreshToken, env);
          const about = await getDriveAccount(accessToken);
          const live = parseNativeGoogleQuotaObservation(about.storageQuota);
          if (!live) return json({ error: 'google_upload_capacity_unverified' }, { status: 503 });
          const next = { quotaLimit: live.quotaLimit, quotaUsage: live.quotaUsage };
          if (googleQuotaChanged(candidate.account, next)) observations.push({ account: candidate.account, next });
          if (live.freeBytes >= size) {
            admission = { account: candidate.account, freeBytes: live.freeBytes };
            break;
          }
        }
        for (let offset = 0; offset < observations.length; offset += 64) {
          await store.applyGoogleQuotaObservations(observations.slice(offset, offset + 64));
        }
        if (!admission) return json({ error: 'no_google_account_has_enough_space' }, { status: 413 });
        selected = admission.account;
        selectedFreeBytes = admission.freeBytes;
        const accessToken = await refreshGoogleAccessToken(selected.refreshToken, env);
        // New native visual uploads may use a provider-generated unused ID.
        // The existing APK receives the same sessionUrl/account response.
        const directIndex = env.NATIVE_GOOGLE_DIRECT_INDEX_ENABLED === '1' &&
          Number.isSafeInteger(size) && (type.startsWith('image/') || type.startsWith('video/'));
        let sessionUrl: string;
        if (directIndex) {
          const freshRemoteId = await generateFreshNativeGoogleId(accessToken);
          sessionUrl = await initiateDriveUpload(accessToken, name, type, size, freshRemoteId);
          if (!await store.reserveFreshNativeGoogleIdentity(selected.id, freshRemoteId, size)) {
            return json({ error: 'google_upload_identity_conflict' }, { status: 409 });
          }
        } else {
          sessionUrl = await initiateDriveUpload(accessToken, name, type, size);
        }

        return json({
          sessionUrl,
          account: projectDriveUploadAccountSummary(selected, selectedFreeBytes),
        });
      } catch (error) {
        console.error('Native upload session failed', selected.email, error);
        return json({ error: 'google_upload_session_failed' }, { status: 502 });
      }
    }

    if ((url.pathname === '/api/google/upload/session' || url.pathname === '/api/audio/upload/session') && request.method === 'POST') {
      const audioUpload = url.pathname === '/api/audio/upload/session';
      const body = await request.json().catch(() => null) as {
        name?: string;
        size?: number;
        type?: string;
        folderKey?: string | null;
        eventName?: string;
        nativeDirect?: boolean;
      } | null;
      const nativeAudio = audioUpload && body?.nativeDirect === true;

      const name = normalizeDriveUploadName(body?.name);
      const size = normalizeDriveUploadSize(body?.size);
      const type = normalizeDriveUploadMimeType(body?.type);
      const folderKey = audioUpload
        ? (body?.folderKey == null ? null : typeof body.folderKey === 'string' && /^[a-f0-9-]{36}$/i.test(body.folderKey) ? body.folderKey : '__invalid_audio_folder__')
        : normalizeDriveUploadFolderKey(body?.folderKey);
      const eventName = audioUpload ? 'AUDIO' : normalizeDriveUploadEventName(body?.eventName);

      if (audioUpload && size > MAX_AUDIO_UPLOAD_BYTES) {
        return json({ error: 'audio_file_too_large', maxBytes: MAX_AUDIO_UPLOAD_BYTES }, { status: 413 });
      }
      if (audioUpload && !isAllowedAudioUpload(name, size, type)) {
        return json({ error: 'only_mp3_or_m4a_files_allowed' }, { status: 415 });
      }
      if (!isValidDriveUploadInput(name, size)) {
        return json({ error: 'invalid_upload_request' }, { status: 400 });
      }

      const store = googleStore(env);

      if (audioUpload && folderKey) {
        if (!await store.getAudioFolder(folderKey)) {
          return json({ error: 'audio_folder_not_found' }, { status: 400 });
        }
      } else if (!audioUpload && folderKey) {
        if (!await store.getFolder(folderKey)) {
          return json({ error: 'folder_not_found' }, { status: 400 });
        }
      }

      const accounts = await store.listStoredGoogleAccounts();
      const eligible = eligibleDriveUploadAccounts(accounts, size);

      if (!eligible.length) {
        return json({ error: 'no_google_account_has_enough_space' }, { status: 413 });
      }

      const selected = eligible[0].account;

      try {
        const accessToken = await refreshGoogleAccessToken(selected.refreshToken, env);
        const sessionUrl = await initiateDriveUpload(accessToken, name, audioUpload ? audioMimeType(name) : type, size);
        const uploadKey = crypto.randomUUID();

        await store.registerUploadSession({
          key: uploadKey,
          sessionUrl,
          accountId: selected.id,
          accountEmail: selected.email,
          accountDisplayName: selected.displayName,
          fileName: name,
          mimeType: audioUpload ? audioMimeType(name) : type,
          size,
          folderKey,
          eventName,
          ...(audioUpload ? { category: 'audio' as const } : {}),
          ...(nativeAudio ? { nativeAudio: true as const } : {}),
          createdAt: new Date().toISOString(),
        });

        // Housekeeping touches only incomplete AUDIO session metadata and
        // never delays this upload response or deletes Google Drive files.
        if (audioUpload) {
          ctx.waitUntil(store.pruneAbandonedAudioUploadSessions().catch(error => {
            console.error('AUDIO upload metadata cleanup failed', error);
          }));
        }

        return json({
          uploadKey,
          ...(nativeAudio ? { sessionUrl } : {}),
          chunkSize: audioUpload ? AUDIO_CHUNK_BYTES : 4 * 1024 * 1024,
          account: projectDriveUploadAccountSummary(selected, eligible[0].freeBytes),
        });
      } catch (error) {
        console.error('Google upload session failed', selected.email, error);
        return json({ error: 'google_upload_session_failed' }, { status: 502 });
      }
    }

    // Native AUDIO shares the direct resumable Drive transport, but its
    // session key and final registration belong exclusively to AUDIO.
    if (url.pathname === '/api/audio/upload/native-register' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        uploadKey?: string; remoteId?: string;
      } | null;
      const uploadKey = typeof body?.uploadKey === 'string' ? body.uploadKey.trim() : '';
      const remoteId = typeof body?.remoteId === 'string' ? body.remoteId.trim() : '';
      if (!uploadKey || !remoteId) {
        return json({ error: 'invalid_audio_registration' }, { status: 400 });
      }

      const store = googleStore(env);
      const upload = await store.getUploadSession(uploadKey);
      if (!upload || upload.category !== 'audio' || upload.nativeAudio !== true) {
        return json({ error: 'native_audio_session_not_found' }, { status: 404 });
      }
      if (upload.remoteId && upload.remoteId !== remoteId) {
        return json({ error: 'native_audio_remote_mismatch' }, { status: 409 });
      }

      // Derive all catalog identity from the saved session and Google, never
      // from client-provided MIME, folder, account, size or name.
      const account = await store.getStoredGoogleAccount(upload.accountId);
      if (!account || account.id!==upload.accountId || account.email!==upload.accountEmail) return json({ error: 'unknown_storage_account' }, { status: 400 });

      try {
        const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
        const metadata = await getDriveFileMetadata(accessToken, remoteId);
        const actualSize = Number(metadata.size);
        if (metadata.id !== remoteId || metadata.name !== upload.fileName ||
            actualSize !== upload.size ||
            !isAllowedAudioUpload(metadata.name, actualSize, metadata.mimeType ?? '') ||
            audioMimeType(metadata.name) !== upload.mimeType) {
          return json({ error: 'native_audio_metadata_mismatch' }, { status: 409 });
        }

        // Store physical confirmation before idempotent catalog registration.
        // Keep the completed session for retries; cleanup never discards
        // completed sessions and a retry cannot upload another physical file.
        if (!await store.confirmNativeAudioSession(uploadKey, remoteId)) {
          return json({ error: 'native_audio_remote_mismatch' }, { status: 409 });
        }
        const record: AudioRecord = {
          key: crypto.randomUUID(), remoteId,
          accountId: upload.accountId, accountEmail: upload.accountEmail,
          name: metadata.name, size: actualSize, mimeType: upload.mimeType,
          folderKey: upload.folderKey ?? null, uploadedAt: new Date().toISOString(),
          md5Checksum: metadata.md5Checksum ?? null,
          sha256Checksum: metadata.sha256Checksum ?? null,
        };
        const item = await store.registerAudioIdempotent(record);
        return json({ item }, { status: 201 });
      } catch (error) {
        console.error('Native AUDIO finalization failed', uploadKey, error);
        return json({ error: 'native_audio_registration_pending' }, { status: 502 });
      }
    }

    if ((url.pathname === '/api/google/upload/chunk' || url.pathname === '/api/audio/upload/chunk') && request.method === 'POST') {
      const audioChunk = url.pathname === '/api/audio/upload/chunk';
      const uploadKey = request.headers.get('x-upload-key')?.trim();
      const start = Number(request.headers.get('x-upload-start') ?? NaN);

      if (!uploadKey || !Number.isSafeInteger(start) || start < 0) {
        return json({ error: 'invalid_upload_chunk' }, { status: 400 });
      }

      const store = googleStore(env);
      const upload = await store.getUploadSession(uploadKey);

      if (!upload) {
        return json({ error: 'upload_session_not_found' }, { status: 404 });
      }
      if (!matchesAudioUploadRoute(upload.category, audioChunk)) {
        return json({ error: 'upload_category_mismatch' }, { status: 409 });
      }
      if (upload.nativeAudio === true) {
        return json({ error: 'native_audio_direct_session' }, { status: 409 });
      }

      if (upload.remoteId) {
        const record: MediaRecord = projectDriveUploadMediaRecord(
          upload, crypto.randomUUID(), new Date().toISOString(), null,
        );
        const item = audioChunk
          ? await store.registerAudioIdempotent(record)
          : await store.registerMediaIdempotent(record);
        await store.deleteUploadSession(uploadKey);

        return json({
          complete: true,
          file: {
            id: upload.remoteId,
            name: item.name,
            size: String(item.size),
            mimeType: item.mimeType,
          },
          item,
          account: {
            id: upload.accountId,
            email: upload.accountEmail,
            displayName: upload.accountDisplayName,
          },
        });
      }

      const chunk = await request.arrayBuffer();
      const length = chunk.byteLength;

      if (!length || (audioChunk && length > AUDIO_CHUNK_BYTES) || start + length > upload.size) {
        return json({ error: 'invalid_upload_chunk_size' }, { status: 400 });
      }

      const end = start + length - 1;

      try {
        const googleResponse = await fetch(upload.sessionUrl, {
          method: 'PUT',
          redirect: 'manual',
          headers: {
            'content-type': upload.mimeType || 'application/octet-stream',
            'content-length': String(length),
            'content-range': `bytes ${start}-${end}/${upload.size}`,
          },
          body: chunk,
        });

        if (googleResponse.status === 308) {
          const committedRange = googleResponse.headers.get('range');
          // A Drive 308 without Range acknowledges zero bytes.
          const nextOffset = projectDriveChunkResumeOffset(committedRange);
          const nextSessionUrl = googleResponse.headers.get('location');

          if (nextSessionUrl && nextSessionUrl !== upload.sessionUrl) {
            await store.registerUploadSession({
              ...upload,
              sessionUrl: nextSessionUrl,
            });
          }

          return json({
            complete: false,
            nextOffset,
          });
        }

        if (!googleResponse.ok) {
          const detail = await googleResponse.text().catch(() => '');
          console.error('Google chunk upload failed', googleResponse.status, detail);
          return json({ error: 'google_chunk_upload_failed' }, { status: 502 });
        }

        const file = await googleResponse.json() as {
          id?: string;
          name?: string;
          size?: string;
          mimeType?: string;
          md5Checksum?: string;
          sha256Checksum?: string;
        };

        if (!file.id) {
          return json({ error: 'google_upload_missing_file_id' }, { status: 502 });
        }

        const completedUpload: UploadSessionRecord = {
          ...upload,
          remoteId: file.id,
          remoteName: file.name || upload.fileName,
          remoteSize: Number(file.size ?? upload.size),
          remoteMimeType: file.mimeType || upload.mimeType,
        };

        // Persist physical completion first. If catalog registration is interrupted,
        // the same uploadKey can finalize later without creating another Drive file.
        await store.registerUploadSession(completedUpload);

        const record: MediaRecord = projectDriveUploadMediaRecord(
          upload, crypto.randomUUID(), new Date().toISOString(), file,
        );
        const item = audioChunk
          ? await store.registerAudioIdempotent(record)
          : await store.registerMediaIdempotent(record);
        await store.deleteUploadSession(uploadKey);

        return json({
          complete: true,
          file,
          item,
          account: {
            id: upload.accountId,
            email: upload.accountEmail,
            displayName: upload.accountDisplayName,
          },
        });
      } catch (error) {
        console.error('Google chunk upload proxy failed', uploadKey, error);
        return json({ error: 'google_chunk_upload_failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/api/oauth/google/start') {
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
        return json({ error: 'google_oauth_not_configured' }, { status: 503 });
      }

      const state = crypto.randomUUID();
      const callback = `${url.origin}/api/oauth/google/callback`;
      const authorization = new URL('https://accounts.google.com/o/oauth2/v2/auth');

      authorization.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
      authorization.searchParams.set('redirect_uri', callback);
      authorization.searchParams.set('response_type', 'code');
      authorization.searchParams.set('scope', DRIVE_SCOPE);
      authorization.searchParams.set('access_type', 'offline');
      authorization.searchParams.set('prompt', 'consent');
      authorization.searchParams.set('include_granted_scopes', 'true');
      authorization.searchParams.set('state', state);

      const requestedAccountId = url.searchParams.get('accountId')?.trim();
      if (requestedAccountId) {
        const requestedAccount = await googleStore(env).getStoredGoogleAccount(requestedAccountId);
        if (requestedAccount?.email) {
          authorization.searchParams.set('login_hint', requestedAccount.email);
        }
      }

      const headers = new Headers({
        location: authorization.toString(),
        'cache-control': 'no-store',
      });

      headers.append(
        'set-cookie',
        `hn_google_oauth_state=${encodeURIComponent(state)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
      );

      return new Response(null, { status: 302, headers });
    }

    if (url.pathname === '/api/oauth/google/callback') {
      const expectedState = readCookie(request, 'hn_google_oauth_state');
      const returnedState = url.searchParams.get('state');
      const errorCode = url.searchParams.get('error');
      const code = url.searchParams.get('code');

      if (errorCode) {
        return json(
          { error: 'google_authorization_denied', detail: errorCode },
          { status: 400 },
        );
      }

      if (!expectedState || !returnedState || expectedState !== returnedState) {
        return json({ error: 'invalid_oauth_state' }, { status: 400 });
      }

      if (!code) {
        return json({ error: 'missing_authorization_code' }, { status: 400 });
      }

      try {
        const callback = `${url.origin}/api/oauth/google/callback`;
        const token = await exchangeAuthorizationCode(code, callback, env);

        if (!token.refresh_token) {
          return json({ error: 'missing_google_refresh_token' }, { status: 400 });
        }

        const about = await getDriveAccount(token.access_token);
        const googleUser = about.user;

        if (!googleUser?.permissionId || !googleUser.emailAddress) {
          return json({ error: 'missing_google_account_identity' }, { status: 502 });
        }

        const quotaLimit = about.storageQuota?.limit
          ? Number(about.storageQuota.limit)
          : null;
        const quotaUsage = about.storageQuota?.usage
          ? Number(about.storageQuota.usage)
          : null;

        const store = googleStore(env);
        const previousAccount = await store.getStoredGoogleAccount(googleUser.permissionId);
        const grantedScope = token.scope || DRIVE_SCOPE;

        await store.upsertGoogleAccount({
          id: googleUser.permissionId,
          email: googleUser.emailAddress,
          displayName: googleUser.displayName ?? googleUser.emailAddress,
          refreshToken: token.refresh_token,
          quotaLimit: Number.isFinite(quotaLimit) ? quotaLimit : null,
          quotaUsage: Number.isFinite(quotaUsage) ? quotaUsage : null,
          connectedAt: previousAccount?.connectedAt ?? new Date().toISOString(),
          lastOAuthAuthorizationAt: new Date().toISOString(),
          driveScope: grantedScope,
          fullDriveAccess: grantedScope.split(/\s+/).includes(DRIVE_SCOPE),
          rootRemoteId: previousAccount?.rootRemoteId ?? null,
          lastSyncAt: previousAccount?.lastSyncAt ?? null,
        });

        const headers = new Headers({
          location: `/?google=connected&accountId=${encodeURIComponent(googleUser.permissionId)}`,
          'cache-control': 'no-store',
        });
        headers.append('set-cookie', clearCookie('hn_google_oauth_state'));

        return new Response(null, { status: 302, headers });
      } catch (error) {
        console.error('Google OAuth callback failed', error);

        const headers = new Headers({
          location: '/?google=error',
          'cache-control': 'no-store',
        });
        headers.append('set-cookie', clearCookie('hn_google_oauth_state'));

        return new Response(null, { status: 302, headers });
      }
    }

    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
