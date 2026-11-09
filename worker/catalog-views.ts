/**
 * Pure catalog view projections. The Durable Object remains the only owner of
 * reads, repair writes, revision changes, and persistence.
 *
 * Keep the exact current HAVANA NICE CLOUD rules: deleted logical folders
 * restore visible files to root, but gdrive-* parents are not repaired while
 * Drive is syncing. Trashed items never enter the visible view.
 */
export interface CatalogMediaViewRecord {
  key: string;
  folderKey: string | null;
  uploadedAt: string;
  trashedAt?: string | null;
}

/** Return read-only repair *instructions*, never write or mutate records. */
export function projectVisibleCatalogMedia<T extends CatalogMediaViewRecord>(
  records: readonly T[],
  validFolderKeys: ReadonlySet<string>,
): { visible: T[]; repairRecords: T[] } {
  const repairRecords: T[] = [];
  const visible = records
    .filter((item) => !item.trashedAt)
    .map((item) => {
      if (
        item.folderKey &&
        !validFolderKeys.has(item.folderKey) &&
        !item.folderKey.startsWith('gdrive-')
      ) {
        const repaired: T = {
          ...item,
          folderKey: null,
        };
        repairRecords.push(repaired);
        return repaired;
      }
      return item;
    })
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));

  return { visible, repairRecords };
}

/** The existing Trash order is descending trash date, with blank dates last. */
export function projectTrashedCatalogMedia<T extends CatalogMediaViewRecord>(
  records: readonly T[],
): T[] {
  return records
    .filter((item) => Boolean(item.trashedAt))
    .sort((a, b) => (b.trashedAt ?? '').localeCompare(a.trashedAt ?? ''));
}
