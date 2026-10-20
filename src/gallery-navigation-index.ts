/**
 * Read-only, memory-only gallery lookup tables.
 *
 * Keep the exact display semantics of the former Array.find/Array.filter:
 * - FIRST folder wins for duplicate IDs
 * - children and media preserve their existing catalog order
 * - null/undefined media parent means root
 * - no network, no persistence, no cached photos, no sorting or mutations
 *
 * The React owner can memoize this by folders/media catalog identity instead
 * of scanning the entire library on every folder tap or unrelated UI update.
 */
export interface IndexedGalleryFolder {
  key: string;
  parentKey: string | null;
}

export interface IndexedGalleryMedia {
  folderKey?: string | null;
}

export interface GalleryNavigationIndex<
  F extends IndexedGalleryFolder,
  M extends IndexedGalleryMedia,
> {
  folderByKey: Map<string, F>;
  childrenByParent: Map<string | null, F[]>;
  mediaByParent: Map<string | null, M[]>;
}

function appendToParent<T>(
  index: Map<string | null, T[]>,
  parentKey: string | null,
  value: T,
): void {
  let bucket = index.get(parentKey);
  if (!bucket) {
    bucket = [];
    index.set(parentKey, bucket);
  }
  bucket.push(value);
}

export function buildGalleryNavigationIndex<
  F extends IndexedGalleryFolder,
  M extends IndexedGalleryMedia,
>(folders: readonly F[], media: readonly M[]): GalleryNavigationIndex<F, M> {
  const folderByKey = new Map<string, F>();
  const childrenByParent = new Map<string | null, F[]>();
  const mediaByParent = new Map<string | null, M[]>();

  for (const folder of folders) {
    if (!folderByKey.has(folder.key)) folderByKey.set(folder.key, folder);
    appendToParent(childrenByParent, folder.parentKey, folder);
  }

  for (const item of media) {
    appendToParent(mediaByParent, item.folderKey ?? null, item);
  }

  return { folderByKey, childrenByParent, mediaByParent };
}
