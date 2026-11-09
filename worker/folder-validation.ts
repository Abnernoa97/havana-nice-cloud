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

/**
 * Compute the next visible sibling order for both new-folder and media-group
 * creation. No normalization of corrupt/legacy sort orders occurs.
 */
export function nextFolderSiblingOrder(
  folders: readonly (FolderHierarchyRecord & { sortOrder?: number })[],
  parentKey: string | null,
): number | undefined {
  const siblingOrders = folders
    .filter((folder) => folder.parentKey === parentKey)
    .map((folder) => folder.sortOrder)
    .filter((value): value is number => Number.isFinite(value));
  return siblingOrders.length ? Math.max(...siblingOrders) + 1 : undefined;
}

/**
 * Compute the pre-existing folder-group response and exact write payload.
 * The Worker still verifies source/target permissions, supplies the generated
 * UUID and timestamp, and writes the returned records through its one store.
 * This function must never modify a catalog entry or call any persistence API.
 */
export function buildFolderGroupProjection<T extends FolderHierarchyRecord & {
  sortOrder?: number;
  manualParent?: boolean;
}>(
  folders: readonly T[],
  source: T,
  target: T,
  orderedKeys: unknown,
  wrapperDraft: T,
  compareFolderOrder: (a: T, b: T) => number,
) {
  const parentKey = source.parentKey;
  const siblingPool = folders.filter((folder) => folder.parentKey === parentKey);
  const requestedOrder = Array.isArray(orderedKeys)
    ? [...new Set(orderedKeys.filter(
        (key): key is string => typeof key === 'string' && key.trim().length > 0,
      ))]
    : [];
  const siblingKeys = new Set(siblingPool.map((folder) => folder.key));
  const useRequestedOrder = requestedOrder.length === siblingPool.length
    && requestedOrder.every((key) => siblingKeys.has(key));
  const byKey = new Map(siblingPool.map((folder) => [folder.key, folder]));
  const siblings = useRequestedOrder
    ? requestedOrder.map((key) => byKey.get(key) as T)
    : siblingPool.sort(compareFolderOrder);

  const sourceIndex = siblings.findIndex((folder) => folder.key === source.key);
  const targetIndex = siblings.findIndex((folder) => folder.key === target.key);
  const insertIndex = Math.min(sourceIndex, targetIndex);
  const wrapper: T = { ...wrapperDraft, sortOrder: insertIndex };

  const topLevelOrder = siblings
    .filter((folder) => folder.key !== source.key && folder.key !== target.key);
  topLevelOrder.splice(insertIndex, 0, wrapper);

  const normalizedTopLevel = topLevelOrder.map((folder, index) => ({
    ...folder,
    sortOrder: index,
  }));

  const sourceUpdated: T = {
    ...source,
    parentKey: wrapper.key,
    sortOrder: 0,
    manualParent: true,
  };
  const targetUpdated: T = {
    ...target,
    parentKey: wrapper.key,
    sortOrder: 1,
    manualParent: true,
  };

  return {
    updates: [...normalizedTopLevel, sourceUpdated, targetUpdated],
    folder: normalizedTopLevel.find((folder) => folder.key === wrapper.key) ?? wrapper,
    children: [sourceUpdated, targetUpdated] as const,
  };
}

/** Keep request normalization consistent with the existing folder routes.
 * Parsing is purely in-memory; the route still owns status codes and reads.
 */
export function normalizeFolderCreateInput(
  body: { name?: string; parentKey?: string | null } | null,
) {
  return {
    name: body?.name?.trim(),
    parentKey: body?.parentKey?.trim() || null,
  };
}

export function normalizeFolderUpdateInput(
  body: { name?: unknown; parentKey?: unknown } | null,
  existing: { name: string; parentKey: string | null },
) {
  const hasName = typeof body?.name === 'string';
  const name = hasName ? (body?.name as string).trim() : existing.name;
  const hasParentKey = body !== null && Object.prototype.hasOwnProperty.call(body, 'parentKey');
  const parentKey = hasParentKey
    ? (typeof body?.parentKey === 'string' ? body.parentKey.trim() || null : null)
    : existing.parentKey;
  return { name, hasParentKey, parentKey };
}

export function normalizeFolderGroupKeys(
  body: { sourceKey?: unknown; targetKey?: unknown } | null,
) {
  const sourceKey = typeof body?.sourceKey === 'string' ? body.sourceKey.trim() : '';
  const targetKey = typeof body?.targetKey === 'string' ? body.targetKey.trim() : '';
  return { sourceKey, targetKey };
}

/** The folder move/update write set is computed once, independently of the
 * Durable Object. No writes take place here. Existing empty-name and cycle
 * errors remain owned by the authenticated route.
 */
export function buildFolderReparentProjection<T extends FolderHierarchyRecord & {
  name: string; sortOrder?: number; manualParent?: boolean;
}>(
  existing: T,
  name: string,
  parentKey: string | null,
  hasParentKey: boolean,
  folders: readonly T[],
  compareFolderOrder: (a: T, b: T) => number,
) {
  const parentChanged = hasParentKey && parentKey !== existing.parentKey;
  let updated: T = {
    ...existing,
    name,
    parentKey,
    manualParent: parentChanged ? true : existing.manualParent,
  };
  if (parentChanged) {
    const targetSiblings = folders
      .filter((folder) => folder.key !== existing.key && folder.parentKey === parentKey)
      .sort(compareFolderOrder)
      .map((folder, index) => ({ ...folder, sortOrder: index }));
    updated = { ...updated, sortOrder: targetSiblings.length };
    return { updated, parentChanged, updates: [...targetSiblings, updated] };
  }
  return { updated, parentChanged, updates: [updated] };
}

/** Single existing display-order comparator shared by Durable Object listing,
 * folder reparenting, and grouping. Invalid/absent orders sort after finite
 * orders; ties retain the original locale-sensitive name ordering.
 */
export function compareFolderDisplayOrder(
  a: { name: string; sortOrder?: number },
  b: { name: string; sortOrder?: number },
) {
  const aOrder = Number.isFinite(a.sortOrder) ? (a.sortOrder as number) : null;
  const bOrder = Number.isFinite(b.sortOrder) ? (b.sortOrder as number) : null;

  if (aOrder !== null && bOrder !== null && aOrder !== bOrder) return aOrder - bOrder;
  if (aOrder !== null && bOrder === null) return -1;
  if (aOrder === null && bOrder !== null) return 1;

  return a.name.localeCompare(b.name);
}

/** The catalog's original parent-first folder ordering, read-only.
 * The Durable Object still owns SQLite reads; no folder fields are normalized.
 * Use the same comparator as grouping/reparenting (legacy locale semantics).
 */
export function projectSortedCatalogFolders<T extends FolderHierarchyRecord & {
  name: string; sortOrder?: number;
}>(folders: readonly T[]): T[] {
  return [...folders].sort((a, b) => {
    const parentCompare = (a.parentKey ?? '').localeCompare(b.parentKey ?? '');
    return parentCompare || compareFolderDisplayOrder(a, b);
  });
}

/**
 * Exact hidden-folder write projection. Only folders imported from Google
 * Drive and carrying both remote identifiers qualify. The Worker retains
 * all Durable Object writes, cache invalidation and revision changes.
 */
export function buildHiddenDriveFolderWrites<T extends {
  sourceAccountId?: string;
  sourceRemoteId?: string;
  source?: 'app' | 'google-drive';
}>(
  folders: readonly T[],
  prefix: string,
): Record<string, boolean> {
  const updates: Record<string, boolean> = {};
  for (const folder of folders) {
    if (!folder.sourceAccountId || !folder.sourceRemoteId || folder.source !== 'google-drive') continue;
    updates[`${prefix}${folder.sourceAccountId}:${folder.sourceRemoteId}`] = true;
  }
  return updates;
}

/** Extract the original remote IDs from already-scoped hidden-folder keys.
 * Prefix filtering remains the responsibility of the Durable Object read.
 */
export function projectHiddenDriveFolderIds(
  keys: Iterable<string>,
  prefix: string,
): Set<string> {
  return new Set([...keys].map((key) => key.slice(prefix.length)));
}

/**
 * Prepare exact folder-keyed Durable Object write payloads without performing
 * storage I/O. Duplicate folder keys keep their original last-value-wins rule
 * and first insertion position, as in the former Worker loop.
 */
export function projectFolderStorageWrites<T extends { key: string }>(
  records: readonly T[],
  prefix: string,
): Record<string, T> {
  const writes: Record<string, T> = {};
  for (const record of records) {
    writes[`${prefix}${record.key}`] = record;
  }
  return writes;
}

/** Retain legacy delete key de-duplication, truthiness filter and ordering.
 * The Durable Object still owns cache invalidation, deletes and revisions.
 */
export function projectFolderStorageDeleteKeys(
  keys: readonly string[],
  prefix: string,
): string[] {
  return [...new Set(keys)].filter(Boolean).map((key) => `${prefix}${key}`);
}
