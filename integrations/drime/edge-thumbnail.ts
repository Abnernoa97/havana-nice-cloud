import type { MediaRecord } from '../../src/services/media-types';

type CachePort=Pick<Cache,'match'|'put'>;
type Wait=(task:Promise<unknown>)=>void;
export const DRIME_EDGE_PREFIX='/api/__hn_drime_thumb_cache/';
const LIMIT=128*1024;
const digest=async(bytes:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
function descriptor(record:MediaRecord,display=false){
 const t=display?record.drimeDisplayPreview:record.drimeThumbnail;
 if(display&&(!record.mimeType.startsWith('image/')||!record.sha256Checksum||!record.drimeDisplayPreview||record.drimeDisplayPreview.width<1||record.drimeDisplayPreview.height<1||record.drimeDisplayPreview.width>1600||record.drimeDisplayPreview.height>1600||record.drimeThumbnail?.remoteId===t?.remoteId||record.drimeThumbnail?.remoteHash===t?.remoteHash))return null;
 if(record.storageProvider!=='drime'||record.accountId!=='drime:primary'||!record.key.startsWith('drime:')||record.trashedAt||record.driveTrashed||!t||
 !/^[1-9][0-9]*$/.test(record.remoteId)||!/^[1-9][0-9]*$/.test(t.remoteId)||record.remoteId===t.remoteId||record.remoteHash===t.remoteHash||
 !/^[A-Za-z0-9_-]{1,512}$/.test(record.remoteHash||'')||!/^[A-Za-z0-9_-]{1,512}$/.test(t.remoteHash)||
 !Number.isSafeInteger(record.size)||record.size<=0||!Number.isSafeInteger(t.size)||t.size<4||t.size>(display?1024*1024:LIMIT)||!/^[a-f0-9]{64}$/.test(t.sha256))return null;
 return {size:t.size,sha:t.sha256,identity:JSON.stringify([record.key,record.accountId,record.remoteId,record.remoteHash,record.size,record.driveModifiedAt||record.uploadedAt,t.remoteId,t.remoteHash,t.size,t.sha256,...(display?['display',record.sha256Checksum,record.drimeDisplayPreview?.width,record.drimeDisplayPreview?.height]:[])])};
}
async function cacheKey(origin:string,identity:string):Promise<Request>{
 const encoded=new TextEncoder().encode(identity);
 const bytes=new ArrayBuffer(encoded.byteLength);new Uint8Array(bytes).set(encoded);
 return new Request(origin+DRIME_EDGE_PREFIX+await digest(bytes));
}
async function valid(bytes:ArrayBuffer,size:number,sha:string){
 const b=new Uint8Array(bytes);
 return b.length===size&&b.length>=4&&b[0]===255&&b[1]===216&&b[b.length-2]===255&&b[b.length-1]===217&&await digest(bytes)===sha;
}
function clientReply(bytes:ArrayBuffer,kind:string):Response{
 return new Response(bytes,{headers:{'content-type':'image/jpeg','content-length':String(bytes.byteLength),'cache-control':'private, no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; sandbox",'x-hn-thumbnail-cache':'DRIME','x-hn-drime-memory':kind,'x-hn-drime-edge':kind}});
}
async function readExisting(cache:CachePort,key:Request,d:{size:number;sha:string},kind='HIT'):Promise<Response|null>{
 try{
  const cached=await cache.match(key);
  if(cached&&cached.status===200&&cached.headers.get('content-type')==='image/jpeg'&&cached.headers.get('x-hn-sidecar-sha256')===d.sha&&Number(cached.headers.get('content-length'))===d.size){
   const bytes=await cached.arrayBuffer();if(await valid(bytes,d.size,d.sha))return clientReply(bytes,kind);
  }
 }catch{/* An unavailable cache is not authority for a remote fetch. */}
 return null;
}
async function write(cache:CachePort,key:Request,bytes:ArrayBuffer,sha:string){
 // This public directive applies ONLY to the synthetic internal Cache API entry.
 // The authenticated HTTP response never exposes it and the synthetic URL is blocked.
 await cache.put(key,new Response(bytes,{headers:{'content-type':'image/jpeg','content-length':String(bytes.byteLength),'cache-control':'public, max-age=604800, s-maxage=604800, immutable','x-hn-sidecar-sha256':sha}}));
}
/** Reuse the existing Cloudflare edge Cache API, independently of Google keys.
 * The caller must authenticate and resolve the current catalog record first.
 * Cold misses retain the existing Drime admission and verification path.
 */
export async function deliverDrimeEdgeThumbnail(cache:CachePort,origin:string,record:MediaRecord,load:()=>Promise<Response>,wait:Wait,display=false):Promise<Response>{
 const d=descriptor(record,display);if(!d)return display?new Response(null,{status:404,headers:{'cache-control':'private, no-store'}}):load();
 const key=await cacheKey(origin,d.identity);
 const hit=await readExisting(cache,key,d);
 if(hit)return hit;
 const response=await load();
 if(response.status!==200||response.headers.get('content-type')!=='image/jpeg'||Number(response.headers.get('content-length'))!==d.size)return response;
 const bytes=await response.arrayBuffer();
 if(!await valid(bytes,d.size,d.sha))return new Response(null,{status:502,headers:{'cache-control':'private, no-store'}});
 wait(write(cache,key,bytes.slice(0),d.sha).catch(()=>{}));
 return clientReply(bytes,'MISS');
}
/** Seed the same edge entry from the exact JPEG already supplied during a
 * successfully catalogued upload. No provider request, SQL or upload mutation. */
export async function seedDrimeEdgeThumbnail(cache:CachePort,origin:string,record:MediaRecord,encoded:unknown):Promise<void>{
 const d=descriptor(record);
 if(!d||typeof encoded!=='string'||encoded.length>Math.ceil(LIMIT/3)*4||!/^[-+A-Za-z0-9/]*={0,2}$/.test(encoded))return;
 try{
  const bytes=Uint8Array.from(atob(encoded),v=>v.charCodeAt(0)).buffer;
  if(!await valid(bytes,d.size,d.sha))return;
  await write(cache,await cacheKey(origin,d.identity),bytes,d.sha);
 }catch{/* Optimization only: never affect an already committed upload. */}
}


// Recovery is deliberately CACHE ONLY. A client locator can select only
// the exact immutable entry previously seeded by the authenticated server.
// It never constructs a MediaRecord for provider access, issues a token,
// downloads an original, writes cache, or accepts a new remote identity.
function recoveryDescriptor(key:string,version:string|null,claim:string|null){
 if(!/^drime:[a-f0-9-]{36}$/i.test(key)||!version||version.length>128||!claim||claim.length>4096)return null;
 try{
  const fields=JSON.parse(decodeURIComponent(claim));
  if(!Array.isArray(fields)||fields.length!==10)return null;
  const [k,account,id,hash,size,revision,thumbId,thumbHash,thumbSize,sha]=fields;
  const remote=(x:unknown)=>typeof x==='string'&&/^[1-9][0-9]*$/.test(x)&&Number.isSafeInteger(Number(x));
  const locator=(x:unknown)=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,512}$/.test(x);
  if(k!==key||account!=='drime:primary'||revision!==version||!remote(id)||!remote(thumbId)||id===thumbId||
     !locator(hash)||!locator(thumbHash)||hash===thumbHash||!Number.isSafeInteger(size)||size<=0||
     !Number.isSafeInteger(thumbSize)||thumbSize<4||thumbSize>LIMIT||typeof sha!=='string'||!/^[a-f0-9]{64}$/.test(sha))return null;
  return {identity:JSON.stringify(fields),size:thumbSize as number,sha};
 }catch{return null;}
}
function recoveryFailure(status:number,kind:string){
 return new Response(null,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff','x-hn-drime-edge':kind}});
}
/** Authenticated Worker route only. A positive live lookup remains decisive.
 * A brief circuit opens ONLY on the catalog's confirmed daily quota error.
 * In that period, previously cached derivatives have the same stale-copy
 * semantics as the opted-in local snapshot; no full media or mutations.
 */
export class DrimeCachedThumbnailRecovery {
 private until=0;
 async read(cache:CachePort,origin:string,key:string,version:string|null,claim:string|null,
   readRecord:()=>Promise<MediaRecord|null>,readLive:(record:MediaRecord)=>Promise<Response>,
   quotaFailure:(error:unknown)=>boolean,now=Date.now()):Promise<Response>{
  const d=recoveryDescriptor(key,version,claim);
  if(!d)return recoveryFailure(400,'RECOVERY-INVALID');
  if(now>=this.until){
   let current:MediaRecord|null;
   try{current=await readRecord();}
   catch(error){
    if(!quotaFailure(error))return recoveryFailure(503,'RECOVERY-UNAVAILABLE');
    const date=new Date(now);
    const reset=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()+1);
    this.until=Math.min(now+60_000,reset);
    return await readExisting(cache,await cacheKey(origin,d.identity),d,'RECOVERY')??recoveryFailure(404,'RECOVERY-MISS');
   }
   // Never replace an authoritative absence, trash state or different
   // revision with an old cache response, even if the locator is valid.
   if(!current||descriptor(current)?.identity!==d.identity)return recoveryFailure(404,'RECOVERY-NOT-CURRENT');
   return readLive(current);
  }
  // Cache misses do not stop the rest of the visible gallery: there is no
  // retry, provider call, original fallback or SQL per cached tile.
  return await readExisting(cache,await cacheKey(origin,d.identity),d,'RECOVERY')??recoveryFailure(404,'RECOVERY-MISS');
 }
}
export const drimeCachedThumbnailRecovery=new DrimeCachedThumbnailRecovery();
