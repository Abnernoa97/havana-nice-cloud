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
  readGeneratedDrimePreview,
  createLocalPhotoSnapshotLookup,
  type LocalCacheReadPorts,
  type LocalPhotoAccess,
  type LocalPhotoKind,
  type LocalPhotoRecord,
} from './cache';
import { readBoundedImageBlob } from './photo-source-validation';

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
let nativeManifest: Promise<Map<string,LocalPhotoRecord>|null> | null = null;
let nativeManifestEpoch = 0;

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

/** Adopt only a successfully committed local catalog, without invalidating
 * its existing settings read or extending its cross-tab freshness window.
 * Unchanged receipts and image URLs are untouched. No SQL/network or bytes. */
export function publishThumbnailManifest(snapshot: NonNullable<Awaited<ReturnType<LocalCacheReadPorts['readSnapshot']>>>): void {
  nativeManifest = null;
  nativeManifestEpoch++;
  const previous = manifest;
  if (!previous || Date.now() >= previous.expires) return;
  const promise = previous.promise.then(({ settings }) => ({ settings, snapshot }));
  void promise.catch(() => {});
  manifest = { expires: previous.expires, promise };
}

export function clearThumbnailManifest(): void {
  manifest = null; // Do NOT delete IndexedDB receipts or photo Cache Storage.
  nativeManifest = null;
  nativeManifestEpoch++;
}

// Explicit cleanup uses one owner; PWA without bridge retains its old behavior.
export async function clearPhotoCopiesIncludingNative(clearWeb: () => Promise<void>): Promise<void> {
  clearThumbnailManifest();
  if (typeof window === 'undefined' || !('HavanaNativePhotos' in window)) return clearWeb();
  const results = await Promise.allSettled([clearWeb(), import('./native-photo-port').then(port => port.clearNativePhotoCopies())]);
  if (results.some(result => result.status === 'rejected')) throw Error('offline_clear_failed');
}

export async function setPhotoRepairWifi(enabled: boolean): Promise<void> {
  clearThumbnailManifest();
  if (typeof window !== 'undefined' && 'HavanaNativePhotos' in window)
    await (await import('./native-photo-port')).setNativePhotoRepairEnabled(enabled);
}

const normalPorts: LocalCacheReadPorts = {
  readSettings: async () => (await manifestRead()).settings,
  readSnapshot: async () => (await manifestRead()).snapshot,
  findSnapshotItem: createLocalPhotoSnapshotLookup(),
  readReceipt: id => browserLocalCachePorts.readReceipt(id),
  matchPhoto: async (...args) => {
    if (typeof window !== 'undefined' && 'HavanaNativePhotos' in window) {
      const port = await import('./native-photo-port').catch(() => null);
      if (port) return port.matchNativeAwarePhoto(...args);
    }
    return browserLocalCachePorts.matchPhoto(args[0]);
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
  if (!options.ports && access.mode === 'offline' && access.offlineOptIn === true &&
      typeof window !== 'undefined' && 'HavanaNativePhotos' in window) {
    const port = await import('./native-photo-port').catch(() => null);
    if (port) {
      const epoch = nativeManifestEpoch;
      nativeManifest ??= port.loadNativePhotoCatalog<{items:LocalPhotoRecord[]}>()
        .then(saved => saved && Array.isArray(saved.data.items)
          ? new Map(saved.data.items.map(record => [record.key, record])) : null)
        .catch(() => null);
      const saved = await nativeManifest;
      if (!saved) nativeManifest = null;
      if (epoch !== nativeManifestEpoch) return { status: 'miss', reason: 'catalog-changed' };
      const verified = saved?.get(item.key);
      if (verified && verified.accountId === item.accountId &&
          verified.mimeType.startsWith('image/') && !verified.trashedAt &&
          verified.driveModifiedAt === item.driveModifiedAt && verified.uploadedAt === item.uploadedAt) {
        const native = await port.readConfirmedNativePhoto(item, kind);
        if (native && epoch === nativeManifestEpoch) {
          try {
            const blob = await readBoundedImageBlob(native, LOCAL_FIRST_MAX_IMAGE_BYTES);
            if (blob.type.startsWith('image/') && blob.size > 0) {
              const create = options.createObjectUrl ?? (value => URL.createObjectURL(value));
              return { status: 'hit', url: create(blob) };
            }
          } catch { /* Existing browser receipt remains available. */ }
        }
      }
    }
  }
  if (!options.ports && typeof window !== 'undefined' && 'HavanaNativePhotos' in window &&
      access.mode === 'authenticated' && access.sessionConfirmed === true &&
      item.key === access.catalogItem.key && item.accountId === access.catalogItem.accountId &&
      item.mimeType.startsWith('image/') && !item.trashedAt &&
      item.driveModifiedAt === access.catalogItem.driveModifiedAt &&
      item.uploadedAt === access.catalogItem.uploadedAt) {
    const native = await import('./native-photo-port').then(port =>
      port.readConfirmedNativePhoto(item, kind)).catch(() => undefined);
    if (native) {
      try {
        const blob = await readBoundedImageBlob(native, LOCAL_FIRST_MAX_IMAGE_BYTES);
        if (blob.type.startsWith('image/') && blob.size > 0) {
          const create = options.createObjectUrl ?? (value => URL.createObjectURL(value));
          return { status: 'hit', url: create(blob) };
        }
      } catch { /* Fall back to the verified browser receipt. */ }
    }
  }
  const result = await readVerifiedLocalPhoto(item, kind, access, options.ports ?? normalPorts);
  if (result.status !== 'hit') return { status: 'miss', reason: result.status };
  try {
    // Do not materialize an oversized or corrupt cached body before rejecting it.
    const blob = await readBoundedImageBlob(result.response,result.expectedBytes);
    if (!blob.type.startsWith('image/') || blob.size !== result.expectedBytes ||
        blob.size > LOCAL_FIRST_MAX_IMAGE_BYTES) {
      return { status: 'miss', reason: 'invalid-image-blob' };
    }
    const create = options.createObjectUrl ?? (blobValue => URL.createObjectURL(blobValue));
    return { status: 'hit', url: create(blob) };
  } catch (error) {
    return { status: 'miss', reason: error instanceof Error && /^offline_/.test(error.message) ? 'invalid-image-blob' : 'decode-unavailable' };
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


/** Coalesce settings and catalog with ordinary gallery reads; do not ask the
 * native photo bridge to treat generated previews as official copies. */
export function readLocalGeneratedDrimePreview(item:LocalPhotoRecord,current:()=>boolean):Promise<Blob|null>{
  return readGeneratedDrimePreview(item,current,{...normalPorts,matchPhoto:browserLocalCachePorts.matchPhoto});
}
