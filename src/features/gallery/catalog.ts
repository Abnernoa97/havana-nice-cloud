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
  const aOrder = Number.isFinite(a.sortOrder) ? (a.sortOrder as number) : null;
  const bOrder = Number.isFinite(b.sortOrder) ? (b.sortOrder as number) : null;

  if (aOrder !== null && bOrder !== null && aOrder !== bOrder) return aOrder - bOrder;
  if (aOrder !== null && bOrder === null) return -1;
  if (aOrder === null && bOrder !== null) return 1;

  return a.name.localeCompare(b.name);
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
    const descendants = new Set<string>();
    const queue = [folderKey];

    while (queue.length) {
      const parentKey = queue.shift();
      folders.forEach((folder) => {
        if (folder.parentKey === parentKey && !descendants.has(folder.key)) {
          descendants.add(folder.key);
          queue.push(folder.key);
        }
      });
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
  }, [folders, mediaItems]);
}
