import type { MediaRecord } from '../../src/services/media-types';

type CachePort=Pick<Cache,'match'|'put'>;
type Wait=(task:Promise<unknown>)=>void;
export const DRIME_EDGE_PREFIX='/api/__hn_drime_thumb_cache/';
const LIMIT=128*1024;
const digest=async(bytes:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
/** Canonical server identity for both edge and admission memory. Keep the existing edge key stable. */
export function drimeDerivativeDescriptor(record:MediaRecord,display=false){
 const t=display?record.drimeDisplayPreview:record.drimeThumbnail;
 if(display&&(!record.mimeType.startsWith('image/')||!record.sha256Checksum||!record.drimeDisplayPreview||!Number.isInteger(record.drimeDisplayPreview.width)||!Number.isInteger(record.drimeDisplayPreview.height)||record.drimeDisplayPreview.width<1||record.drimeDisplayPreview.height<1||record.drimeDisplayPreview.width>1600||record.drimeDisplayPreview.height>1600||record.drimeThumbnail?.remoteId===t?.remoteId||record.drimeThumbnail?.remoteHash===t?.remoteHash))return null;
 if(record.storageProvider!=='drime'||record.accountId!=='drime:primary'||!record.key.startsWith('drime:')||record.trashedAt||record.driveTrashed||!t||
 !/^[1-9][0-9]*$/.test(record.remoteId)||!/^[1-9][0-9]*$/.test(t.remoteId)||record.remoteId===t.remoteId||record.remoteHash===t.remoteHash||
 !/^[A-Za-z0-9_-]{1,512}$/.test(record.remoteHash||'')||!/^[A-Za-z0-9_-]{1,512}$/.test(t.remoteHash)||
 !Number.isSafeInteger(record.size)||record.size<=0||!Number.isSafeInteger(t.size)||t.size<4||t.size>(display?1024*1024:LIMIT)||!/^[a-f0-9]{64}$/.test(t.sha256))return null;
 return {size:t.size,sha:t.sha256,identity:JSON.stringify([record.key,record.accountId,record.remoteId,record.remoteHash,record.size,record.driveModifiedAt||record.uploadedAt,t.remoteId,t.remoteHash,t.size,t.sha256,...(display?['display',record.sha256Checksum,record.drimeDisplayPreview?.width,record.drimeDisplayPreview?.height]:[])])};
}
/** Compare the full immutable receipt against a server-owned catalog record. */
export function matchingDrimeThumbnail(record:MediaRecord,cached:MediaRecord|null):MediaRecord|null{
 const receipt=drimeDerivativeDescriptor(record);
 return cached&&receipt&&drimeDerivativeDescriptor(cached)?.identity===receipt.identity?cached:null;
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
// Only an authenticated, exact current catalog descriptor authorizes revalidation.
// Browser bytes remain private and immediately stale, never fresh after logout.
function revalidationHeaders(tag:string):Headers{
 return new Headers({'etag':tag,'cache-control':'private, no-cache, max-age=0, must-revalidate','vary':'Cookie, X-HN-Drime-Revalidate','x-hn-drime-memory':'HIT'});
}
export function drimeDerivativeReply(bytes:ArrayBuffer,kind:string,edge=false,tag?:string):Response{
 const headers=new Headers({'content-type':'image/jpeg','content-length':String(bytes.byteLength),'cache-control':'private, no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; sandbox",'x-hn-thumbnail-cache':'DRIME','x-hn-drime-memory':kind});
 if(edge)headers.set('x-hn-drime-edge',kind);
 if(tag&&edge){const validated=revalidationHeaders(tag);for(const key of ['etag','cache-control','vary'])headers.set(key,validated.get(key)!);}
 return new Response(bytes,{headers});
}
async function write(cache:CachePort,key:Request,bytes:ArrayBuffer,sha:string){
 // This public directive applies ONLY to the synthetic internal Cache API entry.
 // The authenticated HTTP response never exposes it and the synthetic URL is blocked.
 await cache.put(key,new Response(bytes,{headers:{'content-type':'image/jpeg','content-length':String(bytes.byteLength),'cache-control':'public, max-age=604800, s-maxage=604800, immutable','x-hn-sidecar-sha256':sha}}));
}
/** A recovery hint selects ONLY an existing server-verified JPEG. It is not
 * a catalog credential, cannot create cache entries or call the provider.
 * The caller must already authenticate the private session and establish
 * an actual SQL quota failure; never use this after an authoritative 404.
 * This is last-snapshot recovery, not proof of current catalog membership. */
export function drimeCachedSnapshotHint(record:MediaRecord,display=false):string{
 const d=drimeDerivativeDescriptor(record,display);
 return d?encodeURIComponent(d.identity):'';
}
/** Parse the exact immutable thumbnail descriptor. This locator is not a
 * credential: callers must authenticate, and cold reads verify at Drime. */
export function drimeSnapshotRecord(mediaKey:string,hint:string|null,display=false):MediaRecord|null {
 if(!hint||hint.length>8192)return null;
 try{
  const identity=decodeURIComponent(hint);
  const v=JSON.parse(identity);
  if(!Array.isArray(v)||v.length!==(display?14:10)||v[0]!==mediaKey||v[1]!=='drime:primary'||!mediaKey.startsWith('drime:')||typeof v[5]!=='string'||v[5].length>128)return null;
  if(display&&(v[10]!=='display'||typeof v[11]!=='string'||!/^[a-f0-9]{64}$/.test(v[11])))return null;
  const sidecar={remoteId:v[6],remoteHash:v[7],size:v[8],sha256:v[9]};
  const record={key:v[0],accountId:v[1],storageProvider:'drime',remoteId:v[2],remoteHash:v[3],size:v[4],uploadedAt:v[5],...(display?{mimeType:'image/jpeg',sha256Checksum:v[11],drimeDisplayPreview:{...sidecar,width:v[12],height:v[13]}}:{drimeThumbnail:sidecar})} as unknown as MediaRecord;
  const d=drimeDerivativeDescriptor(record,display);
  return d&&d.identity===identity?record:null;
 }catch{return null;}
}
/** Validate direct derivative locators before any cache or provider access.
 * false: malformed/conflicting hints; null: no receipt; record: exact receipt. */
export function directDrimeDerivativeReceipt(request:Request,url:URL,mediaKey:string,identity:{remoteId:string;remoteHash:string;size:number},display=false):MediaRecord|false|null{
 const headerHint=request.headers.get('x-hn-drime-snapshot');
 // Native and browser video posters cannot set this header. Accept only the
 // same bounded descriptor on thumbnail GET, never an arbitrary URL or token.
 const posterHint=url.searchParams.get('drimePoster');
 if(url.searchParams.has('drimePoster')&&(display||!url.pathname.endsWith('/thumbnail')||url.searchParams.getAll('drimePoster').length!==1||!posterHint||headerHint&&headerHint!==posterHint))return false;
 // Native image loading cannot attach a custom header. The same exact
 // immutable descriptor is accepted on authenticated derivative GETs only.
 const imageHint=url.searchParams.get('drimeImage');
 if(url.searchParams.has('drimeImage')&&(url.searchParams.getAll('drimeImage').length!==1||!imageHint||imageHint.length>8192||posterHint||headerHint&&headerHint!==imageHint))return false;
 const hint=headerHint||posterHint||imageHint;
 if(!hint)return null;
 const media=drimeSnapshotRecord(mediaKey,hint,display);
 if(!media||media.remoteId!==identity.remoteId||media.remoteHash!==identity.remoteHash||media.size!==identity.size)return false;
 return media;
}
export async function readDrimeCachedSnapshot(cache:CachePort,origin:string,mediaKey:string,request:Request):Promise<Response|null>{
 if(request.headers.get('x-hn-offline-sync')!=='1')return null;
 const record=drimeSnapshotRecord(mediaKey,request.headers.get('x-hn-drime-snapshot'));
 if(!record)return null;
 const d=drimeDerivativeDescriptor(record)!;
 try{
  const cached=await cache.match(await cacheKey(origin,d.identity));
  if(!cached||cached.status!==200||cached.headers.get('content-type')!=='image/jpeg'||cached.headers.get('x-hn-sidecar-sha256')!==d.sha||Number(cached.headers.get('content-length'))!==d.size)return null;
  const bytes=await cached.arrayBuffer();
  if(!await valid(bytes,d.size,d.sha))return null;
  return drimeDerivativeReply(bytes,'SNAPSHOT',true);
 }catch{return null;}
}

/** Reuse the existing Cloudflare edge Cache API, independently of Google keys.
 * The caller must authenticate and resolve the current catalog record first.
 * Cold misses retain the existing Drime admission and verification path.
 */
export async function deliverDrimeEdgeThumbnail(cache:CachePort,origin:string,record:MediaRecord,load:()=>Promise<Response>,wait:Wait,display=false,request?:Request):Promise<Response>{
 const d=drimeDerivativeDescriptor(record,display);if(!d)return display?new Response(null,{status:404,headers:{'cache-control':'private, no-store'}}):load();
 const key=await cacheKey(origin,d.identity);
 const revalidate=request?.headers.get('x-hn-drime-revalidate')==='1'&&request.headers.get('x-hn-offline-sync')!=='1';
 // Native images may reuse only the exact immutable authenticated descriptor.
 const params=request?new URL(request.url).searchParams:null;
 const nativeRevalidate=!!params&&request?.headers.get('x-hn-offline-sync')!=='1'&&params.get('drimeImage')===encodeURIComponent(d.identity)&&params.get('drimeId')===record.remoteId&&params.get('drimeHash')===record.remoteHash&&params.get('drimeSize')===String(record.size);
 const tag=(revalidate||nativeRevalidate)?'"hn-drime-'+new URL(key.url).pathname.slice(DRIME_EDGE_PREFIX.length)+'"':undefined;
 // The caller already authenticated and resolved the current record.
 // Matching validators require neither cache body reads nor provider I/O.
 if(revalidate&&tag&&request?.headers.get('if-none-match')===tag)return new Response(null,{status:304,headers:revalidationHeaders(tag)});
 try{
  const cached=await cache.match(key);
  if(cached&&cached.status===200&&cached.headers.get('content-type')==='image/jpeg'&&cached.headers.get('x-hn-sidecar-sha256')===d.sha&&Number(cached.headers.get('content-length'))===d.size){
   const bytes=await cached.arrayBuffer();if(await valid(bytes,d.size,d.sha)){
    if(nativeRevalidate&&tag&&request?.headers.get('if-none-match')===tag)return new Response(null,{status:304,headers:revalidationHeaders(tag)});
    return drimeDerivativeReply(bytes,'HIT',true,tag);
   }
  }
 }catch{/* Edge is expendable; original provider path stays authoritative. */}
 const response=await load();
 if(response.status!==200||response.headers.get('content-type')!=='image/jpeg'||Number(response.headers.get('content-length'))!==d.size)return response;
 const bytes=await response.arrayBuffer();
 if(!await valid(bytes,d.size,d.sha))return new Response(null,{status:502,headers:{'cache-control':'private, no-store'}});
 wait(write(cache,key,bytes.slice(0),d.sha).catch(()=>{}));
 return drimeDerivativeReply(bytes,'MISS',true,tag);
}
/** Seed the same edge entry from the exact JPEG already supplied during a
 * successfully catalogued upload. No provider request, SQL or upload mutation. */
export async function seedDrimeEdgeThumbnail(cache:CachePort,origin:string,record:MediaRecord,encoded:unknown):Promise<void>{
 const d=drimeDerivativeDescriptor(record);
 if(!d||typeof encoded!=='string'||encoded.length>Math.ceil(LIMIT/3)*4||!/^[-+A-Za-z0-9/]*={0,2}$/.test(encoded))return;
 try{
  const bytes=Uint8Array.from(atob(encoded),v=>v.charCodeAt(0)).buffer;
  if(!await valid(bytes,d.size,d.sha))return;
  await write(cache,await cacheKey(origin,d.identity),bytes,d.sha);
 }catch{/* Optimization only: never affect an already committed upload. */}
}
