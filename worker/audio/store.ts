import { AUDIO_STORE_PREFIX, AUDIO_REMOTE_PREFIX, AUDIO_UPLOAD_CLEANUP_INTERVAL_MS, isExpiredIncompleteAudioUpload, type AudioRecord } from '../audio-upload-policy';
import { AUDIO_FOLDER_PREFIX, audioFolderNameIndexKey, audioFolderSubtreeKeys, type AudioFolderRecord } from '../audio-folder-policy';
import type { MediaRecord } from '../../src/services/media-types';
import { uploadSessionStorageKey } from '../opfs-session-views';
import type { UploadSessionRecord } from '../contracts/records';
import { MEDIA_PREFIX, UPLOAD_PREFIX, AUDIO_UPLOAD_CLEANUP_NEXT_AT_KEY } from '../storage/keys';
import { StorageOwner } from '../storage/owner';

export class AudioStore extends StorageOwner {
// region audio-catalog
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

// endregion audio-catalog
// region audio-cleanup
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

// endregion audio-cleanup
}
