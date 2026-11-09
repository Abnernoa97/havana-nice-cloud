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

/**
 * Prepare the original media-prefix-keyed repair write set without touching
 * storage or mutating catalog records. Duplicate media keys retain the
 * original last-value-wins semantics and first-key insertion order.
 * The Durable Object alone owns 100-entry write batches and revision updates.
 */
export function projectCatalogRepairEntries<T extends { key: string }>(
  repairRecords: readonly T[],
  mediaPrefix: string,
): Array<[string, T]> {
  const repairs: Record<string, T> = {};
  for (const repaired of repairRecords) {
    repairs[`${mediaPrefix}${repaired.key}`] = repaired;
  }
  return Object.entries(repairs);
}
