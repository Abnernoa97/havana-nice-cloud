import { gridRetentionIdentity, type LocalPhotoRecord } from './receipt-policy';
import { nativePhotoKey } from './native-photo-identity';

type Manifest = Map<string,LocalPhotoRecord>;
let manifest: Promise<Manifest|null>|null = null;
let epoch = 0;

// Volatile working set of verified Android thumbnail bytes. Never stores
// originals, previews, credentials, misses or object URLs. The native private
// receipt stays the durable owner; no second disk/browser cache.
const MAX_WARM_BYTES = 24 * 1024 * 1024;
const MAX_WARM_ENTRIES = 512;
const MAX_WARM_THUMBNAIL = 128 * 1024;
const warmThumbnails = new Map<string,Blob>();
let warmBytes = 0;
export function thumbnailMemoryKey(item:LocalPhotoRecord):string {
  const key=nativePhotoKey(item,'thumbnail');
  return key?JSON.stringify([key,item.mimeType,item.uploadedAt,item.driveModifiedAt??null,gridRetentionIdentity(item)]):'';
}
/** Presence is only a scheduling hint, never permission to expose bytes. */
export function hasWarmNativeThumbnail(item:LocalPhotoRecord):boolean {
  return warmThumbnails.has(thumbnailMemoryKey(item));
}
export function discardWarmNativeThumbnail(item:LocalPhotoRecord):void {
  discardNativeWarmThumbnail(thumbnailMemoryKey(item));
}
export function getNativeWarmThumbnail(key:string,expectedEpoch:number):Blob|null {
  if(expectedEpoch!==epoch)return null;
  const blob=warmThumbnails.get(key);
  if(!blob)return null;
  warmThumbnails.delete(key);
  warmThumbnails.set(key,blob);
  return blob;
}
export function discardNativeWarmThumbnail(key:string):void {
  const blob=warmThumbnails.get(key);
  if(blob){warmThumbnails.delete(key);warmBytes-=blob.size;}
}
export function putNativeWarmThumbnail(key:string,blob:Blob,expectedEpoch:number):void {
  if(expectedEpoch!==epoch||!key||blob.size<1||blob.size>MAX_WARM_THUMBNAIL||!blob.type.startsWith('image/'))return;
  discardNativeWarmThumbnail(key);
  warmThumbnails.set(key,blob);
  warmBytes+=blob.size;
  while(warmBytes>MAX_WARM_BYTES||warmThumbnails.size>MAX_WARM_ENTRIES){
    const oldest=warmThumbnails.keys().next().value;
    if(oldest===undefined)break;
    discardNativeWarmThumbnail(oldest);
  }
}

export const nativePhotoReadEpoch = () => epoch;
export function resetNativePhotoReader(): void {
  manifest = null;
  warmThumbnails.clear();
  warmBytes=0;
  epoch++;
}
export function readNativePhotoManifest(load:()=>Promise<Manifest|null>):Promise<Manifest|null>{
  return manifest ??= load();
}
/** Reuse the exact catalog just admitted from Android. A logout/reset or an
 * already-started reader owns its own epoch; never overwrite it. */
export function primeNativePhotoManifest(index:Manifest, expectedEpoch:number):boolean {
  if(expectedEpoch!==epoch || manifest!==null)return false;
  manifest=Promise.resolve(index);
  return true;
}
export function discardNativePhotoManifest(pending:Promise<Manifest|null>):void {
  if (manifest === pending) manifest = null;
}
