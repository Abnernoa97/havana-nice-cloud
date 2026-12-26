import { DurableObject } from 'cloudflare:workers';
import { SqlAudit } from '../sql-audit';
import { type AudioRecord } from '../audio-upload-policy';
import { type AudioFolderRecord } from '../audio-folder-policy';
import { type GoogleQuotaValues } from '../account-quota';
import { type OpfsVideoRecord } from '../opfs-video-api';
import type { BookRecord } from '../../src/services/book-types';
import type { MediaRecord } from '../../src/services/media-types';
import { type DirectCommand } from '../../integrations/drime/direct/control';
import { type DisplayResult } from '../../integrations/drime/display-preview';
import { type publicDrimeJournal, type DrimeUploadSpec } from '../../integrations/drime/coordinator';
import type { StoredGoogleAccount, PublicGoogleAccount, FolderRecord, UploadSessionRecord, DriveSyncFile } from '../contracts/records';

import type { Env } from '../contracts/env';
import { GalleryStore } from '../google/sync-store';
import { AudioStore } from '../audio/store';
import { BookStore } from '../books/store';
import { SessionStore } from '../opfs/store';
import { LoginStore } from '../auth/store';

// Keep the Durable Object's exported name, public RPC and lifecycle surface stable.
// The implementation owners are private in-process objects sharing the same ctx and audit.
export class GoogleAccountStore extends DurableObject<Env> {
  private readonly gallery: GalleryStore;
  private readonly audio: AudioStore;
  private readonly books: BookStore;
  private readonly sessions: SessionStore;
  private readonly login: LoginStore;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const audit = new SqlAudit();
    this.gallery = new GalleryStore(ctx, env, audit);
    this.audio = new AudioStore(ctx, env, audit);
    this.books = new BookStore(ctx, env, audit);
    this.sessions = new SessionStore(ctx, env, audit);
    this.login = new LoginStore(ctx, env, audit);
  }

  async readDrimeThumbnail(media:MediaRecord,trustedCatalog=false):Promise<Response>{
    return this.gallery.readDrimeThumbnail(media, trustedCatalog);
  }
  async readDrimeDisplay(media:MediaRecord):Promise<Response>{
    return this.gallery.readDrimeDisplay(media);
  }
  async admitDrimeRead(kind: 'thumbnail'|'media'): Promise<number> {
    return this.gallery.admitDrimeRead(kind);
  }
  async noteDrimeReadCooldown(seconds: number): Promise<void> {
    return this.gallery.noteDrimeReadCooldown(seconds);
  }
  async readNativeMaintenance(query:unknown){
    return this.gallery.readNativeMaintenance(query);
  }
  async readCertifiedCatalogSnapshot() {
    return this.gallery.readCertifiedCatalogSnapshot();
  }
  async readCatalogDelta(baseRevision: string, snapshotProof: string, allowFolders = false, large = false) {
    return this.gallery.readCatalogDelta(baseRevision, snapshotProof, allowFolders, large);
  }
  async renewCatalogProof(revision:string,proof:string):Promise<boolean>{
    return this.gallery.renewCatalogProof(revision, proof);
  }
  async durableArmReady(){
    return this.gallery.durableArmReady();
  }
  async listDuplicateUploadCandidates(operation:'duplicates-upload'|'duplicates-analysis'|'duplicates-analysis-recheck'='duplicates-upload'): Promise<MediaRecord[]> {
    return this.gallery.listDuplicateUploadCandidates(operation);
  }
  async listBootstrapAccounts(revision: string): Promise<PublicGoogleAccount[]> {
    return this.gallery.listBootstrapAccounts(revision);
  }
  async listBootstrapFolders(revision: string): Promise<FolderRecord[]> {
    return this.gallery.listBootstrapFolders(revision);
  }
  async listBootstrapMedia(revision: string): Promise<MediaRecord[]> {
    return this.gallery.listBootstrapMedia(revision);
  }
  async getCatalogRevision(): Promise<string> {
    return this.gallery.getCatalogRevision();
  }
  async fetch(request:Request):Promise<Response>{
    return this.gallery.fetch(request);
  }
  async webSocketMessage(ws:WebSocket,_message:string|ArrayBuffer):Promise<void>{
    return this.gallery.webSocketMessage(ws, _message);
  }
  async webSocketClose(ws:WebSocket):Promise<void>{
    return this.gallery.webSocketClose(ws);
  }
  async webSocketError(ws:WebSocket):Promise<void>{
    return this.gallery.webSocketError(ws);
  }
  async upsertGoogleAccount(account: StoredGoogleAccount): Promise<void> {
    return this.gallery.upsertGoogleAccount(account);
  }
  async getStoredGoogleAccountsByIds(ids: string[]): Promise<StoredGoogleAccount[]> {
    return this.gallery.getStoredGoogleAccountsByIds(ids);
  }
  async applyGoogleQuotaObservations(observations: Array<{ account: StoredGoogleAccount; next: GoogleQuotaValues }>): Promise<void> {
    return this.gallery.applyGoogleQuotaObservations(observations);
  }
  async listGoogleAccounts(): Promise<PublicGoogleAccount[]> {
    return this.gallery.listGoogleAccounts();
  }
  async listStoredGoogleAccounts(): Promise<StoredGoogleAccount[]> {
    return this.gallery.listStoredGoogleAccounts();
  }
  async getStoredGoogleAccount(id: string,delivery=false): Promise<StoredGoogleAccount | null> {
    return this.gallery.getStoredGoogleAccount(id, delivery);
  }
  async getGoogleDeliveryAccount(id:string):Promise<{refreshToken:string}|null>{
    return this.gallery.getGoogleDeliveryAccount(id);
  }
  async markDriveFoldersHidden(folders: FolderRecord[]): Promise<void> {
    return this.gallery.markDriveFoldersHidden(folders);
  }
  async getHiddenDriveFolderIds(accountId: string): Promise<Set<string>> {
    return this.gallery.getHiddenDriveFolderIds(accountId);
  }
  async getAutoDriveSyncCutoff(accountId: string): Promise<string> {
    return this.gallery.getAutoDriveSyncCutoff(accountId);
  }
  async registerFolder(record: FolderRecord): Promise<void> {
    return this.gallery.registerFolder(record);
  }
  async updateFolder(record: FolderRecord): Promise<void> {
    return this.gallery.updateFolder(record);
  }
  async updateFolders(records: FolderRecord[]): Promise<void> {
    return this.gallery.updateFolders(records);
  }
  async deleteFolders(keys: string[]): Promise<void> {
    return this.gallery.deleteFolders(keys);
  }
  async getFolder(key: string): Promise<FolderRecord | null> {
    return this.gallery.getFolder(key);
  }
  async listFolders(): Promise<FolderRecord[]> {
    return this.gallery.listFolders();
  }
  async listBooks(): Promise<BookRecord[]> {
    return this.books.listBooks();
  }
  async getBook(id: string): Promise<BookRecord | null> {
    return this.books.getBook(id);
  }
  async saveBook(record: BookRecord): Promise<void> {
    return this.books.saveBook(record);
  }
  async registerMedia(record: MediaRecord): Promise<void> {
    return this.gallery.registerMedia(record);
  }
  async prepareGoogleIndexBackfill() {
    return this.gallery.prepareGoogleIndexBackfill();
  }
  async applyGoogleIndexBackfillPage(token: string) {
    return this.gallery.applyGoogleIndexBackfillPage(token);
  }
  async auditGoogleRemoteIndexes(cursor: string | null = null, expectedRevision: string | null = null) {
    return this.gallery.auditGoogleRemoteIndexes(cursor, expectedRevision);
  }
  async getMediaByRemoteId(accountId: string, remoteId: string): Promise<MediaRecord | null> {
    return this.gallery.getMediaByRemoteId(accountId, remoteId);
  }
  async registerMediaIdempotent(record: MediaRecord): Promise<MediaRecord> {
    return this.gallery.registerMediaIdempotent(record);
  }
  async reserveFreshNativeGoogleIdentity(accountId: string, remoteId: string, size: number) {
    return this.gallery.reserveFreshNativeGoogleIdentity(accountId, remoteId, size);
  }
  async registerFreshNativeGoogleMedia(record: MediaRecord, confirmed: { id?: string; size?: string; trashed?: boolean } | null) {
    return this.gallery.registerFreshNativeGoogleMedia(record, confirmed);
  }
  async registerNativeMediaRecoverable(record: MediaRecord): Promise<MediaRecord> {
    return this.gallery.registerNativeMediaRecoverable(record);
  }
  async listAudio(): Promise<AudioRecord[]> {
    return this.audio.listAudio();
  }
  async listTrashedAudio(): Promise<AudioRecord[]> {
    return this.audio.listTrashedAudio();
  }
  async trashAudio(keys: string[]): Promise<{ trashedKeys: string[]; failedKeys: string[] }> {
    return this.audio.trashAudio(keys);
  }
  async restoreAudio(keys: string[]): Promise<{ restoredKeys: string[]; restoredItems: AudioRecord[]; failedKeys: string[] }> {
    return this.audio.restoreAudio(keys);
  }
  async listAudioFolders(): Promise<AudioFolderRecord[]> {
    return this.audio.listAudioFolders();
  }
  async getAudioFolder(key: string): Promise<AudioFolderRecord | null> {
    return this.audio.getAudioFolder(key);
  }
  async createAudioFolder(name: string, parentKey: string | null = null): Promise<{ folder: AudioFolderRecord; created: boolean } | null> {
    return this.audio.createAudioFolder(name, parentKey);
  }
  async updateAudioFolder(
    key: string,
    changes: { name?: string; parentKey?: string | null; coverMediaKey?: string | null },
  ): Promise<{ folder: AudioFolderRecord } | { error: 'not_found' | 'parent_missing' | 'cycle' | 'duplicate_name' | 'invalid_cover' }> {
    return this.audio.updateAudioFolder(key, changes);
  }
  async deleteAudioFolder(
    key: string,
  ): Promise<{ done: boolean; movedAudio: number; removedFolders: number; remaining: number } | null> {
    return this.audio.deleteAudioFolder(key);
  }
  async getAudio(key: string): Promise<AudioRecord | null> {
    return this.audio.getAudio(key);
  }
  async moveAudio(key: string, folderKey: string | null): Promise<AudioRecord | null> {
    return this.audio.moveAudio(key, folderKey);
  }
  async confirmNativeAudioSession(key: string, remoteId: string): Promise<boolean> {
    return this.audio.confirmNativeAudioSession(key, remoteId);
  }
  async registerAudioIdempotent(record: AudioRecord): Promise<AudioRecord> {
    return this.audio.registerAudioIdempotent(record);
  }
  async listMedia(auditOperation:'catalog-media-list'|'duplicates-analysis'|'duplicates-analysis-recheck'|'duplicates-upload'|'folder-delete'|'media-list'='catalog-media-list', knownFolders?: readonly FolderRecord[]): Promise<MediaRecord[]> {
    return this.gallery.listMedia(auditOperation, knownFolders);
  }
  async listTrashedMedia(): Promise<MediaRecord[]> {
    return this.gallery.listTrashedMedia();
  }
  async getDrimeTrashReadableMedia(key:string):Promise<MediaRecord|null>{
    return this.gallery.getDrimeTrashReadableMedia(key);
  }
  async restoreDrimeMedia(key:string):Promise<MediaRecord|null>{
    return this.gallery.restoreDrimeMedia(key);
  }
  async deleteDrimeMedia(key:string):Promise<{deleted:boolean;error?:string}>{
    return this.gallery.deleteDrimeMedia(key);
  }
  async finishDrimeDisplayPreview(key:string,sourceSha256:string,buffer:ArrayBuffer):Promise<DisplayResult>{
    return this.gallery.finishDrimeDisplayPreview(key, sourceSha256, buffer);
  }
  async recoverDrimeDisplayPreview(id:string,sourceSha256:string):Promise<DisplayResult>{
    return this.gallery.recoverDrimeDisplayPreview(id, sourceSha256);
  }
  async beginDrimeUpload(spec:DrimeUploadSpec,preferDrime=false,resumeOnly=false):Promise<{selected:boolean;journal?:ReturnType<typeof publicDrimeJournal>;error?:string}>{
    return this.gallery.beginDrimeUpload(spec, preferDrime, resumeOnly);
  }
  async inspectDrimeUploads(cursor:string|null=null){
    return this.gallery.inspectDrimeUploads(cursor);
  }
  async checkDrimeRecovery(spec:DrimeUploadSpec,compareGoogle=false){
    return this.gallery.checkDrimeRecovery(spec, compareGoogle);
  }
  async reserveDrimeDirectV2(spec:DrimeUploadSpec,owner:string,partBytes:number){
    return this.gallery.reserveDrimeDirectV2(spec, owner, partBytes);
  }
  async controlDrimeDirectV2(id:string,owner:string,command:DirectCommand){
    return this.gallery.controlDrimeDirectV2(id, owner, command);
  }
  async getDrimeUpload(id:string){
    return this.gallery.getDrimeUpload(id);
  }
  async putDrimeUploadPart(id:string,part:number,bytes:ArrayBuffer,sha256:string):Promise<{journal?:ReturnType<typeof publicDrimeJournal>;error?:string}>{
    return this.gallery.putDrimeUploadPart(id, part, bytes, sha256);
  }
  async finishDrimeUpload(id:string,thumbnailBase64?:string):Promise<{journal?:ReturnType<typeof publicDrimeJournal>;error?:string}>{
    return this.gallery.finishDrimeUpload(id, thumbnailBase64);
  }
  async abortDrimeUpload(id:string,guard?:{updatedAt:number;cutoff:number}):Promise<{aborted:boolean}>{
    return this.gallery.abortDrimeUpload(id, guard);
  }
  async cleanupStaleDrimeUploads(){
    return this.gallery.cleanupStaleDrimeUploads();
  }
  async getCachedDrimeReadableMedia(key:string) {
    return this.gallery.getCachedDrimeReadableMedia(key);
  }
  async getDrimeReadableMedia(key:string) {
    return this.gallery.getDrimeReadableMedia(key);
  }
  async getMedia(key: string,kind?:'content'|'preview'|'thumbnail'): Promise<MediaRecord | null> {
    return this.gallery.getMedia(key, kind);
  }
  async updateMedia(record: MediaRecord): Promise<void> {
    return this.gallery.updateMedia(record);
  }
  async deleteMedia(key: string): Promise<void> {
    return this.gallery.deleteMedia(key);
  }
  async trashMediaFast(
    keys: string[],
    trashedAt: string,
    clearFolderOnRestore = false,
  ): Promise<MediaRecord[]> {
    return this.gallery.trashMediaFast(keys, trashedAt, clearFolderOnRestore);
  }
  async trashExactDuplicateCopies(keys:string[],keepKey:string,trashedAt:string):Promise<MediaRecord[]> {
    return this.gallery.trashExactDuplicateCopies(keys, keepKey, trashedAt);
  }
  async moveMedia(keys: string[], folderKey: string | null): Promise<MediaRecord[]> {
    return this.gallery.moveMedia(keys, folderKey);
  }
  async syncDriveBatch(
    account: StoredGoogleAccount,
    rootRemoteId: string,
    runId: string,
    files: DriveSyncFile[],
    auto = false,
  ): Promise<{ folders: number; media: number; updated: number }> {
    return this.gallery.syncDriveBatch(account, rootRemoteId, runId, files, auto);
  }
  async finishDriveSync(
    accountId: string,
    rootRemoteId: string,
    runId: string,
  ): Promise<{ removedMedia: number; removedFolders: number }> {
    return this.gallery.finishDriveSync(accountId, rootRemoteId, runId);
  }
  async registerUploadSession(record: UploadSessionRecord): Promise<void> {
    return this.sessions.registerUploadSession(record);
  }
  async pruneAbandonedAudioUploadSessions(now = Date.now()): Promise<number> {
    return this.audio.pruneAbandonedAudioUploadSessions(now);
  }
  async getUploadSession(key: string): Promise<UploadSessionRecord | null> {
    return this.sessions.getUploadSession(key);
  }
  async getOpfsActiveUpload(sourceKey: string): Promise<UploadSessionRecord | null> {
    return this.sessions.getOpfsActiveUpload(sourceKey);
  }
  async claimOpfsUploadInitialization(sourceKey: string): Promise<string | null> {
    return this.sessions.claimOpfsUploadInitialization(sourceKey);
  }
  async releaseOpfsUploadInitialization(sourceKey: string, token: string): Promise<void> {
    return this.sessions.releaseOpfsUploadInitialization(sourceKey, token);
  }
  async deleteUploadSession(key: string): Promise<void> {
    return this.sessions.deleteUploadSession(key);
  }
  async getOpfsVideo(sourceKey: string): Promise<OpfsVideoRecord | null> {
    return this.sessions.getOpfsVideo(sourceKey);
  }
  async putOpfsVideo(record: OpfsVideoRecord): Promise<void> {
    return this.sessions.putOpfsVideo(record);
  }
  async listOpfsVideos(): Promise<OpfsVideoRecord[]> {
    return this.sessions.listOpfsVideos();
  }
  async canAttemptLogin(key: string): Promise<number> {
    return this.login.canAttemptLogin(key);
  }
  async recordLoginFailure(key: string): Promise<void> {
    return this.login.recordLoginFailure(key);
  }
  async clearLoginFailures(key: string): Promise<void> {
    return this.login.clearLoginFailures(key);
  }
}
