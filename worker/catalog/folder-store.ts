import { projectSortedCatalogFolders, buildHiddenDriveFolderWrites, projectHiddenDriveFolderIds, projectFolderStorageWrites, projectFolderStorageDeleteKeys } from '../folder-validation';
import { writeFolderCreation } from '../catalog-durable-history';
import type { FolderRecord } from '../contracts/records';
import { CATALOG_REVISION_KEY, FOLDER_PREFIX, HIDDEN_DRIVE_FOLDER_PREFIX, AUTO_DRIVE_SYNC_CUTOFF_PREFIX } from '../storage/keys';
import { AccountStore } from '../google/account-store';

export class FolderStore extends AccountStore {
// region folder-hidden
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

// endregion folder-hidden
// region folder-store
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

// endregion folder-store
}
