import { LOCAL_FIRST_MAX_IMAGE_BYTES, sameLocalPhotoVersion, type LocalPhotoAccess, type LocalPhotoKind, type LocalPhotoRecord } from './cache';
import { nativePhotoKey } from './native-photo-identity';
import { readBoundedImageBlob } from './photo-source-validation';

type NativeRead = { status: 'hit'; blob: Blob } | { status: 'miss' | 'invalidated' };
type Manifest = Map<string, LocalPhotoRecord>;
let manifest: Promise<Manifest | null> | null = null;
let epoch = 0;

export function resetNativePhotoReader(): void {
  manifest = null;
  epoch++;
}

function visible(item: LocalPhotoRecord): boolean {
  return !!item?.key && !!item.accountId && item.mimeType?.startsWith('image/') === true && !item.trashedAt;
}

/** One authorization path for native reads. The manifest contains identities,
 * not bodies. A reset invalidates even a read already decoding its body. */
export async function readNativePhotoBlob(
  item: LocalPhotoRecord, kind: LocalPhotoKind, access: LocalPhotoAccess,
): Promise<NativeRead> {
  if (typeof window === 'undefined' || !('HavanaNativePhotos' in window) ||
      !visible(item) || !['thumbnail', 'preview'].includes(kind)) return { status: 'miss' };
  const current = epoch;
  try {
    const port = await import('./native-photo-port');
    if (current !== epoch) return { status: 'invalidated' };
    let authorized: LocalPhotoRecord | undefined;
    if (access.mode === 'authenticated' && access.sessionConfirmed === true) {
      authorized = access.catalogItem;
    } else if (access.mode === 'offline' && access.offlineOptIn === true) {
      const pending = manifest ??= port.loadNativePhotoCatalog<{items:LocalPhotoRecord[]}>()
        .then(saved => {
          if (!saved || !Array.isArray(saved.data.items)) return null;
          const index: Manifest = new Map();
          for (const record of saved.data.items) {
            if (!visible(record)) continue;
            const key = nativePhotoKey(record, 'thumbnail');
            if (key) index.set(key, record);
          }
          return index;
        }).catch(() => null);
      const saved = await pending;
      if (current !== epoch) return { status: 'invalidated' };
      if (!saved && manifest === pending) manifest = null;
      authorized = saved?.get(nativePhotoKey(item, 'thumbnail') ?? '');
    }
    if (!authorized || !visible(authorized) || !sameLocalPhotoVersion(item, authorized) ||
        authorized.driveModifiedAt !== item.driveModifiedAt || authorized.uploadedAt !== item.uploadedAt)
      return { status: 'miss' };
    const response = await port.readConfirmedNativePhoto(item, kind);
    if (current !== epoch) return { status: 'invalidated' };
    if (!response) return { status: 'miss' };
    const blob = await readBoundedImageBlob(response, LOCAL_FIRST_MAX_IMAGE_BYTES);
    if (current !== epoch) return { status: 'invalidated' };
    if (blob.type.startsWith('image/') && blob.size > 0) return { status: 'hit', blob };
  } catch { /* The existing browser verifier remains the fallback. */ }
  return { status: current === epoch ? 'miss' : 'invalidated' };
}
