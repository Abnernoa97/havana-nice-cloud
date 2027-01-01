import { MAX_RESPONSE, sameLocalPhotoVersion, isVisibleThumbnailMedia, gridRetentionIdentity, nativeGridThumbnailRecord, type LocalPhotoAccess, type LocalPhotoKind, type LocalPhotoRecord, type NativePhotoReadOptions } from './receipt-policy';
import { nativePhotoKey } from './native-photo-identity';
import { readBoundedImageBlob } from './photo-source-validation';
import { nativePhotoReadEpoch, readNativePhotoManifest, discardNativePhotoManifest, canSpeculativelyReadNativeThumbnail, thumbnailMemoryKey, getNativeWarmThumbnail, putNativeWarmThumbnail, joinNativeThumbnailRead } from './native-photo-reader-state';

type NativeRead = { status: 'hit'; blob: Blob } | { status: 'miss' | 'invalidated' };
type NativePhotoReadPort = {
  loadNativePhotoCatalog<T>():Promise<{data:T;etag:string}|null>;
  readConfirmedNativePhoto(item:LocalPhotoRecord,kind:LocalPhotoKind,options?:NativePhotoReadOptions):Promise<Response|undefined>;
};

/** Same exact account/version index for the initial authorized snapshot and
 * subsequent gallery reads. No media bodies or persistent cache are created. */
export function indexNativePhotoManifest(records:readonly LocalPhotoRecord[]):Map<string,LocalPhotoRecord>{
  const index=new Map<string,LocalPhotoRecord>();
  for(const record of records){
    if(!isVisibleThumbnailMedia(record,'thumbnail'))continue;
    const key=nativePhotoKey(record,'thumbnail');
    if(key)index.set(key,record);
  }
  return index;
}

/** One authorization path for native reads. The manifest contains identities,
 * not bodies. A reset invalidates even a read already decoding its body. */
export async function readNativePhotoBlob(
  item: LocalPhotoRecord, kind: LocalPhotoKind, access: LocalPhotoAccess, port: NativePhotoReadPort, options:NativePhotoReadOptions={},
): Promise<NativeRead> {
  if (typeof window === 'undefined' || !('HavanaNativePhotos' in window) ||
      !isVisibleThumbnailMedia(item,kind) || !['thumbnail', 'preview'].includes(kind)) return { status: 'miss' };
  if(options.speculative&&(kind!=='thumbnail'||!canSpeculativelyReadNativeThumbnail(item,access)))return {status:'miss'};
  const current = nativePhotoReadEpoch();
  const invalidated=()=>options.signal?.aborted===true||current!==nativePhotoReadEpoch();
  if(invalidated())return {status:'invalidated'};
  try {
    let authorized: LocalPhotoRecord | undefined;
    if (access.mode === 'authenticated' && access.sessionConfirmed === true) {
      authorized = access.catalogItem;
    } else if (access.mode === 'offline' && access.offlineOptIn === true) {
      const pending = readNativePhotoManifest(() => port.loadNativePhotoCatalog<{items:LocalPhotoRecord[]}>()
        .then(saved => {
          if (!saved || !Array.isArray(saved.data.items)) return null;
          return indexNativePhotoManifest(saved.data.items);
        }).catch(() => null));
      const saved = await pending;
      if (invalidated()) return { status: 'invalidated' };
      if (!saved) discardNativePhotoManifest(pending);
      authorized = saved?.get(nativePhotoKey(item, 'thumbnail') ?? '');
    }
    if (!authorized || !isVisibleThumbnailMedia(authorized,kind) || !sameLocalPhotoVersion(item, authorized) ||
        authorized.driveModifiedAt !== item.driveModifiedAt || authorized.uploadedAt !== item.uploadedAt)
      return { status: 'miss' };
    const warmKey=kind==='thumbnail'?thumbnailMemoryKey(item):'';
    if(warmKey&&warmKey===thumbnailMemoryKey(authorized)){
      const cached=getNativeWarmThumbnail(warmKey,current);
      if(cached&&!invalidated())return {status:'hit',blob:cached};
    }
    const admittedRecord=authorized;
    const admittedWarmKey=warmKey&&warmKey===thumbnailMemoryKey(admittedRecord)?warmKey:'';
    const readBody=async(readOptions:NativePhotoReadOptions):Promise<Blob|null>=>{
      const stale=()=>readOptions.signal?.aborted===true||current!==nativePhotoReadEpoch();
      let response = await port.readConfirmedNativePhoto(item,kind,readOptions);
      let maxBytes=MAX_RESPONSE;
      if(!response&&kind==='thumbnail'&&!stale()){
        const proof=gridRetentionIdentity(item);
        if(proof&&proof===gridRetentionIdentity(admittedRecord)){
          const derived=await nativeGridThumbnailRecord(item);
          if(derived&&!stale()){
            response=await port.readConfirmedNativePhoto(derived,'thumbnail',readOptions);
            maxBytes=131072;
          }
        }
      }
      if(stale()||!response)return null;
      const blob=await readBoundedImageBlob(response,maxBytes);
      if(stale()||!blob.type.startsWith('image/')||blob.size<1)return null;
      if(admittedWarmKey)putNativeWarmThumbnail(admittedWarmKey,blob,current);
      return blob;
    };
    // Both callers independently pass the existing account/revision gate.
    // Only thumbnail bytes are shared, never previews or originals.
    const blob=admittedWarmKey
      ? await joinNativeThumbnailRead(admittedWarmKey,current,options,readBody)
      : await readBody(options);
    if(invalidated())return {status:'invalidated'};
    if(blob)return {status:'hit',blob};
  } catch { /* The existing browser verifier remains the fallback. */ }
  return { status: invalidated() ? 'invalidated' : 'miss' };
}
