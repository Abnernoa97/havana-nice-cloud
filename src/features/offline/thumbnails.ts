/**
 * Phase 03: read a prepared gallery thumbnail before attempting any network
 * request. Uses Phase 02's receipt, account and version checks unchanged.
 *
 * The Android pilot may copy a verified web body into its bounded private store;
 * it never starts downloads or deletes web copies. A miss always falls
 * back to the existing authenticated /api/media/:key/thumbnail endpoint.
 * This runs in the page (not the classic Service Worker), because the page
 * owns the confirmed authenticated catalog and can revoke transient blob URLs.
 */
import {
  browserLocalCachePorts,
  LOCAL_FIRST_MAX_IMAGE_BYTES,
  readVerifiedLocalPhoto,
  type LocalCacheReadPorts,
  type LocalPhotoAccess,
  type LocalPhotoKind,
  type LocalPhotoRecord,
} from './cache';

export type ThumbnailObjectUrlResult =
  | { status: 'hit'; url: string }
  | { status: 'miss'; reason: string };

const MANIFEST_LIFETIME_MS = 12_000;
let manifest: {
  expires: number;
  promise: Promise<{
    settings: Awaited<ReturnType<LocalCacheReadPorts['readSettings']>>;
    snapshot: Awaited<ReturnType<LocalCacheReadPorts['readSnapshot']>>;
  }>;
} | null = null;

/** Read-only short-lived manifest coalescing, avoiding full IndexedDB snapshot
 * reads for every tile. No media bytes retained beyond each component's life.
 * An unchanged catalog can be reloaded after the TTL or on explicit reset.
 */
function manifestRead(): Promise<{
  settings: Awaited<ReturnType<LocalCacheReadPorts['readSettings']>>;
  snapshot: Awaited<ReturnType<LocalCacheReadPorts['readSnapshot']>>;
}> {
  if (manifest && Date.now() < manifest.expires) return manifest.promise;
  const promise = Promise.all([
    browserLocalCachePorts.readSettings(),
    browserLocalCachePorts.readSnapshot(),
  ]).then(([settings, snapshot]) => ({ settings, snapshot }));
  manifest = { expires: Date.now() + MANIFEST_LIFETIME_MS, promise };
  return promise;
}

export function clearThumbnailManifest(): void {
  manifest = null; // Do NOT delete IndexedDB receipts or photo Cache Storage.
}

// Explicit cleanup uses one owner; PWA without bridge retains its old behavior.
export async function clearPhotoCopiesIncludingNative(clearWeb: () => Promise<void>): Promise<void> {
  clearThumbnailManifest();
  if (typeof window === 'undefined' || !('HavanaNativePhotos' in window)) return clearWeb();
  const results = await Promise.allSettled([clearWeb(), import('./native-photo-port').then(port => port.clearNativePhotoCopies())]);
  if (results.some(result => result.status === 'rejected')) throw Error('offline_clear_failed');
}

const normalPorts: LocalCacheReadPorts = {
  readSettings: async () => (await manifestRead()).settings,
  readSnapshot: async () => (await manifestRead()).snapshot,
  readReceipt: id => browserLocalCachePorts.readReceipt(id),
  matchPhoto: path => browserLocalCachePorts.matchPhoto(path),
  matchNativePhoto: async (item,kind,bytes) => {
    if (typeof window === 'undefined' || !('HavanaNativePhotos' in window)) return undefined;
    return (await import('./native-photo-port')).readNativePhoto(item,kind,bytes);
  },
};

/** Object URLs are transient: caller MUST URL.revokeObjectURL() on unmount,
 * version changes, logout, and fallback. No URL is saved into storage.
 */
export async function readLocalPhotoObjectUrl(
  item: LocalPhotoRecord,
  kind: LocalPhotoKind,
  access: LocalPhotoAccess,
  options: {
    ports?: LocalCacheReadPorts;
    createObjectUrl?: (blob: Blob) => string;
  } = {},
): Promise<ThumbnailObjectUrlResult> {
  const result = await readVerifiedLocalPhoto(item, kind, access, options.ports ?? normalPorts);
  if (result.status !== 'hit') return { status: 'miss', reason: result.status };
  try {
    const blob = await result.response.blob();
    if (!blob.type.startsWith('image/') || !blob.size ||
        blob.size > LOCAL_FIRST_MAX_IMAGE_BYTES) {
      return { status: 'miss', reason: 'invalid-image-blob' };
    }
    if (!options.ports && !result.native && access.mode === 'authenticated' &&
        result.receiptBytes === blob.size && typeof window !== 'undefined' && 'HavanaNativePhotos' in window) {
      void import('./native-photo-port').then(port => port.offerNativePhoto(item,kind,blob,blob.size)).catch(() => undefined);
    }
    const create = options.createObjectUrl ?? (blobValue => URL.createObjectURL(blobValue));
    return { status: 'hit', url: create(blob) };
  } catch {
    return { status: 'miss', reason: 'decode-unavailable' };
  }
}

/** Backwards-compatible thumbnail entry point. Photo previews share exactly
 * the same verified receipts, consent and manifest; they do not create a
 * second cache or bypass the online authorization check.
 */
export function readLocalThumbnailObjectUrl(
  item: LocalPhotoRecord,
  access: LocalPhotoAccess,
  options: { ports?: LocalCacheReadPorts; createObjectUrl?: (blob: Blob) => string } = {},
): Promise<ThumbnailObjectUrlResult> {
  return readLocalPhotoObjectUrl(item, 'thumbnail', access, options);
}
