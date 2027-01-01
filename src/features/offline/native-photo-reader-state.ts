import { gridRetentionIdentity, isVisibleThumbnailMedia, type LocalPhotoRecord, type NativePhotoReadOptions } from './receipt-policy';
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

// Coalesce only concurrent reads of the exact authorized thumbnail. Each tile
// keeps its own cancellation and priority; no shared object URL or disk write.
// A reset aborts all old flights and no rejected/missing result is cached.
type ThumbnailFlight = {
  controller:AbortController;
  subscribers:Set<()=>number>;
  promise:Promise<Blob|null>;
  settled:boolean;
};
const MAX_THUMBNAIL_FLIGHTS=64;
const thumbnailFlights=new Map<string,ThumbnailFlight>();
export function joinNativeThumbnailRead(key:string,expectedEpoch:number,options:NativePhotoReadOptions,
  load:(shared:NativePhotoReadOptions)=>Promise<Blob|null>):Promise<Blob|null>{
  if(expectedEpoch!==epoch||options.signal?.aborted)return Promise.resolve(null);
  let flight=thumbnailFlights.get(key);
  if(!flight||flight.controller.signal.aborted){
    if(thumbnailFlights.size>=MAX_THUMBNAIL_FLIGHTS)return load(options);
    const controller=new AbortController();
    const subscribers=new Set<()=>number>();
    const created:ThumbnailFlight={controller,subscribers,settled:false,promise:Promise.resolve(null)};
    const priority=()=>{
      let rank=0;
      for(const get of subscribers){
        try{const value=get();if(Number.isFinite(value))rank=Math.max(rank,value);}catch{/* scheduling hint only */}
      }
      return rank;
    };
    created.promise=Promise.resolve().then(()=>controller.signal.aborted?null:load({signal:controller.signal,priority}))
      .catch(()=>null).finally(()=>{
        created.settled=true;
        if(thumbnailFlights.get(key)===created)thumbnailFlights.delete(key);
      });
    flight=created;thumbnailFlights.set(key,created);
  }
  const active=flight;
  return new Promise(resolve=>{
    const rank=()=>options.priority?.()??2;
    active.subscribers.add(rank);
    let done=false;
    const finish=(blob:Blob|null)=>{
      if(done)return;
      done=true;
      options.signal?.removeEventListener('abort',abort);
      active.controller.signal.removeEventListener('abort',abort);
      active.subscribers.delete(rank);
      if(!active.settled&&!active.subscribers.size){
        if(thumbnailFlights.get(key)===active)thumbnailFlights.delete(key);
        active.controller.abort();
      }
      resolve(expectedEpoch===epoch&&!options.signal?.aborted?blob:null);
    };
    const abort=()=>finish(null);
    options.signal?.addEventListener('abort',abort,{once:true});
    active.controller.signal.addEventListener('abort',abort,{once:true});
    if(options.signal?.aborted||active.controller.signal.aborted)abort();
    else void active.promise.then(finish);
  });
}

export const nativePhotoReadEpoch = () => epoch;
function invalidateManifestAndFlights():void {
  manifest = null;
  epoch++;
  const flights=Array.from(thumbnailFlights.values());
  thumbnailFlights.clear();
  for(const flight of flights)flight.controller.abort();
}
export function resetNativePhotoReader(): void {
  warmThumbnails.clear();
  warmBytes=0;
  invalidateManifestAndFlights();
}
/** Called only after the current authenticated catalog has committed to its
 * authoritative Android store. Revoke the old manifest and flights even
 * when retaining bytes. The next reader must independently admit the new
 * catalog/access; unchanged RAM entries are not an authorization grant. */
export function refreshNativePhotoReader(records:readonly LocalPhotoRecord[]):void {
  const candidateMediaKeys=new Set<string>();
  const mediaKeyByWarmKey=new Map<string,string>();
  for(const key of warmThumbnails.keys()){
    try{
      const identity=JSON.parse(JSON.parse(key)[0]);
      if(typeof identity[1]==='string'){
        candidateMediaKeys.add(identity[1]);
        mediaKeyByWarmKey.set(key,identity[1]);
      }
    }catch{/* an unrecognized key cannot survive publication */}
  }
  const exact=new Set<string>();
  const seen=new Set<string>();
  const ambiguous=new Set<string>();
  if(candidateMediaKeys.size){
    for(const record of records){
      if(!candidateMediaKeys.has(record?.key))continue;
      if(seen.has(record.key)){ambiguous.add(record.key);continue;}
      seen.add(record.key);
      if(!isVisibleThumbnailMedia(record,'thumbnail'))continue;
      const key=thumbnailMemoryKey(record);
      if(warmThumbnails.has(key))exact.add(key);
    }
  }
  for(const key of warmThumbnails.keys()){
    const mediaKey=mediaKeyByWarmKey.get(key);
    if(!mediaKey||!exact.has(key)||ambiguous.has(mediaKey))discardNativeWarmThumbnail(key);
  }
  invalidateManifestAndFlights();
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
