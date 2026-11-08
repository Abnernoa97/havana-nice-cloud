import { DurableObject } from 'cloudflare:workers';
import { readCloudflareUsage } from './cloudflare-usage';
import { googleQuotaChanged } from './account-quota';
import { DriveRunSnapshotCache } from './drive-run-cache';
import { handleOpfsVideoRequest, type OpfsVideoRecord } from './opfs-video-api';
import { clientHasCurrentCatalogVersion } from '../src/services/catalog-conditional-version';

interface StoredGoogleAccount {
  id: string;
  email: string;
  displayName: string;
  refreshToken: string;
  quotaLimit: number | null;
  quotaUsage: number | null;
  connectedAt: string;
  // Persisted only after Google successfully exchanges a new OAuth consent.
  // Older connected accounts intentionally remain unconfirmed.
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
  // Persisted only after Google successfully exchanges a new OAuth consent.
  // Older connected accounts intentionally remain unconfirmed.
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

interface MediaRecord {
  key: string;
  remoteId: string;
  accountId: string;
  accountEmail: string;
  name: string;
  size: number;
  mimeType: string;
  eventName: string;
  folderKey: string | null;
  uploadedAt: string;
  trashedAt?: string | null;
  driveTrashed?: boolean;
  source?: 'app' | 'google-drive';
  driveParentId?: string | null;
  driveModifiedAt?: string | null;
  driveSyncRunId?: string;
  md5Checksum?: string | null;
  sha256Checksum?: string | null;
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
  // Secondary OPFS uploads never enter the primary media catalog.
  opfsSourceKey?: string;
  opfsOriginalSize?: number;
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
  // Configure in Cloudflare dashboard, never commit token or IDs in source.
  CF_ANALYTICS_TOKEN?: string;
  CF_ANALYTICS_ACCOUNT_ID?: string;
  CF_ANALYTICS_NAMESPACE_ID?: string;
  GOOGLE_ACCOUNTS: DurableObjectNamespace<GoogleAccountStore>;
}

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
const ACCOUNT_PREFIX = 'google:';
const MEDIA_PREFIX = 'media:';
const CATALOG_REVISION_KEY = 'meta:catalog-revision';
const REMOTE_MEDIA_PREFIX = 'remote-media:';
const FOLDER_PREFIX = 'folder:';
const HIDDEN_DRIVE_FOLDER_PREFIX = 'hidden-drive-folder:';
const DRIVE_FOLDER_PARENT_PREFIX = 'drive-folder-parent:';
const AUTO_DRIVE_SYNC_CUTOFF_PREFIX = 'auto-drive-sync-cutoff:';
const UPLOAD_PREFIX = 'upload:';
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

function driveAccountFolderKey(accountId: string) {
  return `gdrive-account:${accountId}`;
}

function driveFolderKey(accountId: string, remoteId: string) {
  return `gdrive-folder:${accountId}:${remoteId}`;
}

function remoteMediaIndexKey(accountId: string, remoteId: string) {
  return `${REMOTE_MEDIA_PREFIX}${accountId}:${remoteId}`;
}

function compareFolderDisplayOrder(a: FolderRecord, b: FolderRecord) {
  const aOrder = Number.isFinite(a.sortOrder) ? (a.sortOrder as number) : null;
  const bOrder = Number.isFinite(b.sortOrder) ? (b.sortOrder as number) : null;

  if (aOrder !== null && bOrder !== null && aOrder !== bOrder) return aOrder - bOrder;
  if (aOrder !== null && bOrder === null) return -1;
  if (aOrder === null && bOrder !== null) return 1;

  return a.name.localeCompare(b.name);
}

export class GoogleAccountStore extends DurableObject<Env> {
  private readonly driveRunCache = new DriveRunSnapshotCache<FolderRecord, MediaRecord>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  // A single Durable Object key allows an inexpensive unchanged response.
  async getCatalogRevision(): Promise<string> {
    return await this.ctx.storage.get<string>(CATALOG_REVISION_KEY) ?? 'legacy';
  }
  private async catalogChanged(): Promise<void> {
    await this.ctx.storage.put(CATALOG_REVISION_KEY, crypto.randomUUID());
  }

  async upsertGoogleAccount(account: StoredGoogleAccount): Promise<void> {
    await this.ctx.storage.put(`${ACCOUNT_PREFIX}${account.id}`, account);
    await this.catalogChanged();
  }

  async listGoogleAccounts(): Promise<PublicGoogleAccount[]> {
    const entries = await this.ctx.storage.list({ prefix: ACCOUNT_PREFIX });

    return Array.from(entries.values())
      .map((value) => value as StoredGoogleAccount)
      .map(({ refreshToken: _refreshToken, ...account }) => account)
      .sort((a, b) => a.email.localeCompare(b.email));
  }

  async listStoredGoogleAccounts(): Promise<StoredGoogleAccount[]> {
    const entries = await this.ctx.storage.list({ prefix: ACCOUNT_PREFIX });

    return Array.from(entries.values())
      .map((value) => value as StoredGoogleAccount)
      .sort((a, b) => a.email.localeCompare(b.email));
  }

  async getStoredGoogleAccount(id: string): Promise<StoredGoogleAccount | null> {
    return await this.ctx.storage.get<StoredGoogleAccount>(`${ACCOUNT_PREFIX}${id}`) ?? null;
  }

  // Folder deletions in this gallery do not delete the Drive folder. Retain
  // Drive IDs so subsequent imports cannot undo the user's organization.
  async markDriveFoldersHidden(folders: FolderRecord[]): Promise<void> {
    this.driveRunCache.clear();
    const updates: Record<string, boolean> = {};
    for (const folder of folders) {
      if (!folder.sourceAccountId || !folder.sourceRemoteId || folder.source !== 'google-drive') continue;
      updates[`${HIDDEN_DRIVE_FOLDER_PREFIX}${folder.sourceAccountId}:${folder.sourceRemoteId}`] = true;
    }
    if (Object.keys(updates).length) {
      await this.ctx.storage.put(updates);
      await this.catalogChanged();
    }
  }

  async getHiddenDriveFolderIds(accountId: string): Promise<Set<string>> {
    const prefix = `${HIDDEN_DRIVE_FOLDER_PREFIX}${accountId}:`;
    const entries = await this.ctx.storage.list({ prefix });
    return new Set([...entries.keys()].map((key) => key.slice(prefix.length)));
  }

  async getAutoDriveSyncCutoff(accountId: string): Promise<string> {
    const key = `${AUTO_DRIVE_SYNC_CUTOFF_PREFIX}${accountId}`;
    const existing = await this.ctx.storage.get<string>(key);
    if (existing) return existing;
    const cutoff = new Date().toISOString();
    await this.ctx.storage.put(key, cutoff);
    return cutoff;
  }

  async registerFolder(record: FolderRecord): Promise<void> {
    this.driveRunCache.clear();
    await this.ctx.storage.put(`${FOLDER_PREFIX}${record.key}`, record);
    await this.catalogChanged();
  }

  async updateFolder(record: FolderRecord): Promise<void> {
    this.driveRunCache.clear();
    await this.ctx.storage.put(`${FOLDER_PREFIX}${record.key}`, record);
    await this.catalogChanged();
  }

  async updateFolders(records: FolderRecord[]): Promise<void> {
    this.driveRunCache.clear();
    if (!records.length) return;
    const writes: Record<string, FolderRecord> = {};
    for (const record of records) {
      writes[`${FOLDER_PREFIX}${record.key}`] = record;
    }
    await this.ctx.storage.put(writes);
    await this.catalogChanged();
  }

  async deleteFolders(keys: string[]): Promise<void> {
    this.driveRunCache.clear();
    const uniqueKeys = [...new Set(keys)].filter(Boolean);
    if (!uniqueKeys.length) return;
    await this.ctx.storage.delete(uniqueKeys.map((key) => `${FOLDER_PREFIX}${key}`));
    await this.catalogChanged();
  }

  async listFolders(): Promise<FolderRecord[]> {
    const entries = await this.ctx.storage.list({ prefix: FOLDER_PREFIX });

    return Array.from(entries.values())
      .map((value) => value as FolderRecord)
      .sort((a, b) => {
        const parentCompare = (a.parentKey ?? '').localeCompare(b.parentKey ?? '');
        return parentCompare || compareFolderDisplayOrder(a, b);
      });
  }

  async registerMedia(record: MediaRecord): Promise<void> {
    this.driveRunCache.clear();
    await this.ctx.storage.put({
      [`${MEDIA_PREFIX}${record.key}`]: record,
      [remoteMediaIndexKey(record.accountId, record.remoteId)]: record.key,
    });
    await this.catalogChanged();
  }

  async getMediaByRemoteId(accountId: string, remoteId: string): Promise<MediaRecord | null> {
    const indexKey = remoteMediaIndexKey(accountId, remoteId);
    const indexedMediaKey = await this.ctx.storage.get<string>(indexKey);

    if (indexedMediaKey) {
      const indexed = await this.ctx.storage.get<MediaRecord>(`${MEDIA_PREFIX}${indexedMediaKey}`);
      if (indexed) return indexed;
      await this.ctx.storage.delete(indexKey);
    }

    // Compatibility path for records created before the remote-id index existed.
    const entries = await this.ctx.storage.list({ prefix: MEDIA_PREFIX });
    for (const value of entries.values()) {
      const record = value as MediaRecord;
      if (record.accountId === accountId && record.remoteId === remoteId) {
        await this.ctx.storage.put(indexKey, record.key);
        return record;
      }
    }

    return null;
  }

  async registerMediaIdempotent(record: MediaRecord): Promise<MediaRecord> {
    const existing = await this.getMediaByRemoteId(record.accountId, record.remoteId);
    if (!existing) {
      await this.registerMedia(record);
      return record;
    }

    const merged: MediaRecord = {
      ...existing,
      name: record.name || existing.name,
      size: record.size || existing.size,
      mimeType: record.mimeType || existing.mimeType,
      eventName: record.eventName || existing.eventName,
      folderKey: record.folderKey ?? existing.folderKey,
      source: existing.source ?? record.source ?? 'app',
      md5Checksum: record.md5Checksum ?? existing.md5Checksum ?? null,
      sha256Checksum: record.sha256Checksum ?? existing.sha256Checksum ?? null,
    };

    await this.registerMedia(merged);
    return merged;
  }

  async listMedia(): Promise<MediaRecord[]> {
    const [mediaEntries, folderEntries] = await Promise.all([
      this.ctx.storage.list({ prefix: MEDIA_PREFIX }),
      this.ctx.storage.list({ prefix: FOLDER_PREFIX }),
    ]);

    const validFolderKeys = new Set(
      Array.from(folderEntries.values()).map((value) => (value as FolderRecord).key),
    );
    const records = Array.from(mediaEntries.values()).map((value) => value as MediaRecord);
    const repairs: Record<string, MediaRecord> = {};

    const visible = records
      .filter((item) => !item.trashedAt)
      .map((item) => {
        // Recover files that were already restored after their logical HAVANA NICE
        // folder had been deleted. Imported Drive folders are excluded here because
        // they can appear page-by-page during an active Drive sync.
        if (
          item.folderKey &&
          !validFolderKeys.has(item.folderKey) &&
          !item.folderKey.startsWith('gdrive-')
        ) {
          const repaired: MediaRecord = {
            ...item,
            folderKey: null,
          };
          repairs[`${MEDIA_PREFIX}${repaired.key}`] = repaired;
          return repaired;
        }

        return item;
      })
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));

    // Durable Object bulk put accepts at most 128 entries. A large group
    // of orphaned album records must never make the entire catalog return 500.
    const repairEntries = Object.entries(repairs);
    for (let index = 0; index < repairEntries.length; index += 100) {
      await this.ctx.storage.put(Object.fromEntries(repairEntries.slice(index, index + 100)));
    }
    if (repairEntries.length) {
      this.driveRunCache.clear();
      await this.catalogChanged();
    }

    return visible;
  }

  async listTrashedMedia(): Promise<MediaRecord[]> {
    const entries = await this.ctx.storage.list({ prefix: MEDIA_PREFIX });

    return Array.from(entries.values())
      .map((value) => value as MediaRecord)
      .filter((item) => Boolean(item.trashedAt))
      .sort((a, b) => (b.trashedAt ?? '').localeCompare(a.trashedAt ?? ''));
  }

  async getMedia(key: string): Promise<MediaRecord | null> {
    return await this.ctx.storage.get<MediaRecord>(`${MEDIA_PREFIX}${key}`) ?? null;
  }

  async updateMedia(record: MediaRecord): Promise<void> {
    this.driveRunCache.clear();
    await this.ctx.storage.put(`${MEDIA_PREFIX}${record.key}`, record);
    await this.catalogChanged();
  }

  async deleteMedia(key: string): Promise<void> {
    this.driveRunCache.clear();
    const storageKey = `${MEDIA_PREFIX}${key}`;
    const record = await this.ctx.storage.get<MediaRecord>(storageKey);

    if (record) {
      await this.ctx.storage.delete([
        storageKey,
        remoteMediaIndexKey(record.accountId, record.remoteId),
      ]);
      await this.catalogChanged();
      return;
    }

    await this.ctx.storage.delete(storageKey);
    await this.catalogChanged();
  }

  async trashMediaFast(
    keys: string[],
    trashedAt: string,
    clearFolderOnRestore = false,
  ): Promise<MediaRecord[]> {
    this.driveRunCache.clear();
    const trashed: MediaRecord[] = [];

    for (const key of [...new Set(keys)].slice(0, 500)) {
      const storageKey = `${MEDIA_PREFIX}${key}`;
      const record = await this.ctx.storage.get<MediaRecord>(storageKey);
      if (!record) continue;

      const updated: MediaRecord = {
        ...record,
        folderKey: clearFolderOnRestore ? null : record.folderKey,
        trashedAt,
        driveTrashed: false,
      };

      await this.ctx.storage.put(storageKey, updated);
      trashed.push(updated);
    }

    if (trashed.length) await this.catalogChanged();
    return trashed;
  }

  async moveMedia(keys: string[], folderKey: string | null): Promise<MediaRecord[]> {
    this.driveRunCache.clear();
    const moved: MediaRecord[] = [];

    for (const key of [...new Set(keys)].slice(0, 500)) {
      const storageKey = `${MEDIA_PREFIX}${key}`;
      const record = await this.ctx.storage.get<MediaRecord>(storageKey);
      if (!record) continue;

      const updated: MediaRecord = {
        ...record,
        folderKey,
      };

      await this.ctx.storage.put(storageKey, updated);
      moved.push(updated);
    }

    if (moved.length) await this.catalogChanged();
    return moved;
  }

  async syncDriveBatch(
    account: StoredGoogleAccount,
    rootRemoteId: string,
    runId: string,
    files: DriveSyncFile[],
    auto = false,
  ): Promise<{ folders: number; media: number; updated: number }> {
    const now = new Date().toISOString();
    const accountFolderKey = driveAccountFolderKey(account.id);
    const [hiddenFolderIds, autoCutoff] = await Promise.all([
      this.getHiddenDriveFolderIds(account.id),
      auto ? this.getAutoDriveSyncCutoff(account.id) : Promise.resolve(null),
    ]);
    const allowAutoImport = (file: DriveSyncFile) => (
      !autoCutoff || Boolean(file.createdTime && file.createdTime > autoCutoff)
    );
    // Each 40-file Drive page used to read ALL folders and ALL media again.
    // Reuse an in-memory snapshot only for the same account and runId. Any
    // eviction, timeout, edit or competing sync causes a safe fresh SQL read.
    const snapshot = await this.driveRunCache.getOrLoad(account.id, runId, async () => {
      const [folderEntries, mediaEntries] = await Promise.all([
        this.ctx.storage.list({ prefix: FOLDER_PREFIX }),
        this.ctx.storage.list({ prefix: MEDIA_PREFIX }),
      ]);
      const foldersByKey = new Map<string, FolderRecord>();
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
    const accountFolder: FolderRecord = {
      key: accountFolderKey,
      name: `Google Drive · ${account.displayName || account.email}`,
      parentKey: previousAccountFolder?.manualParent
        ? previousAccountFolder.parentKey
        : null,
      createdAt: previousAccountFolder?.createdAt ?? account.connectedAt ?? now,
      sortOrder: previousAccountFolder?.sortOrder,
      manualParent: previousAccountFolder?.manualParent,
      source: 'google-drive',
      sourceAccountId: account.id,
      sourceRemoteId: rootRemoteId,
      driveSyncRunId: runId,
    };
    // An imported Drive root intentionally removed in HAVANA NICE CLOUD
    // must not reappear just because background sync runs again.
    const allowAccountRoot = !hiddenFolderIds.has(rootRemoteId) &&
      (!auto || Boolean(previousAccountFolder));
    let wroteRoot = false;
    if (allowAccountRoot && JSON.stringify(previousAccountFolder) !== JSON.stringify(accountFolder)) {
      try {
        await this.ctx.storage.put(`${FOLDER_PREFIX}${accountFolderKey}`, accountFolder);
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

    for (const file of files) {
      if (!file.id || !file.mimeType) continue;

      const parentRemoteId = file.parents?.[0] ?? rootRemoteId;
      const parentKey =
        parentRemoteId === rootRemoteId
          ? accountFolderKey
          : driveFolderKey(account.id, parentRemoteId);

      if (file.mimeType === 'application/vnd.google-apps.folder') {
        // Preserve the actual Drive parent relationship even for a hidden
        // folder. Final reconciliation resolves out-of-order page results.
        pendingWrites[`${DRIVE_FOLDER_PARENT_PREFIX}${account.id}:${file.id}`] = parentRemoteId;
        if (hiddenFolderIds.has(file.id) || hiddenFolderIds.has(parentRemoteId)) {
          hiddenFolderIds.add(file.id);
          continue;
        }

        const recordKey = driveFolderKey(account.id, file.id);
        const existingFolder = existingFoldersByKey.get(recordKey);
        if (auto && !existingFolder && !allowAutoImport(file)) continue;
        if (auto && !existingFolder && !existingFoldersByKey.has(parentKey)) continue;
        const record: FolderRecord = {
          key: recordKey,
          name: file.name?.trim() || 'Carpeta',
          parentKey: existingFolder?.manualParent
            ? existingFolder.parentKey
            : parentKey,
          createdAt: existingFolder?.createdAt ?? file.createdTime ?? file.modifiedTime ?? now,
          sortOrder: existingFolder?.sortOrder,
          manualParent: existingFolder?.manualParent,
          source: 'google-drive',
          sourceAccountId: account.id,
          sourceRemoteId: file.id,
          driveSyncRunId: runId,
        };

        pendingWrites[`${FOLDER_PREFIX}${record.key}`] = record;
        existingFoldersByKey.set(record.key, record);
        folderCount += 1;
        continue;
      }

      if (!file.mimeType.startsWith('image/') && !file.mimeType.startsWith('video/')) {
        continue;
      }

      const existing = existingByRemote.get(file.id);
      const oldRemoteParentId = existing?.driveParentId ?? rootRemoteId;
      const oldDriveFolderKey = oldRemoteParentId === rootRemoteId
        ? accountFolderKey
        : driveFolderKey(account.id, oldRemoteParentId);
      const manuallyPlaced = Boolean(
        existing && existing.source === 'google-drive' &&
        existing.folderKey !== oldDriveFolderKey,
      );
      // A photo explicitly moved to a different HAVANA NICE CLOUD album
      // stays there even if its physical Drive parent is now hidden.
      if (hiddenFolderIds.has(parentRemoteId) && !manuallyPlaced) continue;
      if (auto && !existing) {
        // The pre-existing catalog is the source of truth for old files.
        // Only newly created Drive files in already visible folders may be
        // automatically imported; old discarded folders stay discarded.
        if (!allowAutoImport(file) || !existingFoldersByKey.has(parentKey)) continue;
      }
      const size = Number(file.size ?? 0);
      const safeSize = Number.isFinite(size) && size >= 0 ? size : 0;

      if (existing) {
        const imported = existing.source === 'google-drive';
        const updated: MediaRecord = {
          ...existing,
          name: file.name?.trim() || existing.name,
          size: safeSize || existing.size,
          mimeType: file.mimeType,
          // A Drive move may change the physical parent, but never overwrite
          // a folder choice the user made inside HAVANA NICE CLOUD.
          folderKey: imported && !manuallyPlaced ? parentKey : existing.folderKey,
          source: existing.source ?? 'app',
          driveParentId: parentRemoteId,
          driveModifiedAt: file.modifiedTime ?? existing.driveModifiedAt ?? null,
          driveSyncRunId: runId,
          md5Checksum: file.md5Checksum ?? existing.md5Checksum ?? null,
          sha256Checksum: file.sha256Checksum ?? existing.sha256Checksum ?? null,
        };

        pendingWrites[`${MEDIA_PREFIX}${updated.key}`] = updated;
        existingByRemote.set(file.id, updated);
        updatedCount += 1;
        continue;
      }

      const record: MediaRecord = {
        key: crypto.randomUUID(),
        remoteId: file.id,
        accountId: account.id,
        accountEmail: account.email,
        name: file.name?.trim() || 'Archivo',
        size: safeSize,
        mimeType: file.mimeType,
        eventName: 'Google Drive',
        folderKey: parentKey,
        uploadedAt: file.createdTime || file.modifiedTime || now,
        source: 'google-drive',
        driveParentId: parentRemoteId,
        driveModifiedAt: file.modifiedTime ?? null,
        driveSyncRunId: runId,
        md5Checksum: file.md5Checksum ?? null,
        sha256Checksum: file.sha256Checksum ?? null,
      };

      pendingWrites[`${MEDIA_PREFIX}${record.key}`] = record;
      existingByRemote.set(file.id, record);
      mediaCount += 1;
    }

    const wroteEntries = Object.keys(pendingWrites).length > 0;
    try {
      if (wroteEntries) await this.ctx.storage.put(pendingWrites);
      // Keep ETag correct for actual per-page catalog changes. A no-op page
      // no longer invalidates the whole gallery on both phones.
      if (wroteRoot || wroteEntries) await this.catalogChanged();
    } catch (error) {
      // Snapshot may contain unsaved in-memory mutations. Never reuse it.
      this.driveRunCache.clear();
      throw error;
    }
    return {
      folders: folderCount,
      media: mediaCount,
      updated: updatedCount,
    };
  }

  async finishDriveSync(
    accountId: string,
    rootRemoteId: string,
    runId: string,
  ): Promise<{ removedMedia: number; removedFolders: number }> {
    // The final reconciliation MUST use current SQL state, never a page cache.
    this.driveRunCache.clear();
    let removedMedia = 0;
    let removedFolders = 0;

    // Resolve hidden subtree descendants even if Drive returned a child
    // BEFORE its parent on earlier pages. Never expose those remote files.
    const hiddenIds = await this.getHiddenDriveFolderIds(accountId);
    const parentPrefix = `${DRIVE_FOLDER_PARENT_PREFIX}${accountId}:`;
    const remoteParentEntries = await this.ctx.storage.list({ prefix: parentPrefix });
    let foundDescendants = true;
    while (foundDescendants) {
      foundDescendants = false;
      for (const [key, value] of remoteParentEntries.entries()) {
        const remoteFolderId = key.slice(parentPrefix.length);
        if (typeof value === 'string' && hiddenIds.has(value) && !hiddenIds.has(remoteFolderId)) {
          hiddenIds.add(remoteFolderId);
          foundDescendants = true;
        }
      }
    }
    const newHidden: Record<string, boolean> = {};
    for (const remoteFolderId of hiddenIds) {
      newHidden[`${HIDDEN_DRIVE_FOLDER_PREFIX}${accountId}:${remoteFolderId}`] = true;
    }
    if (Object.keys(newHidden).length) await this.ctx.storage.put(newHidden);

    const mediaEntries = await this.ctx.storage.list({ prefix: MEDIA_PREFIX });
    for (const [storageKey, value] of mediaEntries.entries()) {
      const record = value as MediaRecord;
      if (
        record.accountId === accountId &&
        record.source === 'google-drive' &&
        !record.trashedAt &&
        Boolean(record.driveParentId && hiddenIds.has(record.driveParentId)) &&
        record.folderKey === (
          record.driveParentId === rootRemoteId
            ? driveAccountFolderKey(accountId)
            : driveFolderKey(accountId, record.driveParentId ?? '')
        )
      ) {
        await this.deleteMedia(record.key);
        removedMedia += 1;
        continue;
      }
      if (
        record.accountId === accountId &&
        record.source === 'google-drive' &&
        !record.trashedAt &&
        record.driveSyncRunId !== runId
      ) {
        await this.ctx.storage.delete(storageKey);
        removedMedia += 1;
      }
    }

    const folderEntries = await this.ctx.storage.list({ prefix: FOLDER_PREFIX });
    for (const [storageKey, value] of folderEntries.entries()) {
      const record = value as FolderRecord;
      if (
        record.source === 'google-drive' &&
        record.sourceAccountId === accountId &&
        (Boolean(record.sourceRemoteId && hiddenIds.has(record.sourceRemoteId)) ||
          (record.sourceRemoteId !== rootRemoteId && record.driveSyncRunId !== runId))
      ) {
        await this.ctx.storage.delete(storageKey);
        removedFolders += 1;
      }
    }

    const account = await this.getStoredGoogleAccount(accountId);
    if (account) {
      await this.upsertGoogleAccount({
        ...account,
        rootRemoteId,
        lastSyncAt: new Date().toISOString(),
      });
    }

    if (removedMedia || removedFolders) await this.catalogChanged();
    return { removedMedia, removedFolders };
  }

  async registerUploadSession(record: UploadSessionRecord): Promise<void> {
    if (record.opfsSourceKey) {
      // A secondary upload's source identity survives a lost browser reply.
      // This OPFS pointer is stored only in the separate secondary DO instance.
      await this.ctx.storage.put({
        [`${UPLOAD_PREFIX}${record.key}`]: record,
        ['opfs-upload-active:' + record.opfsSourceKey]: record.key,
      });
    } else {
      await this.ctx.storage.put(`${UPLOAD_PREFIX}${record.key}`, record);
    }
  }

  async getUploadSession(key: string): Promise<UploadSessionRecord | null> {
    return await this.ctx.storage.get<UploadSessionRecord>(`${UPLOAD_PREFIX}${key}`) ?? null;
  }

  async getOpfsActiveUpload(sourceKey: string): Promise<UploadSessionRecord | null> {
    const pointer = 'opfs-upload-active:' + sourceKey;
    const uploadKey = await this.ctx.storage.get<string>(pointer);
    if (uploadKey) {
      const upload = await this.getUploadSession(uploadKey);
      if (upload?.opfsSourceKey === sourceKey) return upload;
    }
    // Recovery for sessions created before the active-index migration.
    // Read-only scan of THIS secondary DO's upload records, not primary Drive.
    const sessions = await this.ctx.storage.list<UploadSessionRecord>({ prefix: UPLOAD_PREFIX });
    const previous = [...sessions.values()]
      .filter(upload => upload.opfsSourceKey === sourceKey)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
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
    const key = 'opfs-upload-init:' + sourceKey;
    return this.ctx.storage.transaction(async tx => {
      const existing = await tx.get<{ token: string; expiresAt: number }>(key);
      if (existing && existing.expiresAt > Date.now()) return null;
      const token = crypto.randomUUID();
      await tx.put(key, { token, expiresAt: Date.now() + 180_000 });
      return token;
    });
  }

  async releaseOpfsUploadInitialization(sourceKey: string, token: string): Promise<void> {
    const key = 'opfs-upload-init:' + sourceKey;
    await this.ctx.storage.transaction(async tx => {
      const existing = await tx.get<{ token: string; expiresAt: number }>(key);
      if (existing?.token === token) await tx.delete(key);
    });
  }

  async deleteUploadSession(key: string): Promise<void> {
    const record = await this.getUploadSession(key);
    if (record?.opfsSourceKey) {
      const pointer = 'opfs-upload-active:' + record.opfsSourceKey;
      const current = await this.ctx.storage.get<string>(pointer);
      if (current === key) await this.ctx.storage.delete(pointer);
    }
    await this.ctx.storage.delete(`${UPLOAD_PREFIX}${key}`);
  }

  // Stored ONLY in the secondary GoogleAccountStore Durable Object instance.
  async getOpfsVideo(sourceKey: string): Promise<OpfsVideoRecord | null> {
    return await this.ctx.storage.get<OpfsVideoRecord>('opfs-video:' + sourceKey) ?? null;
  }

  async putOpfsVideo(record: OpfsVideoRecord): Promise<void> {
    await this.ctx.storage.put('opfs-video:' + record.sourceKey, record);
  }

  async listOpfsVideos(): Promise<OpfsVideoRecord[]> {
    const records = await this.ctx.storage.list<OpfsVideoRecord>({ prefix: 'opfs-video:' });
    return [...records.values()].sort((a, b) => b.storedAt.localeCompare(a.storedAt));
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

async function initiateDriveUpload(
  accessToken: string,
  fileName: string,
  mimeType: string,
  size: number,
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
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(remoteId)}?fields=id,name,size,mimeType,modifiedTime,md5Checksum,sha256Checksum&supportsAllDrives=true`,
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
    modifiedTime?: string;
    md5Checksum?: string;
    sha256Checksum?: string;
  }>;
}


export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    const accessPassword = getAppAccessPassword(env);
    const authenticated = await isAuthenticated(request, env);

    if (url.pathname === '/api/health') {
      return json({ ok: true, service: 'havana-nice-cloud', catalogProtocol: 'etag-v1' });
    }

    if (url.pathname === '/api/auth/status') {
      const headers = new Headers();

      // If this device is already authenticated, silently renew the trusted
      // session for one year so the installed Android app opens directly.
      if (authenticated && accessPassword) {
        headers.append('set-cookie', await createSessionCookie(accessPassword));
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

    if (url.pathname === '/api/admin/cloudflare-usage' && request.method === 'GET') {
      // Never return account IDs, namespace IDs or the API token to the browser.
      // Auth happens above; this endpoint never calls our Durable Object.
      const usage = await readCloudflareUsage(env);
      return json(usage, {
        headers: {
          'cache-control': 'private, no-store, max-age=0',
          'x-content-type-options': 'nosniff',
        },
      });
    }

    if (url.pathname === '/api/bootstrap' && request.method === 'GET') {
      const store = googleStore(env);
      let etag = '';
      // Fetch in stages so a Durable Object failure identifies its specific
      // read without exposing account names, tokens, paths or original files.
      let stage = 'accounts';
      let accounts: PublicGoogleAccount[];
      let folders: FolderRecord[];
      let items: MediaRecord[];
      try {
        const revision = await store.getCatalogRevision();
        etag = '"hn-catalog-' + revision + '"';
        if (clientHasCurrentCatalogVersion(request.headers, etag)) {
          return new Response(null, { status: 304, headers: { etag, 'cache-control': 'no-store' } });
        }
        accounts = await store.listGoogleAccounts();
        stage = 'folders';
        folders = await store.listFolders();
        stage = 'media';
        items = await store.listMedia();
        // Catalog reads occur across several awaited storage operations.
        // Do not label a mixed-revision result as a complete verified snapshot.
        if (await store.getCatalogRevision() !== revision) {
          return json({error: 'bootstrap_catalog_changed_during_read'}, {status: 503});
        }
      } catch (error) {
        console.error('bootstrap storage read failed', stage, error);
        // Do not expose storage exception messages: they can contain internal
        // details. Only return stable, allowlisted operational categories.
        const cause = error && typeof error === 'object' && 'cause' in error
          ? (error as { cause?: unknown }).cause : null;
        const message = [error, cause]
          .map(value => value instanceof Error ? value.message : String(value ?? ''))
          .join(' ').toLowerCase();
        const overloaded = Boolean(error && typeof error === 'object' &&
          'overloaded' in error && (error as { overloaded?: unknown }).overloaded);
        const reason =
          /free tier|daily.*limit|exceeded.*limit|quota|row.read.limit|row.write.limit|too many rows/i.test(message)
            ? 'daily_quota'
            : overloaded || /overloaded|too much load|too many concurrent|back off/i.test(message)
              ? 'overloaded'
              : /sqlite_full|database or disk is full/i.test(message)
                ? 'storage_full'
                : 'storage_error';
        return json(
          { error: 'bootstrap_storage_read_failed', stage, reason },
          { status: 503 },
        );
      }

      return json({
        google: {
          configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
          callback: `${url.origin}/api/oauth/google/callback`,
          scope: DRIVE_SCOPE,
        },
        accounts,
        folders,
        items,
        // This attestation is not a replacement for authentication. It only
        // certifies that all list calls completed at a stable catalog revision.
        catalogIntegrity: {
          consistent: true,
          revision: etag.slice('"hn-catalog-'.length, -1),
          accounts: accounts.length,
          folders: folders.length,
          items: items.length,
        },
      }, {
        headers: {
          'cache-control': 'private, no-cache',
          etag,
        },
      });
    }

    // OPFS secondary Google Drive: physically separate Durable Object namespace key.
    // Never add this account to the primary gallery account list or catalog.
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

        const name = body?.name?.trim();
        const parentKey = body?.parentKey?.trim() || null;

        if (!name) {
          return json({ error: 'folder_name_required' }, { status: 400 });
        }

        if (parentKey) {
          const folders = await store.listFolders();
          if (!folders.some((folder) => folder.key === parentKey)) {
            return json({ error: 'parent_folder_not_found' }, { status: 400 });
          }
        }

        const siblingOrders = (await store.listFolders())
          .filter((folder) => folder.parentKey === parentKey)
          .map((folder) => folder.sortOrder)
          .filter((value): value is number => Number.isFinite(value));

        const record: FolderRecord = {
          key: crypto.randomUUID(),
          name,
          parentKey,
          createdAt: new Date().toISOString(),
          sortOrder: siblingOrders.length ? Math.max(...siblingOrders) + 1 : undefined,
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

      const hasName = typeof body?.name === 'string';
      const name = hasName ? (body?.name as string).trim() : existing.name;
      if (!name) {
        return json({ error: 'folder_name_required' }, { status: 400 });
      }

      const hasParentKey = body !== null && Object.prototype.hasOwnProperty.call(body, 'parentKey');
      const parentKey = hasParentKey
        ? (typeof body?.parentKey === 'string' ? body.parentKey.trim() || null : null)
        : existing.parentKey;

      if (parentKey === key) {
        return json({ error: 'folder_cycle_not_allowed' }, { status: 400 });
      }

      if (parentKey) {
        let cursor = folders.find((folder) => folder.key === parentKey);
        if (!cursor) {
          return json({ error: 'parent_folder_not_found' }, { status: 400 });
        }

        const visited = new Set<string>();
        while (cursor) {
          if (cursor.key === key) {
            return json({ error: 'folder_cycle_not_allowed' }, { status: 400 });
          }
          if (visited.has(cursor.key)) break;
          visited.add(cursor.key);
          cursor = cursor.parentKey
            ? folders.find((folder) => folder.key === cursor?.parentKey)
            : undefined;
        }
      }

      const parentChanged = hasParentKey && parentKey !== existing.parentKey;
      let updated: FolderRecord = {
        ...existing,
        name,
        parentKey,
        manualParent: parentChanged ? true : existing.manualParent,
      };

      if (parentChanged) {
        const targetSiblings = folders
          .filter((folder) => folder.key !== key && folder.parentKey === parentKey)
          .sort(compareFolderDisplayOrder)
          .map((folder, index) => ({ ...folder, sortOrder: index }));

        updated = {
          ...updated,
          sortOrder: targetSiblings.length,
        };

        await store.updateFolders([...targetSiblings, updated]);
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

      const parentKey = typeof body?.parentKey === 'string'
        ? body.parentKey.trim() || null
        : null;
      const orderedKeys = Array.isArray(body?.orderedKeys)
        ? body.orderedKeys.filter((key): key is string => typeof key === 'string' && key.trim().length > 0)
        : [];

      const store = googleStore(env);
      const folders = await store.listFolders();
      const siblings = folders.filter((folder) => folder.parentKey === parentKey);
      const siblingKeys = new Set(siblings.map((folder) => folder.key));
      const uniqueOrderedKeys = [...new Set(orderedKeys)];

      if (
        uniqueOrderedKeys.length !== siblings.length ||
        uniqueOrderedKeys.some((key) => !siblingKeys.has(key))
      ) {
        return json({ error: 'invalid_folder_order' }, { status: 400 });
      }

      const byKey = new Map(siblings.map((folder) => [folder.key, folder]));
      const updated = uniqueOrderedKeys.map((key, index) => ({
        ...(byKey.get(key) as FolderRecord),
        sortOrder: index,
      }));

      await store.updateFolders(updated);
      return json({ folders: updated });
    }

    if (url.pathname === '/api/folders/group' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        sourceKey?: unknown;
        targetKey?: unknown;
        orderedKeys?: unknown;
      } | null;

      const sourceKey = typeof body?.sourceKey === 'string' ? body.sourceKey.trim() : '';
      const targetKey = typeof body?.targetKey === 'string' ? body.targetKey.trim() : '';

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

      const parentKey = source.parentKey;
      const siblingPool = folders.filter((folder) => folder.parentKey === parentKey);
      const requestedOrder = Array.isArray(body?.orderedKeys)
        ? [...new Set(body.orderedKeys.filter(
            (key): key is string => typeof key === 'string' && key.trim().length > 0,
          ))]
        : [];
      const siblingKeys = new Set(siblingPool.map((folder) => folder.key));
      const useRequestedOrder = requestedOrder.length === siblingPool.length
        && requestedOrder.every((key) => siblingKeys.has(key));
      const byKey = new Map(siblingPool.map((folder) => [folder.key, folder]));
      const siblings = useRequestedOrder
        ? requestedOrder.map((key) => byKey.get(key) as FolderRecord)
        : siblingPool.sort(compareFolderDisplayOrder);

      const sourceIndex = siblings.findIndex((folder) => folder.key === sourceKey);
      const targetIndex = siblings.findIndex((folder) => folder.key === targetKey);
      const insertIndex = Math.min(sourceIndex, targetIndex);

      const wrapper: FolderRecord = {
        key: crypto.randomUUID(),
        name: 'Nueva carpeta',
        parentKey,
        createdAt: new Date().toISOString(),
        sortOrder: insertIndex,
      };

      const topLevelOrder = siblings
        .filter((folder) => folder.key !== sourceKey && folder.key !== targetKey);
      topLevelOrder.splice(insertIndex, 0, wrapper);

      const normalizedTopLevel = topLevelOrder.map((folder, index) => ({
        ...folder,
        sortOrder: index,
      }));

      const sourceUpdated: FolderRecord = {
        ...source,
        parentKey: wrapper.key,
        sortOrder: 0,
        manualParent: true,
      };
      const targetUpdated: FolderRecord = {
        ...target,
        parentKey: wrapper.key,
        sortOrder: 1,
        manualParent: true,
      };

      await store.updateFolders([
        ...normalizedTopLevel,
        sourceUpdated,
        targetUpdated,
      ]);

      const storedWrapper = normalizedTopLevel.find((folder) => folder.key === wrapper.key) ?? wrapper;

      return json({
        folder: storedWrapper,
        children: [sourceUpdated, targetUpdated],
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

      const media = await store.listMedia();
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
      const body = await request.json().catch(() => null) as { keys?: unknown } | null;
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
      const trashed = await googleStore(env).trashMediaFast(keys, new Date().toISOString());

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
      const folders = await store.listFolders();
      const validFolderKeys = new Set(folders.map((folder) => folder.key));

      const restoreFolderKey = (media: MediaRecord) => (
        media.folderKey && validFolderKeys.has(media.folderKey)
          ? media.folderKey
          : null
      );

      for (const key of keys) {
        const media = await store.getMedia(key);
        if (!media) {
          failed.push({ key, error: 'media_not_found' });
          continue;
        }

        if (!media.trashedAt) {
          const targetFolderKey = restoreFolderKey(media);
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
            folderKey: restoreFolderKey(media),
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
            folderKey: restoreFolderKey(media),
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

          await store.upsertGoogleAccount({
            ...account,
            quotaLimit: Number.isFinite(quotaLimit) ? quotaLimit : null,
            quotaUsage: Number.isFinite(quotaUsage) ? quotaUsage : null,
          });
        } catch (error) {
          console.error('Quota refresh after trash delete failed', accountId, error);
        }
      }

      return json({ deletedKeys, failed });
    }

    if (url.pathname === '/api/media/duplicates' && request.method === 'GET') {
      const store = googleStore(env);
      let items = (await store.listMedia()).filter((item) => !item.trashedAt);

      // Older records predate checksum capture. Enrich a small batch per request so
      // analysis stays responsive and never blocks normal gallery work.
      const missing = items
        .filter((item) => !item.sha256Checksum && !item.md5Checksum)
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
                  await store.updateMedia(updated);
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
        items = (await store.listMedia()).filter((item) => !item.trashedAt);
      }

      // Use BOTH verified Drive digests, not SHA-256 OR MD5. A record
      // containing both hashes can bridge SHA-only and MD5-only copies.
      // Never use filenames/sizes alone as evidence of exact duplication.
      const fingerprinted = items.filter((item) =>
        item.size > 0 && Boolean(item.sha256Checksum || item.md5Checksum),
      );
      const parent = fingerprinted.map((_, index) => index);
      const findRoot = (index: number): number => {
        let root = index;
        while (parent[root] !== root) root = parent[root];
        while (index !== root) {
          const next = parent[index];
          parent[index] = root;
          index = next;
        }
        return root;
      };
      const sharedDigest = new Map<string, number>();
      fingerprinted.forEach((item, index) => {
        const hashes = [
          item.sha256Checksum ? `sha256:${item.sha256Checksum.trim().toLowerCase()}` : null,
          item.md5Checksum ? `md5:${item.md5Checksum.trim().toLowerCase()}` : null,
        ].filter((hash): hash is string => Boolean(hash));
        for (const hash of hashes) {
          const signature = `${item.size}:${hash}`;
          const previouslySeen = sharedDigest.get(signature);
          if (previouslySeen === undefined) {
            sharedDigest.set(signature, index);
          } else {
            parent[findRoot(index)] = findRoot(previouslySeen);
          }
        }
      });

      const groupsByRoot = new Map<number, MediaRecord[]>();
      fingerprinted.forEach((item, index) => {
        const root = findRoot(index);
        const group = groupsByRoot.get(root) ?? [];
        group.push(item);
        groupsByRoot.set(root, group);
      });

      const groups = Array.from(groupsByRoot.values())
        .filter((group) => group.length > 1)
        .map((group) => {
          const sorted = [...group].sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));
          // Stable group IDs preserve the selected copy across repeated scans.
          const strongestHash = sorted
            .map((item) => item.sha256Checksum?.trim().toLowerCase())
            .find((hash) => Boolean(hash));
          const checksum = strongestHash
            ? `sha256:${strongestHash}`
            : `md5:${sorted[0].md5Checksum?.trim().toLowerCase() ?? ''}`;
          const totalBytes = sorted.reduce((sum, item) => sum + item.size, 0);
          const keepBytes = sorted.reduce((largest, item) => Math.max(largest, item.size), 0);

          return {
            id: checksum,
            kind: 'exact' as const,
            count: sorted.length,
            reclaimableBytes: Math.max(0, totalBytes - keepBytes),
            items: sorted.map((item) => ({
              key: item.key,
              remoteId: item.remoteId,
              accountId: item.accountId,
              accountEmail: item.accountEmail,
              name: item.name,
              size: item.size,
              mimeType: item.mimeType,
              folderKey: item.folderKey,
              uploadedAt: item.uploadedAt,
            })),
          };
        })
        .sort((a, b) => b.reclaimableBytes - a.reclaimableBytes);

      const remaining = items.filter(
        (item) => !item.sha256Checksum && !item.md5Checksum,
      ).length;

      return json({
        engine: 'google-drive-checksum',
        groups,
        enriched,
        remaining,
        checked: items.length - remaining,
        total: items.length,
        duplicateFiles: groups.reduce((sum, group) => sum + group.count, 0),
        reclaimableBytes: groups.reduce((sum, group) => sum + group.reclaimableBytes, 0),
      });
    }

    if (url.pathname === '/api/media/duplicates' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        files?: Array<{
          name?: unknown;
          size?: unknown;
          type?: unknown;
        }>;
      } | null;

      const files = Array.isArray(body?.files)
        ? body.files.slice(0, 500).map((file, index) => ({
            index,
            name: typeof file?.name === 'string' ? file.name.trim() : '',
            size: Number(file?.size ?? 0),
            type: typeof file?.type === 'string' && file.type.trim()
              ? file.type.trim()
              : 'application/octet-stream',
          }))
        : [];

      if (
        !files.length ||
        files.some((file) => !file.name || !Number.isFinite(file.size) || file.size <= 0)
      ) {
        return json({ error: 'invalid_duplicate_check' }, { status: 400 });
      }

      const normalizeName = (value: string) => value.trim().normalize('NFC').toLocaleLowerCase();
      const signature = (name: string, size: number, type: string) =>
        `${normalizeName(name)}\u0000${size}\u0000${type.toLocaleLowerCase()}`;

      const existing = (await googleStore(env).listMedia())
        .filter((item) => !item.trashedAt);

      const bySignature = new Map<string, MediaRecord>();
      existing.forEach((item) => {
        const key = signature(item.name, item.size, item.mimeType || 'application/octet-stream');
        if (!bySignature.has(key)) bySignature.set(key, item);
      });

      const seenBatch = new Map<string, number>();
      const duplicates: Array<{
        index: number;
        source: 'cloud' | 'batch';
        existingKey?: string;
        existingName?: string;
        existingFolderKey?: string | null;
        duplicateOfIndex?: number;
      }> = [];

      files.forEach((file) => {
        const key = signature(file.name, file.size, file.type);
        const existingItem = bySignature.get(key);

        if (existingItem) {
          duplicates.push({
            index: file.index,
            source: 'cloud',
            existingKey: existingItem.key,
            existingName: existingItem.name,
            existingFolderKey: existingItem.folderKey ?? null,
          });
          return;
        }

        const earlierIndex = seenBatch.get(key);
        if (earlierIndex !== undefined) {
          duplicates.push({
            index: file.index,
            source: 'batch',
            duplicateOfIndex: earlierIndex,
          });
          return;
        }

        seenBatch.set(key, file.index);
      });

      return json({
        duplicates,
        checked: files.length,
      });
    }

    if (url.pathname === '/api/media/group' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        keys?: unknown;
        targetKey?: unknown;
      } | null;

      const keys = Array.isArray(body?.keys)
        ? [...new Set(body.keys.filter(
            (key): key is string => typeof key === 'string' && key.trim().length > 0,
          ))]
        : [];
      const targetKey = typeof body?.targetKey === 'string' ? body.targetKey.trim() : '';

      if (!keys.length || keys.length > 500 || !targetKey || keys.includes(targetKey)) {
        return json({ error: 'invalid_media_group' }, { status: 400 });
      }

      const store = googleStore(env);
      const sourceItems = (await Promise.all(keys.map((key) => store.getMedia(key))))
        .filter((item): item is MediaRecord => Boolean(item && !item.trashedAt));
      const target = await store.getMedia(targetKey);

      if (sourceItems.length !== keys.length || !target || target.trashedAt) {
        return json({ error: 'media_not_found' }, { status: 404 });
      }

      const parentKey = target.folderKey ?? null;
      if (sourceItems.some((item) => (item.folderKey ?? null) !== parentKey)) {
        return json({ error: 'media_must_share_parent' }, { status: 409 });
      }

      const folders = await store.listFolders();
      const siblingOrders = folders
        .filter((folder) => folder.parentKey === parentKey)
        .map((folder) => folder.sortOrder)
        .filter((value): value is number => Number.isFinite(value));

      const folder: FolderRecord = {
        key: crypto.randomUUID(),
        name: 'Nueva carpeta',
        parentKey,
        createdAt: new Date().toISOString(),
        sortOrder: siblingOrders.length ? Math.max(...siblingOrders) + 1 : undefined,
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

      const keys = Array.isArray(body?.keys)
        ? body.keys.filter((key): key is string => typeof key === 'string' && key.trim().length > 0)
        : [];
      const folderKey =
        body?.folderKey === null || body?.folderKey === undefined
          ? null
          : typeof body.folderKey === 'string'
            ? body.folderKey.trim() || null
            : null;

      if (!keys.length || keys.length > 500) {
        return json({ error: 'invalid_media_selection' }, { status: 400 });
      }

      const store = googleStore(env);

      if (folderKey) {
        const folders = await store.listFolders();
        if (!folders.some((folder) => folder.key === folderKey)) {
          return json({ error: 'folder_not_found' }, { status: 400 });
        }
      }

      const items = await store.moveMedia(keys, folderKey);

      if (!items.length) {
        return json({ error: 'media_not_found' }, { status: 404 });
      }

      return json({ items });
    }

    if (url.pathname === '/api/media') {
      return json({
        items: await googleStore(env).listMedia(),
      });
    }

    const mediaContentMatch = url.pathname.match(/^\/api\/media\/([^/]+)\/content$/);
    if (mediaContentMatch && request.method === 'GET') {
      const mediaKey = decodeURIComponent(mediaContentMatch[1]);
      const store = googleStore(env);

      // Unlike a decoding error, a failing Durable Object lookup must not
      // become an unexplained 500 in Android Media3. Return a safe 503 while
      // retaining the verified offline library and existing source records.
      let media: MediaRecord | null;
      let account: StoredGoogleAccount | null;
      try {
        media = await store.getMedia(mediaKey);
        if (!media) return json({ error: 'media_not_found' }, { status: 404 });
        account = await store.getStoredGoogleAccount(media.accountId);
        if (!account) return json({ error: 'storage_account_not_found' }, { status: 404 });
      } catch (error) {
        console.error('Media source Durable Object lookup failed', error);
        const message = error instanceof Error ? error.message.toLowerCase() : '';
        const quota = /free tier|daily.*limit|exceeded.*limit|quota|row.read.limit|row.write.limit/i.test(message);
        const reason = quota ? 'daily_quota' : 'storage_unavailable';
        const now = new Date();
        const utcReset = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
        const retrySeconds = Math.max(60, Math.ceil((utcReset - Date.now()) / 1000));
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
        headers.set(
          'content-type',
          media.mimeType || driveResponse.headers.get('content-type') || 'application/octet-stream',
        );
        headers.set('cache-control', 'private, max-age=3600, no-transform');
        headers.set('accept-ranges', driveResponse.headers.get('accept-ranges') || 'bytes');

        if (url.searchParams.get('download') === '1') {
          const safeName = media.name.replace(/[\r\n"]/g, '_');
          headers.set('content-disposition', `attachment; filename="${safeName}"`);
        }

        for (const name of ['content-length', 'content-range', 'etag', 'last-modified']) {
          const value = driveResponse.headers.get(name);
          if (value) headers.set(name, value);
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


    // Intermediate display-resolution JPEG/PNG preview. The URL is protected by
    // the same session authentication as originals; never store private bytes
    // in the shared Cloudflare cache. Browsers may privately cache the response.
    const mediaPreviewMatch = url.pathname.match(/^\/api\/media\/([^/]+)\/preview$/);
    if (mediaPreviewMatch && request.method === 'GET') {
      const mediaKey = decodeURIComponent(mediaPreviewMatch[1]);
      const store = googleStore(env);
      const media = await store.getMedia(mediaKey);
      if (!media) return json({ error: 'media_not_found' }, { status: 404 });
      if (!media.mimeType.startsWith('image/')) {
        return json({ error: 'preview_only_for_images' }, { status: 415 });
      }
      const account = await store.getStoredGoogleAccount(media.accountId);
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
        const requested = metadata.thumbnailLink.replace(/=s\d+(?=$|[?&])/, '=s1600');
        const enlarged = requested !== metadata.thumbnailLink;
        let imageResponse = await fetch(requested, { headers: authorization });
        let resolution = enlarged ? 'requested-1600' : 'drive-default';

        if ((!imageResponse.ok || !imageResponse.body) && enlarged) {
          imageResponse = await fetch(metadata.thumbnailLink, { headers: authorization });
          resolution = 'drive-fallback';
        }
        if (!imageResponse.ok || !imageResponse.body) {
          return json({ error: 'preview_fetch_failed' }, { status: 502 });
        }
        const mimeType = imageResponse.headers.get('content-type') || 'image/jpeg';
        if (!mimeType.toLowerCase().startsWith('image/')) {
          return json({ error: 'invalid_preview_content_type' }, { status: 502 });
        }
        const headers = new Headers({
          'content-type': mimeType,
          'cache-control': 'private, max-age=86400, no-transform',
          'x-content-type-options': 'nosniff',
          'x-hn-preview-quality': resolution,
          'vary': 'Cookie',
        });
        const length = imageResponse.headers.get('content-length');
        if (length) headers.set('content-length', length);
        return new Response(imageResponse.body, { status: 200, headers });
      } catch (error) {
        console.error('Display preview failed', media.key, error);
        return json({ error: 'preview_fetch_failed' }, { status: 502 });
      }
    }

    const mediaThumbnailMatch = url.pathname.match(/^\/api\/media\/([^/]+)\/thumbnail$/);
    if (mediaThumbnailMatch && request.method === 'GET') {
      const mediaKey = decodeURIComponent(mediaThumbnailMatch[1]);
      const thumbnailCache = caches.default;
      // Use the catalog's Drive revision supplied by the gallery. Old Android
      // and saved unversioned URLs keep their existing cache identity.
      // ?retry is diagnostic only: never allocate a new edge entry per retry.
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
      const media = await store.getMedia(mediaKey);

      if (!media) {
        return json({ error: 'media_not_found' }, { status: 404 });
      }

      const account = await store.getStoredGoogleAccount(media.accountId);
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
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(media.remoteId)}?fields=thumbnailLink,mimeType`,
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
        // Tiny derived previews are safe to keep at the edge. Originals remain only in Drive.
        headers.set('cache-control', 'public, max-age=86400, s-maxage=604800, immutable');
        headers.set('x-hn-thumbnail-cache', 'MISS');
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
      const accounts = await store.listStoredGoogleAccounts();
      const validAccount = accounts.find(
        (account) => account.id === accountId && account.email === accountEmail,
      );

      if (!validAccount) {
        return json({ error: 'unknown_storage_account' }, { status: 400 });
      }

      if (folderKey) {
        const folders = await store.listFolders();
        if (!folders.some((folder) => folder.key === folderKey)) {
          return json({ error: 'folder_not_found' }, { status: 400 });
        }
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

      const item = await store.registerMediaIdempotent(record);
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
      const body = await request.json().catch(() => null) as { id?: string } | null;
      const store = googleStore(env);
      const accounts = await store.listStoredGoogleAccounts();
      const targets = body?.id
        ? accounts.filter((account) => account.id === body.id)
        : accounts;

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
            await store.upsertGoogleAccount({ ...account, ...nextQuota });
          }
        } catch (error) {
          console.error('Google quota refresh failed', account.email, error);
        }
      }

      return json({
        accounts: await store.listGoogleAccounts(),
      });
    }

    if (url.pathname === '/api/google/upload/fast' && request.method === 'POST') {
      const rawName = request.headers.get('x-file-name')?.trim();
      const name = rawName ? decodeURIComponent(rawName) : '';
      const size = Number(request.headers.get('x-file-size') ?? 0);
      const type = request.headers.get('x-file-type')?.trim() || 'application/octet-stream';

      if (!request.body || !name || !Number.isFinite(size) || size <= 0) {
        return json({ error: 'invalid_fast_upload_request' }, { status: 400 });
      }

      const store = googleStore(env);
      const accounts = await store.listStoredGoogleAccounts();
      const eligible = accounts
        .map((account) => ({
          account,
          freeBytes: account.quotaLimit !== null && account.quotaUsage !== null
            ? Math.max(0, account.quotaLimit - account.quotaUsage)
            : -1,
        }))
        .filter((entry) => entry.freeBytes >= size)
        .sort((a, b) => b.freeBytes - a.freeBytes);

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
          account: {
            id: selected.id,
            email: selected.email,
            displayName: selected.displayName,
            freeBytes: eligible[0].freeBytes,
          },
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
      } | null;

      const name = body?.name?.trim();
      const size = Number(body?.size ?? 0);
      const type = body?.type?.trim() || 'application/octet-stream';

      if (!name || !Number.isFinite(size) || size <= 0) {
        return json({ error: 'invalid_upload_request' }, { status: 400 });
      }

      const store = googleStore(env);
      const accounts = await store.listStoredGoogleAccounts();
      const eligible = accounts
        .map((account) => ({
          account,
          freeBytes: account.quotaLimit !== null && account.quotaUsage !== null
            ? Math.max(0, account.quotaLimit - account.quotaUsage)
            : -1,
        }))
        .filter((entry) => entry.freeBytes >= size)
        .sort((a, b) => b.freeBytes - a.freeBytes);

      if (!eligible.length) {
        return json({ error: 'no_google_account_has_enough_space' }, { status: 413 });
      }

      const selected = eligible[0].account;

      try {
        const accessToken = await refreshGoogleAccessToken(selected.refreshToken, env);
        const sessionUrl = await initiateDriveUpload(accessToken, name, type, size);

        return json({
          sessionUrl,
          account: {
            id: selected.id,
            email: selected.email,
            displayName: selected.displayName,
            freeBytes: eligible[0].freeBytes,
          },
        });
      } catch (error) {
        console.error('Native upload session failed', selected.email, error);
        return json({ error: 'google_upload_session_failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/api/google/upload/session' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        name?: string;
        size?: number;
        type?: string;
        folderKey?: string | null;
        eventName?: string;
      } | null;

      const name = body?.name?.trim();
      const size = Number(body?.size ?? 0);
      const type = body?.type?.trim() || 'application/octet-stream';
      const folderKey = body?.folderKey?.trim() || null;
      const eventName = body?.eventName?.trim() || 'RAÍZ';

      if (!name || !Number.isFinite(size) || size <= 0) {
        return json({ error: 'invalid_upload_request' }, { status: 400 });
      }

      const store = googleStore(env);

      if (folderKey) {
        const folders = await store.listFolders();
        if (!folders.some((folder) => folder.key === folderKey)) {
          return json({ error: 'folder_not_found' }, { status: 400 });
        }
      }

      const accounts = await store.listStoredGoogleAccounts();
      const eligible = accounts
        .map((account) => ({
          account,
          freeBytes: account.quotaLimit !== null && account.quotaUsage !== null
            ? Math.max(0, account.quotaLimit - account.quotaUsage)
            : -1,
        }))
        .filter((entry) => entry.freeBytes >= size)
        .sort((a, b) => b.freeBytes - a.freeBytes);

      if (!eligible.length) {
        return json({ error: 'no_google_account_has_enough_space' }, { status: 413 });
      }

      const selected = eligible[0].account;

      try {
        const accessToken = await refreshGoogleAccessToken(selected.refreshToken, env);
        const sessionUrl = await initiateDriveUpload(accessToken, name, type, size);
        const uploadKey = crypto.randomUUID();

        await store.registerUploadSession({
          key: uploadKey,
          sessionUrl,
          accountId: selected.id,
          accountEmail: selected.email,
          accountDisplayName: selected.displayName,
          fileName: name,
          mimeType: type,
          size,
          folderKey,
          eventName,
          createdAt: new Date().toISOString(),
        });

        return json({
          uploadKey,
          chunkSize: 4 * 1024 * 1024,
          account: {
            id: selected.id,
            email: selected.email,
            displayName: selected.displayName,
            freeBytes: eligible[0].freeBytes,
          },
        });
      } catch (error) {
        console.error('Google upload session failed', selected.email, error);
        return json({ error: 'google_upload_session_failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/api/google/upload/chunk' && request.method === 'POST') {
      const uploadKey = request.headers.get('x-upload-key')?.trim();
      const start = Number(request.headers.get('x-upload-start') ?? NaN);

      if (!uploadKey || !Number.isFinite(start) || start < 0) {
        return json({ error: 'invalid_upload_chunk' }, { status: 400 });
      }

      const store = googleStore(env);
      const upload = await store.getUploadSession(uploadKey);

      if (!upload) {
        return json({ error: 'upload_session_not_found' }, { status: 404 });
      }

      if (upload.remoteId) {
        const record: MediaRecord = {
          key: crypto.randomUUID(),
          remoteId: upload.remoteId,
          accountId: upload.accountId,
          accountEmail: upload.accountEmail,
          name: upload.remoteName || upload.fileName,
          size: upload.remoteSize ?? upload.size,
          mimeType: upload.remoteMimeType || upload.mimeType,
          eventName: upload.eventName || 'RAÍZ',
          folderKey: upload.folderKey ?? null,
          uploadedAt: new Date().toISOString(),
          source: 'app',
        };
        const item = await store.registerMediaIdempotent(record);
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

      if (!length || start + length > upload.size) {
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
          const match = committedRange?.match(/bytes=0-(\d+)/i);
          // Drive explicitly documents that a 308 without Range means zero bytes
          // have been committed. Never skip a chunk just because it was sent.
          const nextOffset = match ? Number(match[1]) + 1 : 0;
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

        const record: MediaRecord = {
          key: crypto.randomUUID(),
          remoteId: file.id,
          accountId: upload.accountId,
          accountEmail: upload.accountEmail,
          name: file.name || upload.fileName,
          size: Number(file.size ?? upload.size),
          mimeType: file.mimeType || upload.mimeType,
          eventName: upload.eventName || 'RAÍZ',
          folderKey: upload.folderKey ?? null,
          uploadedAt: new Date().toISOString(),
          source: 'app',
          md5Checksum: file.md5Checksum ?? null,
          sha256Checksum: file.sha256Checksum ?? null,
        };
        const item = await store.registerMediaIdempotent(record);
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
