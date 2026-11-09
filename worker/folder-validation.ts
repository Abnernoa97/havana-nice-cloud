/**
 * Pure folder hierarchy and reorder policies for the existing authenticated API.
 *
 * Does not read Durable Objects, touch Drive, delete folders, or mutate records.
 * The existing Worker owns authentication, catalog reads, writes and HTTP codes.
 */
export interface FolderHierarchyRecord {
  key: string;
  parentKey: string | null;
}

/** Preserve the original update route's missing-parent and cycle precedence.
 * Previously malformed ancestor chains terminate at a repeated key exactly
 * as before; no implicit repair or data migration is performed here.
 */
export function folderParentChangeError(
  key: string,
  parentKey: string | null,
  folders: readonly FolderHierarchyRecord[],
): 'folder_cycle_not_allowed' | 'parent_folder_not_found' | null {
  if (parentKey === key) return 'folder_cycle_not_allowed';

  if (parentKey) {
    let cursor = folders.find((folder) => folder.key === parentKey);
    if (!cursor) return 'parent_folder_not_found';

    const visited = new Set<string>();
    while (cursor) {
      if (cursor.key === key) return 'folder_cycle_not_allowed';
      if (visited.has(cursor.key)) break;
      visited.add(cursor.key);
      cursor = cursor.parentKey
        ? folders.find((folder) => folder.key === cursor?.parentKey)
        : undefined;
    }
  }

  return null;
}

/** Reorder uses exact input keys, not silently trimmed values.
 * Keep the existing de-duplication, sibling validation and zero-based order.
 */
export function buildFolderReorderProjection<T extends FolderHierarchyRecord>(
  body: { parentKey?: unknown; orderedKeys?: unknown } | null,
  folders: readonly T[],
): T[] | null {
  const parentKey = typeof body?.parentKey === 'string'
    ? body.parentKey.trim() || null
    : null;
  const orderedKeys = Array.isArray(body?.orderedKeys)
    ? body.orderedKeys.filter((key): key is string => typeof key === 'string' && key.trim().length > 0)
    : [];

  const siblings = folders.filter((folder) => folder.parentKey === parentKey);
  const siblingKeys = new Set(siblings.map((folder) => folder.key));
  const uniqueOrderedKeys = [...new Set(orderedKeys)];

  if (
    uniqueOrderedKeys.length !== siblings.length ||
    uniqueOrderedKeys.some((key) => !siblingKeys.has(key))
  ) return null;

  const byKey = new Map(siblings.map((folder) => [folder.key, folder]));
  return uniqueOrderedKeys.map((key, index) => ({
    ...(byKey.get(key) as T),
    sortOrder: index,
  }));
}
