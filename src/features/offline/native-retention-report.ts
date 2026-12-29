import type { MediaRecord } from '../../services/media-types';
import { nativePhotoKey } from './native-photo-identity';
import { loadNativePhotoInventory, readNativePhotoQuota } from './native-photo-port';

export function projectNativeInventory(items: MediaRecord[], inventory: ReadonlyMap<string, number>) {
  const matches = new Set<string>();
  const videoCovers = new Set<string>();
  const byIdentity = new Map<string, {visible: boolean; revisions: Set<string>}>();
  const catalogKeys = new Set<string>();
  let thumbnails = 0, photos = 0, bytes = 0;
  for (const item of items) {
    if (!item.accountId) continue;
    const identity = JSON.stringify([item.accountId, item.key]);
    const entry = byIdentity.get(identity) ?? {visible: false, revisions: new Set<string>()};
    const visible = !item.trashedAt && !item.driveTrashed;
    entry.visible ||= visible;
    if (visible) entry.revisions.add(item.driveModifiedAt || item.uploadedAt || '1');
    byIdentity.set(identity, entry);
    catalogKeys.add(item.key);
    if (!visible) continue;
    if (item.mimeType.startsWith('video/')) {
      const key = nativePhotoKey(item, 'thumbnail');
      if (key) videoCovers.add(key);
    }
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
  // A verified file outside the current photo count is not necessarily a duplicate
  // or obsolete. Classify from identity only; no deletion or network inspection.
  const otherBreakdown = {grid: 0, videoCover: 0, priorRevision: 0, trashed: 0, otherAccount: 0, unmatched: 0};
  for (const key of inventory.keys()) {
    if (matches.has(key)) continue;
    let parts: unknown;
    try { parts = JSON.parse(key); } catch { /* unexpected identity */ }
    if (!Array.isArray(parts) || parts.length !== 4 || !parts.every(p => typeof p === 'string')) {
      otherBreakdown.unmatched++;
      continue;
    }
    const [account, mediaKey, revision, kind] = parts as string[];
    const entry = byIdentity.get(JSON.stringify([account, mediaKey]));
    if (kind === 'thumbnail' && revision === 'grid-v1' && /^grid-preview:[a-f0-9]{64}$/.test(mediaKey)) otherBreakdown.grid++;
    else if (videoCovers.has(key)) otherBreakdown.videoCover++;
    else if (entry && !entry.visible) otherBreakdown.trashed++;
    else if (entry && !entry.revisions.has(revision)) otherBreakdown.priorRevision++;
    else if (!entry && catalogKeys.has(mediaKey)) otherBreakdown.otherAccount++;
    else otherBreakdown.unmatched++;
  }
  return { thumbnails, photos, bytes, otherVerified: inventory.size - matches.size,
    verifiedFiles: inventory.size, otherBreakdown };
}

/** Android-only evidence. Failure of either phase leaves the other visible. */
export async function inspectNativeRetention(items: MediaRecord[]) {
  const inventory = await loadNativePhotoInventory().catch(() => null);
  const usage = await readNativePhotoQuota().catch(() => null);
  return { inventory: inventory ? projectNativeInventory(items, inventory) : null, usage };
}
