import type { MediaRecord } from '../../src/services/media-types';

export interface DrimeReadService {
  readMedia(remoteHash: string, range?: string): Promise<Response>;
  readThumbnail(identity: {remoteId:string;remoteHash:string;size:number}): Promise<Response>;
  readStoredDisplay?(original:{remoteId:string;remoteHash:string;size:number},preview:NonNullable<MediaRecord['drimeDisplayPreview']>):Promise<Response>;
  readStoredThumbnail?(original:{remoteId:string;remoteHash:string;size:number},thumbnail:NonNullable<MediaRecord['drimeThumbnail']>):Promise<Response>;
}

const safeInline = /^(?:image\/(?:jpeg|png|gif|webp|avif|heic|heif|bmp|tiff)|video\/(?:mp4|webm|quicktime|mpeg|3gpp|x-matroska|x-msvideo)|audio\/(?:mpeg|mp4|aac|wav|ogg|webm|flac))$/i;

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
  }catch{return failure('drime_thumbnail_failed',502);}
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
