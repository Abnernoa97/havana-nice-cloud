import type { MediaRecord } from '../../src/services/media-types';

export interface DrimeReadService {
  readMedia(remoteHash: string, range?: string): Promise<Response>;
  resolveOriginal?(identity: {remoteId:string;remoteHash:string;size:number},mode?:'thumbnail'): Promise<Response>;
  readThumbnail(identity: {remoteId:string;remoteHash:string;size:number}): Promise<Response>;
  readStoredDisplay?(original:{remoteId:string;remoteHash:string;size:number},preview:NonNullable<MediaRecord['drimeDisplayPreview']>):Promise<Response>;
  readStoredThumbnail?(original:{remoteId:string;remoteHash:string;size:number},thumbnail:NonNullable<MediaRecord['drimeThumbnail']>):Promise<Response>;
}

const safeInline = /^(?:image\/(?:jpeg|png|gif|webp|avif|heic|heif|bmp|tiff)|video\/(?:mp4|webm|quicktime|mpeg|3gpp|x-matroska|x-msvideo)|audio\/(?:mpeg|mp4|aac|wav|ogg|webm|flac))$/i;

// Normalize known raster aliases from the provider, not from browser input.
// Never allow HTML, SVG or arbitrary MIME values as inline media.
export function canonicalInlineMime(value:unknown):string|null{
 if(typeof value!=='string')return null;
 const raw=value.trim().toLowerCase().split(';')[0].trim();
 const aliases:Record<string,string>={'image/jpg':'image/jpeg','image/pjpeg':'image/jpeg','image/x-jpeg':'image/jpeg','image/jfif':'image/jpeg','image/x-png':'image/png','image/x-ms-bmp':'image/bmp','image/x-tiff':'image/tiff'};
 const mime=aliases[raw]||raw;
 return safeInline.test(mime)?mime:null;
}

function failure(error: string, status: number, extra: Record<string,string> = {}): Response {
  return new Response(JSON.stringify({ error }), {
    status, headers: {'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff',...extra},
  });
}

function throttled(response: Response): Response {
  const value = Number(response.headers.get('retry-after') || 60);
  return failure('drime_rate_limited',429,{'retry-after':String(Math.max(1,Math.min(3600,Number.isFinite(value)?Math.ceil(value):60)))});
}

// Provider access is distinct from the authenticated HAVANA session.
// Keep the browser session intact, but carry a bounded numeric reason.
async function upstreamFailure(response:Response,error:string):Promise<Response|null>{
  if(![401,403,404,408,500,502,503,504].includes(response.status))return null;
  if(response.body)await response.body.cancel().catch(()=>{});
  const status=response.status;
  return failure(error,status===401||status===403?502:status,{'x-hn-drime-upstream-status':String(status)});
}

/** Single byte range only. Never relay malformed or multi-range requests. */
function resolveRange(value: string, size: number): {start:number;end:number} | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2]) || size <= 0) return null;
  const left = match[1] ? Number(match[1]) : null;
  const right = match[2] ? Number(match[2]) : null;
  if ((left !== null && !Number.isSafeInteger(left)) || (right !== null && !Number.isSafeInteger(right))) return null;
  if (left === null) {
    if (!right) return null;
    return {start:Math.max(0,size-right),end:size-1};
  }
  if (left >= size || (right !== null && right < left)) return null;
  return {start:left,end:Math.min(right ?? size-1,size-1)};
}

/** Authenticated parent Worker calls this only for a trusted catalog record.
 * Keep provider tokens, signed URLs and response cookies off the client.
 * No writes, full-body buffering, shared edge cache or Google fallback.
 */
export async function deliverDrimeMedia(
  service: DrimeReadService | undefined, record: MediaRecord, requestedRange: string | null, attachment: boolean,
): Promise<Response> {
  if (record.storageProvider !== 'drime' || record.accountId !== 'drime:primary' ||
      !/^[1-9][0-9]*$/.test(record.remoteId) || !Number.isSafeInteger(Number(record.remoteId)) ||
      typeof record.remoteHash !== 'string' || !/^[A-Za-z0-9_-]{1,512}$/.test(record.remoteHash) ||
      !Number.isSafeInteger(record.size) || record.size <= 0) return failure('invalid_drime_record',502);
  if (!service) return failure('drime_unavailable',503);
  const range = requestedRange === null ? null : resolveRange(requestedRange,record.size);
  if (requestedRange !== null && !range) return failure('invalid_range',416,{'content-range':'bytes */'+record.size});
  try {
    const upstream = await service.readMedia(record.remoteHash,range ? 'bytes='+range.start+'-'+range.end : undefined);
    if (upstream.status === 429) { if(upstream.body) await upstream.body.cancel().catch(()=>{}); return throttled(upstream); }
    const rejected=await upstreamFailure(upstream,'drime_media_provider_failed');if(rejected)return rejected;
    const expectedLength = range ? range.end-range.start+1 : record.size;
    const expectedContentRange = range ? 'bytes '+range.start+'-'+range.end+'/'+record.size : null;
    const length = upstream.headers.get('content-length');
    if (upstream.status !== (range ? 206 : 200) || !upstream.body ||
        upstream.headers.get('content-range') !== expectedContentRange ||
        (length !== null && (!/^\d+$/.test(length) || Number(length) !== expectedLength))) {
      if (upstream.body) await upstream.body.cancel().catch(()=>{});
      return failure('drime_media_response_invalid',502);
    }
    const mime = safeInline.test(record.mimeType) ? record.mimeType : 'application/octet-stream';
    const headers = new Headers({
      'content-type':mime,'cache-control':'private, no-store, no-transform','accept-ranges':'bytes',
      'x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; sandbox",
    });
    if (length !== null) headers.set('content-length',length);
    if (expectedContentRange) headers.set('content-range',expectedContentRange);
    if (attachment || mime === 'application/octet-stream') {
      const name = record.name.replace(/[^\x20-\x7e]|[\\"]/g,'_');
      headers.set('content-disposition','attachment; filename="'+name+'"');
    }
    return new Response(upstream.body,{status:upstream.status,headers});
  } catch {
    return failure('drime_media_fetch_failed',502);
  }
}


/** Drime preview and thumbnail use only its own bounded derived image. */
export async function deliverDrimeThumbnail(service: DrimeReadService | undefined, record: MediaRecord): Promise<Response> {
  if (record.storageProvider !== 'drime' || record.accountId !== 'drime:primary' ||
      typeof record.remoteHash !== 'string' || !/^[A-Za-z0-9_-]{1,512}$/.test(record.remoteHash) ||
      !/^[1-9][0-9]*$/.test(record.remoteId) || !Number.isSafeInteger(Number(record.remoteId)) ||
      !Number.isSafeInteger(record.size) || record.size <= 0) return failure('invalid_drime_record',502);
  if (!service) return failure('drime_unavailable',503);
  try {
    const identity={remoteId:record.remoteId,remoteHash:record.remoteHash,size:record.size};
    const r=record.drimeThumbnail
      ? (service.readStoredThumbnail?await service.readStoredThumbnail(identity,record.drimeThumbnail):new Response(null,{status:503}))
      : await service.readThumbnail(identity);
    return await deliverThumbnailResponse(r);
  }catch{return failure('drime_thumbnail_failed',502);}
}

// Single bounded response validator for both legacy and combined provider reads.
async function deliverThumbnailResponse(r:Response):Promise<Response>{
    if(r.status===429){if(r.body)await r.body.cancel().catch(()=>{});return throttled(r);}
    const rejected=await upstreamFailure(r,'drime_thumbnail_provider_failed');if(rejected)return rejected;
    const mime=r.headers.get('content-type')||'';
    const length=r.headers.get('content-length')||'';
    if(r.status!==200||!r.body||!/^image\/(?:jpeg|png|webp|avif|gif)$/.test(mime)||
      !/^\d+$/.test(length)||Number(length)<=0||Number(length)>1024*1024){
      if(r.body)await r.body.cancel().catch(()=>{});
      return failure('drime_thumbnail_unavailable',r.status===404?404:502);
    }
    return new Response(r.body,{headers:{
      'content-type':mime,'content-length':length,'cache-control':'private, no-store',
      'x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; sandbox",
      'x-hn-thumbnail-cache':'DRIME',
    }});
}

/** Screen layer uses the same private response discipline. No thumbnail or
 * original fallback here: the viewer keeps its already decoded base visible. */
export async function deliverDrimeDisplay(service:DrimeReadService|undefined,record:MediaRecord):Promise<Response>{
 const t=record.drimeDisplayPreview;
 if(record.storageProvider!=='drime'||record.accountId!=='drime:primary'||record.trashedAt||record.driveTrashed||!record.mimeType.startsWith('image/')||!record.remoteHash||!t||!service?.readStoredDisplay||t.remoteId===record.remoteId||t.remoteHash===record.remoteHash||t.remoteId===record.drimeThumbnail?.remoteId||t.remoteHash===record.drimeThumbnail?.remoteHash||!Number.isSafeInteger(t.size)||t.size<=0||t.size>1024*1024||!/^[a-f0-9]{64}$/.test(t.sha256))return failure('drime_display_unavailable',404);
 try{
  const r=await service.readStoredDisplay({remoteId:record.remoteId,remoteHash:record.remoteHash,size:record.size},t);
  if(r.status===429){await r.body?.cancel().catch(()=>{});return throttled(r);}
  const rejected=await upstreamFailure(r,'drime_display_provider_failed');if(rejected)return rejected;
  if(r.status!==200||!r.body||r.headers.get('content-type')!=='image/jpeg'||Number(r.headers.get('content-length'))!==t.size){await r.body?.cancel().catch(()=>{});return failure('drime_display_unavailable',r.status===404?404:502);}
  return new Response(r.body,{headers:{'content-type':'image/jpeg','content-length':String(t.size),'cache-control':'private, no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; sandbox"}});
 }catch{return failure('drime_display_failed',502);}
}

/** Direct access to the linked, single-owner Drime workspace. The authenticated
 * HAVANA session authorizes the provider account, not a client catalog row.
 * The provider independently resolves exact identity and returns its own MIME
 * and filename. No SQL, cached catalog metadata, or client-supplied filename.
 * This does not certify current membership in the HAVANA gallery. */
export function drimeDirectIdentity(params:URLSearchParams):{remoteId:string;remoteHash:string;size:number}|null{
 const remoteId=params.get('drimeId')||'',remoteHash=params.get('drimeHash')||'',rawSize=params.get('drimeSize')||'';
 const size=Number(rawSize);
 if(['drimeId','drimeHash','drimeSize'].some(k=>params.getAll(k).length!==1)||! /^[1-9][0-9]{0,15}$/.test(remoteId)||!Number.isSafeInteger(Number(remoteId))||! /^[A-Za-z0-9_-]{1,512}$/.test(remoteHash)||! /^[1-9][0-9]{0,15}$/.test(rawSize)||!Number.isSafeInteger(size))return null;
 return {remoteId,remoteHash,size};
}
/** Exact match against a server-owned, current catalog record, not a client hint.
 * This is the same authenticated provider byte route used for ordinary catalog reads. */
export function drimeCatalogOriginal(record:MediaRecord|null,identity:ReturnType<typeof drimeDirectIdentity>):MediaRecord|null{
 if(!record||!identity||record.storageProvider!=='drime'||record.accountId!=='drime:primary'||
  record.trashedAt||record.driveTrashed||record.remoteId!==identity.remoteId||record.remoteHash!==identity.remoteHash||record.size!==identity.size||
  typeof record.name!=='string'||!record.name.length||record.name.length>255||/^HAVANA-DRIME-(?:THUMB|PREVIEW|TEST)-/i.test(record.name))return null;
 const mimeType=canonicalInlineMime(record.mimeType);
 return mimeType?{...record,mimeType}:null;
}

/** A server-confirmed immutable JPEG receipt already binds the stored bytes to
 * its original. Read the authenticated hash directly; prove exact length,
 * JPEG markers and SHA again. Never pass a client-supplied receipt here. */
export async function deliverDrimeCatalogThumbnail(service:DrimeReadService|undefined,record:MediaRecord):Promise<Response>{
 const t=record.drimeThumbnail;
 if(!service||record.storageProvider!=='drime'||record.accountId!=='drime:primary'||record.trashedAt||record.driveTrashed||
  !t||!t.remoteHash||t.remoteHash===record.remoteHash||t.remoteId===record.remoteId||
  !/^[A-Za-z0-9_-]{1,512}$/.test(t.remoteHash)||!Number.isSafeInteger(t.size)||t.size<4||t.size>128*1024||!/^[a-f0-9]{64}$/.test(t.sha256))return failure('invalid_drime_record',502);
 try{
  const r=await service.readMedia(t.remoteHash);
  if(r.status===429){await r.body?.cancel().catch(()=>{});return throttled(r);}
  const rejected=await upstreamFailure(r,'drime_thumbnail_provider_failed');if(rejected)return rejected;
  const mime=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  const length=r.headers.get('content-length');
  if(r.status!==200||!r.body||r.headers.has('content-range')||!['image/jpeg','application/octet-stream'].includes(mime)||
    (length!==null&&(!/^\d+$/.test(length)||Number(length)!==t.size))){
   await r.body?.cancel().catch(()=>{});return failure('drime_thumbnail_unavailable',502);
  }
  const bytes=new Uint8Array(t.size);let used=0;const reader=r.body.getReader();
  try{for(;;){const {done,value}=await reader.read();if(done)break;
   if(used+value.length>bytes.length)return failure('drime_thumbnail_unavailable',502);
   bytes.set(value,used);used+=value.length;}}
  finally{await reader.cancel().catch(()=>{});}
  if(used!==bytes.length||bytes[0]!==255||bytes[1]!==216||bytes[used-2]!==255||bytes[used-1]!==217)return failure('drime_thumbnail_unavailable',502);
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  if(sha!==t.sha256)return failure('drime_thumbnail_unavailable',502);
  return deliverThumbnailResponse(new Response(bytes,{headers:{'content-type':'image/jpeg','content-length':String(used)}}));
 }catch{return failure('drime_thumbnail_failed',502);}
}
export async function deliverDrimeDirectOriginal(service:DrimeReadService|undefined,params:URLSearchParams,range:string|null,attachment:boolean):Promise<Response>{
 const identity=drimeDirectIdentity(params);
 if(!identity)return failure('invalid_drime_source',400);
 const {remoteId,remoteHash,size}=identity;
 if(!service?.resolveOriginal)return failure('drime_source_unavailable',503);
 try{
  const r=await service.resolveOriginal({remoteId,remoteHash,size});
  if(r.status===429){await r.body?.cancel().catch(()=>{});return throttled(r);}
  const rejected=await upstreamFailure(r,'drime_source_provider_failed');if(rejected)return rejected;
  if(!r.ok){await r.body?.cancel().catch(()=>{});return failure('drime_source_unavailable',r.status===409?409:502);}
  const m=await r.json() as {name?:unknown;mimeType?:unknown};
  const mimeType=canonicalInlineMime(m.mimeType);
  if(typeof m.name!=='string'||m.name.length<1||m.name.length>255||/^HAVANA-DRIME-(?:THUMB|PREVIEW|TEST)-/i.test(m.name))return failure('drime_source_invalid',404);
  if(!mimeType)return failure('drime_source_type_unsupported',415);
  const record:MediaRecord={key:'drime:source:'+remoteId,accountId:'drime:primary',accountEmail:'',storageProvider:'drime',remoteId,remoteHash,size,name:m.name,mimeType,eventName:'',folderKey:null,uploadedAt:''};
  return deliverDrimeMedia(service,record,range,attachment);
 }catch{return failure('drime_source_fetch_failed',502);}
}

/** A legacy item without a stored JPEG may ask the provider for its own thumbnail.
 * No original-size fallback, and provider metadata is checked independently. */
export async function deliverDrimeDirectThumbnail(service:DrimeReadService|undefined,params:URLSearchParams,nativeGrid=false):Promise<Response>{
 const identity=drimeDirectIdentity(params);
 if(!identity)return failure('invalid_drime_source',400);
 if(!service?.resolveOriginal)return failure('drime_source_unavailable',503);
 try{
  const r=await service.resolveOriginal(identity,'thumbnail');
  // Old bridge versions ignore the optional mode and return JSON metadata.
  // Only the combined bridge response has this internal marker. Never retry
  // an error through another route or bypass the exact original checks.
  if(r.headers.get('x-hn-drime-direct-thumbnail')==='1'){
   const response=await deliverThumbnailResponse(r);
   if(!nativeGrid||response.status!==200)return response;
   const headers=new Headers(response.headers);
   // The combined RPC checked the private original locator immediately
   // before fetching the provider thumbnail. Not a content SHA or HD proof.
   headers.set('x-hn-drime-native-grid',encodeURIComponent(JSON.stringify([identity.remoteId,identity.remoteHash,identity.size])));
   return new Response(response.body,{status:response.status,headers});
  }
  if(r.status===415){await r.body?.cancel().catch(()=>{});return failure('drime_source_type_unsupported',415);}
  if(r.status===429){await r.body?.cancel().catch(()=>{});return throttled(r);}
  const rejected=await upstreamFailure(r,'drime_source_provider_failed');if(rejected)return rejected;
  if(!r.ok){await r.body?.cancel().catch(()=>{});return failure('drime_source_unavailable',502);}
  if(nativeGrid){await r.body?.cancel().catch(()=>{});return failure('drime_grid_witness_unavailable',412);}
  const m=await r.json() as {name?:unknown;mimeType?:unknown};
  const mimeType=canonicalInlineMime(m.mimeType);
  if(typeof m.name!=='string'||!m.name.length||m.name.length>255||/^HAVANA-DRIME-(?:THUMB|PREVIEW|TEST)-/i.test(m.name))return failure('drime_source_invalid',404);
  if(!mimeType)return failure('drime_source_type_unsupported',415);
  return deliverDrimeThumbnail(service,{key:'drime:source:'+identity.remoteId,accountId:'drime:primary',accountEmail:'',storageProvider:'drime',...identity,name:m.name,mimeType,eventName:'',folderKey:null,uploadedAt:''});
 }catch{return failure('drime_source_fetch_failed',502);}
}
