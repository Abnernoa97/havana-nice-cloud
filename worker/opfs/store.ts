import { type OpfsVideoRecord } from '../opfs-video-api';
import { uploadSessionStorageKey, opfsActiveUploadPointerKey, projectSecondaryUploadWrites, matchesOpfsIndexedSession, projectLatestLegacyOpfsSession, shouldDeleteOpfsActivePointer, opfsVideoStorageKey, projectSortedOpfsVideoRecords, opfsUploadInitializationLeaseKey, isActiveOpfsUploadLease, projectOpfsUploadLease, isOwnedOpfsUploadLease } from '../opfs-session-views';
import { LegacyMediaAbsenceCache } from '../legacy-media-lookup';
import type { UploadSessionRecord } from '../contracts/records';
import { UPLOAD_PREFIX } from '../storage/keys';
import { StorageOwner } from '../storage/owner';

export class SessionStore extends StorageOwner {
// region opfs-cache
  private readonly opfsSessionAbsence = new LegacyMediaAbsenceCache();
// endregion opfs-cache
// region sessions-start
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

// endregion sessions-start
// region sessions-rest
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

// endregion sessions-rest
}
