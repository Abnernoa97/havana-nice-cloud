import { driveAccountFolderKey, driveFolderKey, allowDriveAutoImport, projectDriveAccountRootFolder, driveParentFolderKey, resolveDriveParent, projectSyncedDriveFolder, isVisualDriveMimeType, isManuallyPlacedDriveMedia, safeDriveMediaSize, projectUpdatedDriveMedia, projectNewDriveMedia, expandHiddenDriveDescendants, projectHiddenDriveSyncFlags, shouldRemoveHiddenDriveMedia, shouldRemoveStaleDriveMedia, shouldRemoveHiddenDriveFolder, shouldRemoveStaleDriveFolder, projectFinishedDriveSyncAccount } from '../drive-sync-projections';
import type { MediaRecord } from '../../src/services/media-types';
import { isDrimeCatalogAccount, validMediaProviderIdentity, classifyNewGoogleImportIndex } from '../catalog-views';
import { commitTrackedMediaChange, projectSyncHistoryKeys } from '../catalog-durable-history';
import type { StoredGoogleAccount, FolderRecord, DriveSyncFile } from '../contracts/records';
import { MEDIA_PREFIX, CATALOG_REVISION_KEY, FOLDER_PREFIX, HIDDEN_DRIVE_FOLDER_PREFIX, DRIVE_FOLDER_PARENT_PREFIX, remoteMediaIndexKey } from '../storage/keys';
import { DrimeStore } from '../drime/store';

export class GalleryStore extends DrimeStore {
// region drive-sync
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

// endregion drive-sync
}
