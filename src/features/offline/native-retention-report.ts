import type { MediaRecord } from '../../services/media-types';
import { nativePhotoKey } from './native-photo-identity';
import { loadNativePhotoInventory, readNativePhotoQuota } from './native-photo-port';

type PreviewQuality = 'display' | 'small' | 'originalMatch' | 'unknown';
const validSha = (sha: unknown): sha is string => typeof sha==='string' && /^[a-f0-9]{64}$/.test(sha);
const validLocator = (id: unknown, hash: unknown) => typeof id==='string' && /^[1-9][0-9]*$/.test(id) &&
  typeof hash==='string' && /^[A-Za-z0-9_-]{1,512}$/.test(hash);

/** Diagnostic match only. A receipt kind or image dimensions alone never prove HD or original. */
function previewQuality(item: MediaRecord, bytes: number, sha?: string): PreviewQuality {
  if (!validSha(sha) || item.storageProvider!=='drime' || item.accountId!=='drime:primary' ||
      !item.key.startsWith('drime:') || !validLocator(item.remoteId,item.remoteHash) ||
      !Number.isSafeInteger(Number(item.remoteId)) || !Number.isSafeInteger(item.size) || item.size<1) return 'unknown';
  const small=item.drimeThumbnail, display=item.drimeDisplayPreview;
  const exact=(d: typeof small, max: number) => d && validLocator(d.remoteId,d.remoteHash) &&
    d.remoteId!==item.remoteId && d.remoteHash!==item.remoteHash &&
    Number.isSafeInteger(d.size) && d.size>=4 && d.size<=max && d.size===bytes && d.sha256===sha;
  // If descriptors share the same bytes, report the lower quality, not HD/original.
  if (exact(small,128*1024)) return 'small';
  if (display && exact(display,1024*1024) && validSha(item.sha256Checksum) &&
      display.remoteId!==small?.remoteId && display.remoteHash!==small?.remoteHash &&
      Number.isInteger(display.width) && display.width>=1 && display.width<=1600 &&
      Number.isInteger(display.height) && display.height>=1 && display.height<=1600) return 'display';
  if (item.sha256Checksum===sha && item.size===bytes) return 'originalMatch';
  return 'unknown';
}

export function projectNativeInventory(items: MediaRecord[], inventory: ReadonlyMap<string, number>,
    previewDigests: ReadonlyMap<string,string> = new Map()) {
  const matches = new Set<string>();
  const videoCovers = new Set<string>();
  const byIdentity = new Map<string, {visible: boolean; revisions: Set<string>}>();
  const catalogKeys = new Set<string>();
  let thumbnails = 0, photos = 0, bytes = 0;
  const quality = {display:0, small:0, originalMatch:0, unknown:0};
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
      else { photos++; quality[previewQuality(item,size,previewDigests.get(key))]++; }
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
    verifiedFiles: inventory.size, otherBreakdown, quality };
}

/** Android-only evidence. Failure of either phase leaves the other visible. */
export async function inspectNativeRetention(items: MediaRecord[]) {
  const previewDigests = new Map<string,string>();
  const inventory = await loadNativePhotoInventory(previewDigests).catch(() => null);
  const usage = await readNativePhotoQuota().catch(() => null);
  return { inventory: inventory ? projectNativeInventory(items, inventory, previewDigests) : null, usage };
}
