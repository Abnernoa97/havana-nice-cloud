import { gridRetentionIdentity, isVisibleThumbnailMedia, sameLocalPhotoVersion, type LocalPhotoAccess, type LocalPhotoRecord, type NativePhotoReadOptions } from './receipt-policy';
import { nativePhotoKey } from './native-photo-identity';

type Manifest = Map<string,LocalPhotoRecord>;
let manifest: Promise<Manifest|null>|null = null;
let admittedManifest:Manifest|null=null;
let epoch = 0;

// Volatile working set of verified Android thumbnail bytes. Never stores
// originals, previews, credentials or misses. A bounded, revocable display URL
// belongs to each already verified warm blob, not to a second cache. The native private
// receipt stays the durable owner; no second disk/browser cache.
const MAX_WARM_BYTES = 24 * 1024 * 1024;
const MAX_WARM_ENTRIES = 512;
const MAX_WARM_THUMBNAIL = 128 * 1024;
const warmThumbnails = new Map<string,Blob>();
let warmBytes = 0;
type WarmDisplay={url:string;refs:number;retired:boolean;revoked:boolean};
const warmDisplays=new Map<string,WarmDisplay>();
const retiredDisplays=new Set<WarmDisplay>();
function revokeDisplay(entry:WarmDisplay):void {
  if(!entry.revoked){entry.revoked=true;URL.revokeObjectURL(entry.url);}
  retiredDisplays.delete(entry);
}
function retireDisplay(key:string):void {
  const entry=warmDisplays.get(key);
  if(!entry)return;
  warmDisplays.delete(key);entry.retired=true;
  if(entry.refs===0)revokeDisplay(entry);else retiredDisplays.add(entry);
}
export type NativeWarmDisplayLease={url:string;release:()=>void};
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
/** Synchronous display admission is deliberately narrower than the async
 * reader: offline must already have the exact authorized native manifest.
 * Warm bytes alone never grant access; no IO or authorization is initiated. */
function authorizedWarmKey(item:LocalPhotoRecord,access:LocalPhotoAccess):string|null {
  if(!isVisibleThumbnailMedia(item,'thumbnail'))return null;
  const authorized=access.mode==='authenticated'&&access.sessionConfirmed===true?access.catalogItem:
    access.mode==='offline'&&access.offlineOptIn===true?admittedManifest?.get(nativePhotoKey(item,'thumbnail')??''):undefined;
  if(!authorized||!isVisibleThumbnailMedia(authorized,'thumbnail')||!sameLocalPhotoVersion(item,authorized)||
      item.driveModifiedAt!==authorized.driveModifiedAt||item.uploadedAt!==authorized.uploadedAt)return null;
  const key=thumbnailMemoryKey(item);
  return key&&key===thumbnailMemoryKey(authorized)?key:null;
}
export function canSpeculativelyReadNativeThumbnail(item:LocalPhotoRecord,access:LocalPhotoAccess):boolean {
  return authorizedWarmKey(item,access)!==null;
}
export function acquireAuthorizedWarmNativeThumbnail(item:LocalPhotoRecord,access:LocalPhotoAccess):NativeWarmDisplayLease|null {
  const key=authorizedWarmKey(item,access);
  if(!key)return null;
  const blob=getNativeWarmThumbnail(key,epoch);
  if(!blob)return null;
  let entry=warmDisplays.get(key);
  if(!entry){
    try{entry={url:URL.createObjectURL(blob),refs:0,retired:false,revoked:false};}
    catch{return null;}
    warmDisplays.set(key,entry);
  }
  entry.refs++;
  const held=entry;
  let released=false;
  return {url:held.url,release:()=>{
    if(released)return;released=true;held.refs--;
    if(held.retired&&held.refs===0)revokeDisplay(held);
  }};
}
export function discardNativeWarmThumbnail(key:string):void {
  retireDisplay(key);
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
  speculative:boolean;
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
    const created:ThumbnailFlight={controller,subscribers,settled:false,speculative:options.speculative===true,promise:Promise.resolve(null)};
    const priority=()=>{
      let rank=0;
      for(const get of subscribers){
        try{const value=get();if(Number.isFinite(value))rank=Math.max(rank,value);}catch{/* scheduling hint only */}
      }
      return rank;
    };
    created.promise=Promise.resolve().then(()=>controller.signal.aborted?null:load({signal:controller.signal,priority,speculative:created.speculative}))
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
      if(expectedEpoch!==epoch||options.signal?.aborted){resolve(null);return;}
      // A hint is restricted to the small lane. A real tile joining it may
      // still need the normal reader if no small body was available.
      if(!blob&&active.speculative&&!options.speculative&&!active.controller.signal.aborted){
        void joinNativeThumbnailRead(key,expectedEpoch,options,load).then(resolve,()=>resolve(null));
      }else resolve(blob);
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
  admittedManifest=null;
  epoch++;
  const flights=Array.from(thumbnailFlights.values());
  thumbnailFlights.clear();
  for(const flight of flights)flight.controller.abort();
}
export function resetNativePhotoReader(): void {
  // Existing mounted components own their leases until their access/identity
  // changes (or explicit copy-clear event). Do not blank an admitted frame on
  // a routine reconnect. Retired URLs cannot be acquired by a new component.
  for(const key of warmDisplays.keys())retireDisplay(key);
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
  if(manifest)return manifest;
  const pending=load();
  manifest=pending;
  const ticket=epoch;
  void pending.then(index=>{if(epoch===ticket&&manifest===pending)admittedManifest=index;},()=>{});
  return pending;
}
/** Reuse the exact catalog just admitted from Android. A logout/reset or an
 * already-started reader owns its own epoch; never overwrite it. */
export function primeNativePhotoManifest(index:Manifest, expectedEpoch:number):boolean {
  if(expectedEpoch!==epoch || manifest!==null)return false;
  admittedManifest=index;
  manifest=Promise.resolve(index);
  return true;
}
export function discardNativePhotoManifest(pending:Promise<Manifest|null>):void {
  if (manifest === pending) {manifest = null;admittedManifest=null;}
}
