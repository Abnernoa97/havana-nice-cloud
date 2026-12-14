import type { FolderRecord } from '../../services/folder-types';
import type { MediaRecord } from '../../services/media-types';

// Stabilize server snapshots so a no-op reconciliation does not trigger
// another full gallery render or expensive similarity/quality regrouping.
export function retainUnchangedCatalogRecords<T extends { key: string }>(
  existing: T[],
  incoming: T[],
): T[] {
  if (!existing.length) return incoming.length ? incoming : existing;
  const existingByKey = new Map(existing.map((item) => [item.key, item]));
  let unchanged = existing.length === incoming.length;
  const stable = incoming.map((next, index) => {
    const prev = existingByKey.get(next.key);
    if (!prev) {
      unchanged = false;
      return next;
    }
    const nextFields = Object.keys(next) as Array<keyof T>;
    const prevFields = Object.keys(prev);
    const same = nextFields.length === prevFields.length &&
      nextFields.every((field) => prev[field] === next[field]);
    if (!same) {
      unchanged = false;
      return next;
    }
    if (existing[index] !== prev) unchanged = false;
    return prev;
  });
  return unchanged ? existing : stable;
}

type FolderOrderEntry = { name: string; sortOrder?: number };

export function compareFolderDisplayOrder(a: FolderOrderEntry, b: FolderOrderEntry) {
  const aOrder = Number.isFinite(a.sortOrder) ? a.sortOrder! : Infinity;
  const bOrder = Number.isFinite(b.sortOrder) ? b.sortOrder! : Infinity;
  // Only the sign is relevant to sorting; preserve the old ±1 for missing positions.
  return aOrder===bOrder?a.name.localeCompare(b.name):aOrder===Infinity?1:bOrder===Infinity?-1:aOrder-bOrder;
}


/** The same identity-preserving replacement for optimistic edits and rollback
 * across folder drag, rename and move. Never mutates the old catalog, and
 * deliberately preserves map() behavior for missing or repeated keys.
 */
export function replaceFolderByKey<T extends { key: string }>(
  current: T[],
  targetKey: string,
  replacement: T,
): T[] {
  return current.map((entry) => entry.key === targetKey ? replacement : entry);
}

// Pure selectors moved from the giant App component. No state, cache writes,
// network requests or browser APIs: callers pass the currently rendered catalog.
export function getFolderDescendantKeys(folderKey: string, folders: FolderRecord[]): Set<string> {
  // One index build instead of scanning every folder for every nested level.
  // Preserve the original breadth-first order, first occurrence and cycle guard.
  const childrenByParent = new Map<string | null, FolderRecord[]>();
  for (const folder of folders) {
    const children = childrenByParent.get(folder.parentKey);
    if (children) children.push(folder);
    else childrenByParent.set(folder.parentKey, [folder]);
  }
  const descendants = new Set<string>();
  const queue = [folderKey];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    for (const folder of childrenByParent.get(queue[cursor]) ?? []) {
      if (!descendants.has(folder.key)) {
        descendants.add(folder.key);
        queue.push(folder.key);
      }
    }
  }
  return descendants;
}

export function getFolderStats(folderKey: string, folders: FolderRecord[], mediaItems: MediaRecord[]) {
    const descendants = getFolderDescendantKeys(folderKey, folders);
    const keys = new Set<string>([folderKey, ...descendants]);
    const items = mediaItems.filter((item) => item.folderKey !== null && keys.has(item.folderKey));

    return {
      files: items.length,
      bytes: items.reduce((total, item) => total + item.size, 0),
      subfolders: descendants.size,
    };
}

/** One album cover selector; retains the previous four-cover ordering,
 * nested-folder inheritance and malformed-parent cycle protection.
 */
export function buildAlbumCoverIndex(folders: FolderRecord[], mediaItems: MediaRecord[]) {
    const parentByKey = new Map(folders.map((folder) => [folder.key, folder.parentKey] as const));
    const directCovers = new Map<string, MediaRecord[]>();
    const descendantCovers = new Map<string, MediaRecord[]>();
    const directCounts = new Map<string, number>();
    const childCounts = new Map<string, number>();

    for (const folder of folders) {
      if (!folder.parentKey) continue;
      childCounts.set(folder.parentKey, (childCounts.get(folder.parentKey) ?? 0) + 1);
    }

    const addCover = (covers: Map<string, MediaRecord[]>, key: string, item: MediaRecord) => {
      let top = covers.get(key);
      if (!top) {
        covers.set(key, [item]);
        return;
      }
      const position = top.findIndex((existing) => existing.uploadedAt.localeCompare(item.uploadedAt) < 0);
      if (position < 0) {
        if (top.length < 4) top.push(item);
      } else {
        top.splice(position, 0, item);
        if (top.length > 4) top.pop();
      }
    };

    for (const item of mediaItems) {
      if (!item.folderKey) continue;
      directCounts.set(item.folderKey, (directCounts.get(item.folderKey) ?? 0) + 1);
      addCover(directCovers, item.folderKey, item);

      // Use the existing in-memory catalog; never fetch images or traverse
      // folders during each render. Guard malformed parent cycles.
      const seen = new Set<string>([item.folderKey]);
      let ancestor = parentByKey.get(item.folderKey);
      while (ancestor && !seen.has(ancestor)) {
        addCover(descendantCovers, ancestor, item);
        seen.add(ancestor);
        ancestor = parentByKey.get(ancestor);
      }
    }

    return { directCovers, descendantCovers, directCounts, childCounts };
}


/** Folder and media selection is intentionally read-only. These functions
 * never authorize private records; the caller supplies the already admitted
 * catalog and App retains ownership of the original session gating.
 */
export function selectCurrentFolder(folders: FolderRecord[], currentFolderKey: string | null) {
  return folders.find((folder) => folder.key === currentFolderKey) ?? null;
}

export function selectChildFolders(folders: FolderRecord[], currentFolderKey: string | null) {
  return folders
    .filter((folder) => folder.parentKey === currentFolderKey)
    .sort(compareFolderDisplayOrder);
}

export function selectFolderMedia(mediaItems: MediaRecord[], currentFolderKey: string | null) {
  return mediaItems.filter((item) => (item.folderKey ?? null) === currentFolderKey);
}

/** Existing case-folding, drag order, and visible search semantics, with a
 * first-match lookup built only while dragging. The original .find returned
 * the FIRST record if malformed input repeated a folder key; keep that rule.
 * While a query is active the drag order is ignored, exactly as before.
 */
export function selectGallerySearchResults(
  childFolders: FolderRecord[],
  visibleMedia: MediaRecord[],
  gallerySearch: string,
  folderDragOrder: string[] | null,
) {
  const normalizedSearch = gallerySearch.trim().toLocaleLowerCase();
  const baseShownFolders = normalizedSearch
    ? childFolders.filter((folder) => folder.name.toLocaleLowerCase().includes(normalizedSearch))
    : childFolders;
  let shownFolders = baseShownFolders;
  if (!normalizedSearch && folderDragOrder) {
    const firstFolderByKey = new Map<string, FolderRecord>();
    for (const folder of childFolders) {
      if (!firstFolderByKey.has(folder.key)) firstFolderByKey.set(folder.key, folder);
    }
    shownFolders = folderDragOrder
      .map((key) => firstFolderByKey.get(key))
      .filter((folder): folder is FolderRecord => Boolean(folder));
  }
  const shownMedia = normalizedSearch
    ? visibleMedia.filter((item) => item.name.toLocaleLowerCase().includes(normalizedSearch))
    : visibleMedia;
  return { normalizedSearch, shownFolders, shownMedia };
}


/** The original optimistic sibling-order projection for folder dragging. */
export function updateFolderSortOrder(folders: FolderRecord[], parentKey: string | null, orderedKeys: string[]) {
  const orderIndex = new Map(orderedKeys.map((key, index) => [key, index]));
  return folders.map((folder) => (
    folder.parentKey === parentKey && orderIndex.has(folder.key)
      ? { ...folder, sortOrder: orderIndex.get(folder.key) }
      : folder
  ));
}

/** Both the action sheet and folder drop used exactly the same move logic. */
export function buildOptimisticFolderMove(original: FolderRecord, parentKey: string | null, folders: FolderRecord[]): FolderRecord {
  const siblingCount = folders.filter(
    (folder) => folder.key !== original.key && folder.parentKey === parentKey,
  ).length;
  return { ...original, parentKey, sortOrder: siblingCount, manualParent: true };
}

/** Pure grouping reconciliation. Preserve first-hit map semantics and return
 * order when a server response contains repeated keys or unexpected children.
 */
export function mergeGroupedFolderRecords(current: FolderRecord[], group: FolderRecord, children: FolderRecord[]) {
  const returned = new Map([group, ...children].map((folder) => [folder.key, folder]));
  const seen = new Set<string>();
  const next = current.map((folder) => {
    const updated = returned.get(folder.key);
    if (!updated) return folder;
    seen.add(folder.key);
    return updated;
  });
  returned.forEach((folder, key) => {
    if (!seen.has(key)) next.push(folder);
  });
  return next;
}

// Destination navigation uses only the already admitted folder snapshot.
// Unreachable, cyclic, blocked and duplicate keys cannot become destinations.
export type MoveDestinationFolder = { key: string; name: string; parentKey?: string | null; sortOrder?: number };
export function buildMoveDestinationIndex<T extends MoveDestinationFolder>(
  folders: readonly T[], blocked: ReadonlySet<string> = new Set(),
) {
  const seen = new Set<string>();
  const candidates = new Map<string | null, T[]>();
  for (const folder of folders) {
    if (!folder.key || seen.has(folder.key)) continue;
    seen.add(folder.key);
    if (blocked.has(folder.key)) continue;
    const parent = folder.parentKey ?? null;
    const siblings = candidates.get(parent);
    if (siblings) siblings.push(folder);
    else candidates.set(parent, [folder]);
  }
  const byKey = new Map<string, T>();
  const children = new Map<string | null, T[]>();
  const queue: (string | null)[] = [null];
  for (let i = 0; i < queue.length; i++) {
    const key = queue[i];
    const entries = (candidates.get(key) ?? []).filter(folder => !byKey.has(folder.key));
    entries.sort(compareFolderDisplayOrder);
    children.set(key, entries);
    for (const folder of entries) {
      byKey.set(folder.key, folder);
      queue.push(folder.key);
    }
  }
  return { byKey, children };
}

export function moveDestinationTrail<T extends MoveDestinationFolder>(
  byKey: ReadonlyMap<string, T>, key: string | null,
): T[] | null {
  const trail: T[] = [];
  const seen = new Set<string>();
  let cursor = key;
  while (cursor !== null) {
    if (seen.has(cursor)) return null;
    seen.add(cursor);
    const folder = byKey.get(cursor);
    if (!folder) return null;
    trail.push(folder);
    cursor = folder.parentKey ?? null;
  }
  return trail.reverse();
}

export function canConfirmMoveDestination<T extends MoveDestinationFolder>(
  byKey: ReadonlyMap<string, T>, key: string | null, currentParent: string | null,
): boolean {
  return key !== currentParent && moveDestinationTrail(byKey, key) !== null;
}
