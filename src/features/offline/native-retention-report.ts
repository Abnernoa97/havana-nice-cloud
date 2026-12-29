import type { MediaRecord } from '../../services/media-types';
import { nativePhotoKey } from './native-photo-identity';
import { loadNativePhotoInventory, readNativePhotoQuota } from './native-photo-port';

export function projectNativeInventory(items: MediaRecord[], inventory: ReadonlyMap<string, number>) {
  const matches = new Set<string>();
  let thumbnails = 0, photos = 0, bytes = 0;
  for (const item of items) {
    if (!item.mimeType.startsWith('image/')) continue;
    for (const kind of ['thumbnail','preview'] as const) {
      const key = nativePhotoKey(item, kind);
      if (!key || matches.has(key)) continue;
      const size = inventory.get(key);
      if (!size) continue;
      matches.add(key);
      bytes += size;
      if (kind === 'thumbnail') thumbnails++;
      else photos++;
    }
  }
  return { thumbnails, photos, bytes, otherVerified: inventory.size - matches.size,
    verifiedFiles: inventory.size };
}

/** Android-only evidence. Failure of either phase leaves the other visible. */
export async function inspectNativeRetention(items: MediaRecord[]) {
  const inventory = await loadNativePhotoInventory().catch(() => null);
  const usage = await readNativePhotoQuota().catch(() => null);
  return { inventory: inventory ? projectNativeInventory(items, inventory) : null, usage };
}
