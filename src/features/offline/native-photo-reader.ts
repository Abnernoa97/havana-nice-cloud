import { LOCAL_FIRST_MAX_IMAGE_BYTES, sameLocalPhotoVersion, type LocalPhotoAccess, type LocalPhotoKind, type LocalPhotoRecord } from './cache';
import { nativePhotoKey } from './native-photo-identity';
import { readBoundedImageBlob } from './photo-source-validation';
import { nativePhotoReadEpoch, readNativePhotoManifest, discardNativePhotoManifest } from './native-photo-reader-state';

type NativeRead = { status: 'hit'; blob: Blob } | { status: 'miss' | 'invalidated' };
type NativePhotoReadPort = {
  loadNativePhotoCatalog<T>():Promise<{data:T;etag:string}|null>;
  readConfirmedNativePhoto(item:LocalPhotoRecord,kind:LocalPhotoKind):Promise<Response|undefined>;
};

function visible(item: LocalPhotoRecord): boolean {
  return !!item?.key && !!item.accountId && item.mimeType?.startsWith('image/') === true && !item.trashedAt;
}

/** One authorization path for native reads. The manifest contains identities,
 * not bodies. A reset invalidates even a read already decoding its body. */
export async function readNativePhotoBlob(
  item: LocalPhotoRecord, kind: LocalPhotoKind, access: LocalPhotoAccess, port: NativePhotoReadPort,
): Promise<NativeRead> {
  if (typeof window === 'undefined' || !('HavanaNativePhotos' in window) ||
      !visible(item) || !['thumbnail', 'preview'].includes(kind)) return { status: 'miss' };
  const current = nativePhotoReadEpoch();
  try {
    let authorized: LocalPhotoRecord | undefined;
    if (access.mode === 'authenticated' && access.sessionConfirmed === true) {
      authorized = access.catalogItem;
    } else if (access.mode === 'offline' && access.offlineOptIn === true) {
      const pending = readNativePhotoManifest(() => port.loadNativePhotoCatalog<{items:LocalPhotoRecord[]}>()
        .then(saved => {
          if (!saved || !Array.isArray(saved.data.items)) return null;
          const index = new Map<string,LocalPhotoRecord>();
          for (const record of saved.data.items) {
            if (!visible(record)) continue;
            const key = nativePhotoKey(record, 'thumbnail');
            if (key) index.set(key, record);
          }
          return index;
        }).catch(() => null));
      const saved = await pending;
      if (current !== nativePhotoReadEpoch()) return { status: 'invalidated' };
      if (!saved) discardNativePhotoManifest(pending);
      authorized = saved?.get(nativePhotoKey(item, 'thumbnail') ?? '');
    }
    if (!authorized || !visible(authorized) || !sameLocalPhotoVersion(item, authorized) ||
        authorized.driveModifiedAt !== item.driveModifiedAt || authorized.uploadedAt !== item.uploadedAt)
      return { status: 'miss' };
    const response = await port.readConfirmedNativePhoto(item, kind);
    if (current !== nativePhotoReadEpoch()) return { status: 'invalidated' };
    if (!response) return { status: 'miss' };
    const blob = await readBoundedImageBlob(response, LOCAL_FIRST_MAX_IMAGE_BYTES);
    if (current !== nativePhotoReadEpoch()) return { status: 'invalidated' };
    if (blob.type.startsWith('image/') && blob.size > 0) return { status: 'hit', blob };
  } catch { /* The existing browser verifier remains the fallback. */ }
  return { status: current === nativePhotoReadEpoch() ? 'miss' : 'invalidated' };
}
