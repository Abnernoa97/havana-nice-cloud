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
import type { NativePhotoReadOptions } from './receipt-policy';
import { nativePhotoReadEpoch, resetNativePhotoReader, refreshNativePhotoReader } from './native-photo-reader-state';

export type ThumbnailObjectUrlResult =
  | { status: 'hit'; url: string }
  | { status: 'miss'; reason: string };

export const NATIVE_GALLERY_COPIES_CLEARED = 'hn-native-gallery-copies-cleared';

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

/** Adopt only a successfully committed local catalog, without invalidating
 * its existing settings read or extending its cross-tab freshness window.
 * Unchanged receipts and image URLs are untouched. No SQL/network or bytes. */
export function publishThumbnailManifest(snapshot: NonNullable<Awaited<ReturnType<LocalCacheReadPorts['readSnapshot']>>>): void {
  if(typeof window!=='undefined'&&window.HavanaNativeUploads?.supportsNativeCatalogAuthority?.()===true)
    refreshNativePhotoReader(snapshot.data.items);
  else resetNativePhotoReader();
  const previous = manifest;
  if (!previous || Date.now() >= previous.expires) return;
  const promise = previous.promise.then(({ settings }) => ({ settings, snapshot }));
  void promise.catch(() => {});
  manifest = { expires: previous.expires, promise };
}

export function clearThumbnailManifest(): void {
  manifest = null; // Do NOT delete IndexedDB receipts or photo Cache Storage.
  resetNativePhotoReader();
}

// Explicit cleanup uses one owner; PWA without bridge retains its old behavior.
export async function clearPhotoCopiesIncludingNative(clearWeb: () => Promise<void>, release = false): Promise<void> {
  clearThumbnailManifest();
  if (typeof window === 'undefined' || !('HavanaNativePhotos' in window)) return clearWeb();
  window.dispatchEvent(new Event(NATIVE_GALLERY_COPIES_CLEARED));
  const results = await Promise.allSettled([clearWeb(), import('./native-photo-port').then(port => port.clearNativePhotoCopies(release))]);
  if (results.some(result => result.status === 'rejected')) throw Error('offline_clear_failed');
  const native = results[1];
  if (native.status === 'fulfilled') await native.value?.();
  clearThumbnailManifest();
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
    nativeRead?:NativePhotoReadOptions;
  } = {},
): Promise<ThumbnailObjectUrlResult> {
  const cancelled=()=>options.nativeRead?.signal?.aborted===true;
  if(cancelled())return {status:'miss',reason:'cancelled'};
  const nativeOnly=!options.ports&&typeof window!=='undefined'&&window.HavanaNativeUploads?.supportsNativePhotoQueue?.()===true;
  if (!options.ports && typeof window !== 'undefined' && 'HavanaNativePhotos' in window) {
    const current = nativePhotoReadEpoch();
    const port = await import('./native-photo-port').catch(() => null);
    if (cancelled()||current !== nativePhotoReadEpoch()) return {status:'miss',reason:'catalog-changed'};
    const native = await port?.readNativePhotoBlob(item,kind,access,options.nativeRead);
    if (cancelled()||current !== nativePhotoReadEpoch() || native?.status === 'invalidated') return {status:'miss',reason:'catalog-changed'};
    if (native?.status === 'hit') {
      const create = options.createObjectUrl ?? (value => URL.createObjectURL(value));
      return { status: 'hit', url: create(native.blob) };
    }
  }
  // The activated Android queue has one durable owner. A missing or denied
  // native receipt may use the existing authenticated online source, but a
  // stale browser copy must never stand in for verified native persistence.
  if(nativeOnly)return {status:'miss',reason:'native-copy-not-confirmed'};
  const result = await readVerifiedLocalPhoto(item, kind, access, options.ports ?? normalPorts);
  if (result.status !== 'hit') {
    if(kind==='thumbnail'&&!options.ports&&['not-prepared','missing','stale'].includes(result.status)){
      const epoch=nativePhotoReadEpoch();
      const generated=await readGeneratedDrimePreview(item,()=>epoch===nativePhotoReadEpoch(),{...normalPorts,matchPhoto:browserLocalCachePorts.matchPhoto},access.mode==='offline'&&access.offlineOptIn);
      if(generated&&epoch===nativePhotoReadEpoch())return {status:'hit',url:(options.createObjectUrl??URL.createObjectURL)(generated)};
    }
    return { status: 'miss', reason: result.status };
  }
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
export async function readLocalGeneratedDrimePreview(item:LocalPhotoRecord,current:()=>boolean):Promise<Blob|null>{
  if(typeof window!=='undefined'&&window.HavanaNativeUploads?.supportsNativePhotoQueue?.()===true){
    // This online recovery caller already supplies the authenticated catalog
    // item. Recheck the normal native authorization/identity path (including
    // separate grid receipts); never restore the old browser grid.
    const epoch=nativePhotoReadEpoch();
    if(!current()||!('HavanaNativePhotos' in window))return null;
    const port=await import('./native-photo-port').catch(()=>null);
    if(!current()||epoch!==nativePhotoReadEpoch())return null;
    const result=await port?.readNativePhotoBlob(item,'thumbnail',{mode:'authenticated',sessionConfirmed:true,catalogItem:item});
    return current()&&epoch===nativePhotoReadEpoch()&&result?.status==='hit'?result.blob:null;
  }
  return readGeneratedDrimePreview(item,current,{...normalPorts,matchPhoto:browserLocalCachePorts.matchPhoto});
}
