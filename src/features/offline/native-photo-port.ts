import { recordParity, type ParityMetric, type ParitySource } from '../../services/gallery-parity-metrics';
import { PHOTO_CACHE_NAME, type LocalPhotoAccess, type LocalPhotoKind, type LocalPhotoRecord, type NativePhotoReadOptions } from './receipt-policy';
import { readBoundedImageBlob } from './photo-source-validation';
import { readNativePhotoBlob as verifiedNativePhotoBlob } from './native-photo-reader';
type NativePhotoRow = {accountId:string;key:string;revision:string;kind:LocalPhotoKind;bytes:number;sha256?:string};
type Reply = { queueMs?:number; proofMs?:number; readMs?:number; part?:number; count?:number; qualityTotal?:number; qualityAttempted?:number; qualityConfirmed?:number; qualityActive?:boolean; binaryBody?:Uint8Array<ArrayBuffer>; inline?:boolean; overview?:unknown; causes?:unknown; attempted?:number; confirmed?:number; missing?:number; unverified?:number; reason?:string|null; allowed?:boolean; runId?:string; resumed?:boolean; credential?:unknown; initialized?:boolean; settings?:unknown; releaseToken?: string; capacityDenied?: boolean; bytes?: number; ready?:number; total?:number; skipped?:number; inventoryVersion?:number; id: string; ok: boolean; mime?: string; data?: string; quota?: number; used?: number; reserved?: number; available?: number; busy?: boolean; hours?: number; permanent?:boolean; job?: string | null; state?: string; items?: unknown; etag?: string; sha?: string; parts?: number; rows?:NativePhotoRow[]; after?:string; done?:boolean; token?:string };
type Bridge = { postMessage(message: string): void; onmessage: ((event: MessageEvent<string | ArrayBuffer>) => void) | null };
const limit = 1024 * 1024;
const maxImage = 15 * 1024 * 1024;
const partSize = 65536;
export function streamingSupported(): boolean {
  try { return (globalThis as typeof globalThis & {HavanaNativeUploads?:{supportsNativePhotoStreaming?:()=>boolean}})
    .HavanaNativeUploads?.supportsNativePhotoStreaming?.() === true; } catch { return false; }
}
let active = false;
let blocked = false;
let videoRecovered = false;
let clearSucceeded = false;
let repairsPaused = false;
let serial = 0;
let epoch = 0;
const pending = new Map<string, (reply: Reply | null) => void>();
let readLocked=false;
const readWaiters: {priority:()=>number; signal?:AbortSignal; grant:()=>void}[]=[];
function bridge(): Bridge | undefined {
  return typeof window === 'undefined' ? undefined :
    (window as Window & { HavanaNativePhotos?: Bridge }).HavanaNativePhotos;
}
function supportsRepair(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (window as Window & { HavanaNativeUploads?: { supportsNativePhotoRepair?: () => boolean } })
      .HavanaNativeUploads?.supportsNativePhotoRepair?.() === true;
  } catch { return false; }
}
// Quota belongs to Android storage, not to the legacy repair scheduler.
function supportsQuota(): boolean {
  if (supportsRepair()) return true;
  try {
    return typeof window !== 'undefined' &&
      (window as Window & {HavanaNativeUploads?: {supportsNativePhotoQueue?:()=>boolean}})
        .HavanaNativeUploads?.supportsNativePhotoQueue?.() === true;
  } catch { return false; }
}
// Binary thumbnail frames are local bridge replies, never network URLs.
// Two-byte big-endian header length, UTF-8 JSON metadata, then exact image bytes.
function decodeBinaryThumbnail(frame:ArrayBuffer):Reply|null {
  if(frame.byteLength<4||frame.byteLength>131072+514)return null;
  const headerBytes=new DataView(frame).getUint16(0);
  if(headerBytes<1||headerBytes>512||2+headerBytes>=frame.byteLength)return null;
  const body=new Uint8Array(frame,2+headerBytes);
  const metadata=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(frame,2,headerBytes))) as Reply;
  if(!metadata||metadata.ok!==true||metadata.inline!==true||typeof metadata.id!=='string'||
      !/^photo-[0-9]+$/.test(metadata.id)||typeof metadata.mime!=='string'||!metadata.mime.startsWith('image/')||
      metadata.token!==undefined||metadata.data!==undefined||metadata.binaryBody!==undefined||
      !Number.isSafeInteger(metadata.bytes)||metadata.bytes!==body.byteLength||body.byteLength>131072)return null;
  return {...metadata,binaryBody:body};
}
function decodeBinaryCatalog(frame:ArrayBuffer):Reply|null {
  if(frame.byteLength<4||frame.byteLength>8*65536+1026)return null;
  const headerBytes=new DataView(frame).getUint16(0);
  if(headerBytes<1||headerBytes>1024||2+headerBytes>=frame.byteLength)return null;
  const body=new Uint8Array(frame,2+headerBytes);
  const metadata=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(frame,2,headerBytes))) as Reply;
  if(!metadata||metadata.ok!==true||metadata.state!=='catalog-batch'||!/^photo-[0-9]+$/.test(metadata.id)||
      !Number.isSafeInteger(metadata.count)||metadata.count!<1||metadata.count!>8||
      !Number.isSafeInteger(metadata.part)||metadata.part!<0||!Number.isSafeInteger(metadata.bytes)||
      metadata.bytes!==body.byteLength||body.byteLength<metadata.count!||body.byteLength>metadata.count!*65536||
      metadata.data!==undefined||metadata.binaryBody!==undefined)return null;
  return {...metadata,binaryBody:body};
}
function send(request: Record<string, unknown>, timeout: number): Promise<Reply | null> {
  const target = bridge();
  if (!target) return Promise.resolve(null);
  return new Promise(resolve => {
    const id = 'photo-' + (++serial);
    const finish = (reply: Reply | null) => { clearTimeout(timer); pending.delete(id); resolve(reply); };
    const timer = setTimeout(() => finish(null), timeout);
    pending.set(id, reply => {
      if(reply?.binaryBody){
        const image=request.op==='photo-read-start'&&request.kind==='thumbnail'&&request.binaryThumbnail===true&&reply.inline===true;
        const small=request.op==='photo-small-fast'&&request.kind==='thumbnail'&&request.binaryThumbnail===true&&reply.inline===true&&reply.state==='hit';
        const catalog=request.op==='catalog-read-batch'&&request.binaryCatalog===true&&reply.state==='catalog-batch';
        if(!image&&!small&&!catalog){finish(null);return;}
      }
      finish(reply);
    });
    target.onmessage = event => {
      try {
        const reply = typeof event.data==='string' ? JSON.parse(event.data) as Reply :
          event.data instanceof ArrayBuffer ? (decodeBinaryThumbnail(event.data)??decodeBinaryCatalog(event.data)) : null;
        if(reply)pending.get(reply.id)?.(reply);
      } catch { /* miss */ }
    };
    try { target.postMessage(JSON.stringify({ ...request, id })); } catch { finish(null); }
  });
}
function identity(item: LocalPhotoRecord, kind: LocalPhotoKind, bytes: number) {
  return { accountId: item.accountId, key: item.key, revision: item.driveModifiedAt || item.uploadedAt || '1', kind, bytes };
}

export async function nativeOfflineAccessMessage(request:Record<string,unknown>):Promise<Reply>{
  const version=epoch,revoke=request.op==='access-revoke';
  for(let attempt=0;attempt<12&&version===epoch&&(revoke||!blocked);attempt++){
    const reply=await send(request,5000);
    if(version!==epoch||(!revoke&&blocked))break;
    if(reply?.ok)return reply;
    if(!reply?.busy)break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('native_offline_access_unconfirmed');
}

// Queue status never enters the photo streaming writer's single-flight lock.
export function nativePhotoQueueMessage(request:Record<string,unknown>):Promise<Reply|null>{
  if(blocked&&request.op!=='photo-queue-pause'&&request.op!=='photo-device-pause')return Promise.resolve(null);
  return send(request,5000);
}

export async function nativeSyncRunMessage(request:Record<string,unknown>):Promise<Reply>{
  const version=epoch;
  for(let attempt=0;attempt<12&&version===epoch&&!blocked;attempt++){
    const reply=await send(request,5000);
    if(version!==epoch||blocked)break;
    if(reply?.ok)return reply;
    if(!reply?.busy)break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('native_sync_run_unconfirmed');
}

export async function nativeCredentialMessage(op:'credential-read'|'credential-write'|'credential-revoke',token?:string):Promise<Reply>{
  const version=epoch;
  for(let attempt=0;attempt<12&&version===epoch;attempt++){
    const reply=await send({op,token},5000);
    if(version!==epoch)break;
    if(reply?.ok)return reply;
    if(!reply?.busy)break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('native_credential_unconfirmed');
}

export async function nativePreferenceMessage(op: 'preferences-read'|'preferences-init'|'preferences-write', settings?:unknown):Promise<Reply> {
  const version=epoch, readOnly=op==='preferences-read';
  for(let attempt=0;attempt<12&&version===epoch&&(readOnly||!blocked);attempt++){
    const reply=await send({op,settings},5000);
    if(version!==epoch||(!readOnly&&blocked))break;
    if(reply?.ok)return reply;
    if(!reply?.busy)break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('native_preferences_unconfirmed');
}

async function catalogMessage(request: Record<string, unknown>, timeout = 5000, version = epoch): Promise<Reply | null> {
  for (let attempt = 0; attempt < 4 && !blocked && version === epoch; attempt++) {
    const reply = await send(request, timeout);
    if (blocked || version !== epoch) return null;
    if (!reply?.busy) return reply;
    await new Promise<void>(resolve => setTimeout(resolve, 100));
  }
  return null;
}

export async function saveNativePhotoCatalog(snapshot: unknown, etag: string, httpEtag?:string|null): Promise<boolean> {
  if (!bridge() || blocked || !etag.startsWith('"hn-catalog-')) return false;
  const version = epoch;
  // Preserve HTTP provenance within the same atomic catalog when Android
  // needs a local revision derived from an authenticated attestation.
  const nativeSnapshot = httpEtag === undefined || httpEtag === etag ? snapshot :
    {...(snapshot as Record<string,unknown>),nativeCatalogHttpEtag:httpEtag};
  const data = new TextEncoder().encode(JSON.stringify(nativeSnapshot));
  const parts = Math.ceil(data.length / 65536);
  if (parts < 1 || parts > 512) return false;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const sha = Array.from(hash, value => value.toString(16).padStart(2, '0')).join('');
  if (!(await catalogMessage({op:'catalog-start', etag, sha, parts},5000,version))?.ok) return false;
  for (let part = 0; part < parts; part++) {
    if (blocked || version !== epoch) return false;
    const slice = data.subarray(part * 65536, (part + 1) * 65536);
    let raw = '';
    for (let start = 0; start < slice.length; start += 8192)
      raw += String.fromCharCode(...slice.subarray(start, start + 8192));
    if (!(await catalogMessage({op:'catalog-append', part, data:btoa(raw)},5000,version))?.ok) return false;
  }
  return (await catalogMessage({op:'catalog-commit'},5000,version))?.ok === true;
}

export async function loadNativePhotoCatalog<T>(expected?:{etag:string;sha:string}): Promise<{data:T;etag:string}|null> {
  if (!bridge() || blocked) return null;
  const version = epoch;
  const info = await catalogMessage({op:'catalog-info'},5000,version);
  if (!info?.ok || !info.etag?.startsWith('"hn-catalog-') ||
      !/^[a-f0-9]{64}$/.test(info.sha ?? '') ||
      !Number.isSafeInteger(info.parts) || info.parts! < 1 || info.parts! > 512) return null;
  if(expected&&(info.etag!==expected.etag||info.sha!==expected.sha))return null;
  const chunks: Uint8Array[] = [];
  // New installed hosts batch the independently admitted revision. Older
  // hosts and legacy grants retain the single-part protocol.
  let batch=false;
  try{
    batch=!!expected&&(window as Window & {HavanaNativeUploads?:{supportsNativeCatalogBatchRead?:()=>boolean}})
      .HavanaNativeUploads?.supportsNativeCatalogBatchRead?.()===true;
  }catch{/* old host */}
  for(let part=0;part<info.parts!;){
    if(batch){
      const count=Math.min(8,info.parts!-part);
      const reply=await catalogMessage({op:'catalog-read-batch',part,count,etag:info.etag,sha:info.sha,binaryCatalog:true},5000,version);
      if(part===0&&reply?.state==='legacy'&&!reply.ok){batch=false;continue;}
      if(!reply?.ok||reply.state!=='catalog-batch'||reply.etag!==info.etag||reply.sha!==info.sha||
          reply.part!==part||reply.count!==count||!Number.isSafeInteger(reply.bytes)||reply.bytes!<count||
          reply.bytes!>count*65536)return null;
      let bytes:Uint8Array;
      if(reply.binaryBody!==undefined)bytes=reply.binaryBody;
      else{
        if(typeof reply.data!=='string'||reply.data.length>Math.ceil(count*65536/3)*4)return null;
        const raw=atob(reply.data);
        bytes=Uint8Array.from(raw,char=>char.charCodeAt(0));
      }
      if(bytes.byteLength!==reply.bytes)return null;
      chunks.push(bytes);part+=count;
    }else{
      const reply=await catalogMessage({op:'catalog-part',part},5000,version);
      if(!reply?.ok||!reply.data)return null;
      const raw=atob(reply.data);
      if(raw.length<1||raw.length>65536)return null;
      chunks.push(Uint8Array.from(raw,char=>char.charCodeAt(0)));part++;
    }
  }
  const bytes = new Uint8Array(chunks.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const sha = Array.from(hash, value => value.toString(16).padStart(2, '0')).join('');
  if (blocked || version !== epoch || sha !== info.sha) return null;
  try { return {data:JSON.parse(new TextDecoder().decode(bytes)) as T,etag:info.etag}; }
  catch { return null; }
}

/** Only a real received HTTP validator may authorize conditional reads.
 * The native reader retains its own strong local revision independently. */
export async function loadAuthorizedNativePhotoCatalog<T>():Promise<{data:T;etag:string}|null>{
  if(typeof window==='undefined'||window.HavanaNativeUploads?.supportsNativeOfflineAccess?.()!==true)return loadNativePhotoCatalog<T>();
  const prior=await nativeOfflineAccessMessage({op:'access-read'});
  if(prior.allowed!==true||!prior.etag||!prior.sha)return null;
  const saved=await loadNativePhotoCatalog<T>({etag:prior.etag,sha:prior.sha});
  if(!saved||saved.etag!==prior.etag)return null;
  const current=await nativeOfflineAccessMessage({op:'access-read'});
  return current.allowed===true&&current.etag===prior.etag&&current.sha===prior.sha?saved:null;
}

export async function loadNativeOfflineCatalogVersion<T extends object>(): Promise<{data:T;etag:string|null}|null> {
  const native=await loadNativePhotoCatalog<T & {nativeCatalogHttpEtag?:string|null}>();
  if(!native||!('nativeCatalogHttpEtag' in native.data))return native;
  const data={...native.data};
  const etag=data.nativeCatalogHttpEtag===`W/${native.etag}`?data.nativeCatalogHttpEtag:null;
  delete data.nativeCatalogHttpEtag;
  return {data,etag};
}

export async function hasNativePhotoCatalog(etag?:string): Promise<boolean> {
  if (!bridge() || blocked) return false;
  const info = await catalogMessage({op:'catalog-info'});
  return info?.ok === true && info.etag?.startsWith('"hn-catalog-') === true && (!etag||info.etag===etag);
}
export async function loadNativePhotoInventory(previewDigests?: Map<string,string>): Promise<Map<string,number> | null> {
  if (!bridge() || blocked) return null;
  const version = epoch;
  const catalog = await catalogMessage({op:'catalog-info'},5000,version);
  if (!catalog) throw Error('native_inventory_unconfirmed');
  if (!catalog.ok) return null;
  const rows = new Map<string,number>();
  const digests = new Map<string,string>();
  let after = '';
  for (let page = 0; page < 2048; page++) {
    const reply = await catalogMessage({op:'catalog-inventory',after,etag:catalog.etag,sha:catalog.sha,...(previewDigests ? {previewDigests:true} : {})}, 15000,version);
    if (!reply?.ok || !Array.isArray(reply.rows) || reply.rows.length > 32 ||
        typeof reply.after !== 'string' || typeof reply.done !== 'boolean') throw Error('native_inventory_unconfirmed');
    for (const row of reply.rows) {
      if (!row || ![row.accountId,row.key,row.revision].every(value=>typeof value==='string'&&value.length>0&&value.length<=512) ||
          !['thumbnail','preview'].includes(row.kind) || !Number.isSafeInteger(row.bytes) || row.bytes!<1 || row.bytes!>(streamingSupported()?maxImage:limit))
        throw Error('native_inventory_invalid');
      const key = JSON.stringify([row.accountId,row.key,row.revision,row.kind]);
      rows.set(key,row.bytes);
      if (previewDigests && row.kind==='preview') {
        digests.delete(key);
        if (typeof row.sha256==='string' && /^[a-f0-9]{64}$/.test(row.sha256)) digests.set(key,row.sha256);
      }
    }
    if (reply.done) {
      if (previewDigests) {
        previewDigests.clear();
        for (const [key,sha] of digests) previewDigests.set(key,sha);
      }
      return rows;
    }
    if (!/^[a-f0-9]{64}$/.test(reply.after) || reply.after <= after) throw Error('native_inventory_cursor');
    after = reply.after;
  }
  throw Error('native_inventory_incomplete');
}
// Read-only fast bridge admission. Android owns two worker threads; at
// most two fast requests are in flight, with one worker reserved from
// speculative nearby work. Visible work can overtake queued prefetches.
// No change to the streaming writer, synchronization or disk receipts.
const FAST_READ_LIMIT=2;
const FAST_BACKGROUND_LIMIT=1;
let fastReadActive=0;
let fastBackgroundActive=0;
type FastWaiter={rank:()=>number;grant:(background:boolean)=>void};
const fastReadWaiters:FastWaiter[]=[];
function pumpFastPhotoReads():void {
  while(fastReadActive<FAST_READ_LIMIT){
    let selected=-1,best=-Infinity;
    for(let i=0;i<fastReadWaiters.length;i++){
      let rank=0;
      try{rank=fastReadWaiters[i].rank();}catch{/* optional visibility hint */}
      if(!Number.isFinite(rank))rank=0;
      if(rank<=0&&fastBackgroundActive>=FAST_BACKGROUND_LIMIT)continue;
      if(rank>best){selected=i;best=rank;}
    }
    if(selected<0)return;
    const [next]=fastReadWaiters.splice(selected,1);
    const background=best<=0;
    fastReadActive++;
    if(background)fastBackgroundActive++;
    next.grant(background);
  }
}
function acquireFastPhotoRead(options:NativePhotoReadOptions):Promise<(()=>void)|null>{
  if(options.signal?.aborted)return Promise.resolve(null);
  return new Promise(resolve=>{
    const abort=()=>{
      const at=fastReadWaiters.indexOf(waiter);
      if(at<0)return;
      fastReadWaiters.splice(at,1);
      options.signal?.removeEventListener('abort',abort);
      resolve(null);
      pumpFastPhotoReads();
    };
    const waiter:FastWaiter={rank:options.priority??(()=>2),grant:background=>{
      options.signal?.removeEventListener('abort',abort);
      let released=false;
      resolve(()=>{
        if(released)return;
        released=true;
        fastReadActive--;
        if(background)fastBackgroundActive--;
        pumpFastPhotoReads();
      });
    }};
    fastReadWaiters.push(waiter);
    options.signal?.addEventListener('abort',abort,{once:true});
    if(options.signal?.aborted)abort();else pumpFastPhotoReads();
  });
}
function photoReadMetric(item:LocalPhotoRecord,kind:LocalPhotoKind,metric:ParityMetric,source:ParitySource,ms:number):void {
  if(kind!=='thumbnail'||!Number.isFinite(ms)||ms<0||ms>300000)return;
  // Diagnostics only; neither telemetry nor its absence controls a read.
  try{recordParity(item.accountId==='drime:primary'?'drime':'google',metric,source,ms);}catch{/* optional */}
}
/** Small photos (and definite misses) do not queue behind streamed
 * previews, catalog work or the shared writer. Older hosts retain the
 * previous protocol; errors/large bodies are never classified as misses. */
async function readFastNativePhoto(item:LocalPhotoRecord,kind:LocalPhotoKind,bytes:number,options:NativePhotoReadOptions,version:number):Promise<{settled:boolean;response?:Response}> {
  const host=(window as Window & {HavanaNativeUploads?:{supportsFastNativePhotoRead?:()=>boolean}}).HavanaNativeUploads;
  try{if(host?.supportsFastNativePhotoRead?.()!==true)return {settled:false};}
  catch{return {settled:false};}
  if(options.signal?.aborted||blocked||version!==epoch)return {settled:true};
  const queued=performance.now();
  const release=await acquireFastPhotoRead(options);
  if(!release)return {settled:true};
  photoReadMetric(item,kind,'native-fast-queue','local',performance.now()-queued);
  let reply:Reply|null;
  try{
    if(options.signal?.aborted||blocked||version!==epoch)return {settled:true};
    const started=performance.now();
    reply=await send({op:'photo-small-fast',...identity(item,kind,bytes),binaryThumbnail:kind==='thumbnail',readTiming:kind==='thumbnail',speculative:options.speculative===true},1500);
    const source:ParitySource=reply?.ok?(reply.state==='hit'?'local':'unknown'):'error';
    photoReadMetric(item,kind,'native-fast-roundtrip',source,performance.now()-started);
    if(!reply)photoReadMetric(item,kind,'native-fast-timeout','error',performance.now()-started);
    if(reply?.ok){
      for(const [metric,ms] of [['native-worker-queue',reply.queueMs],['native-proof',reply.proofMs],['native-disk-read',reply.readMs]] as const)
        if(typeof ms==='number')photoReadMetric(item,kind,metric,source,ms);
    }
  } finally { release(); }
  if(options.signal?.aborted||blocked||version!==epoch)return {settled:true};
  if(!reply?.ok)return {settled:false};
  if(reply.state==='miss')return {settled:true};
  if(reply.state!=='hit'||!reply.mime?.startsWith('image/')||!Number.isSafeInteger(reply.bytes)||!reply.bytes||
      reply.bytes<1||reply.bytes>131072||(bytes>0&&reply.bytes!==bytes))return {settled:false};
  if(reply.binaryBody!==undefined){
    if(kind!=='thumbnail'||reply.inline!==true||reply.data!==undefined||reply.binaryBody.byteLength!==reply.bytes)return {settled:false};
    return {settled:true,response:new Response(reply.binaryBody,{headers:{'content-type':reply.mime,'content-length':String(reply.bytes)}})};
  }
  if(typeof reply.data!=='string'||reply.data.length>174764)return {settled:false};
  try{
    const raw=atob(reply.data);
    if(raw.length!==reply.bytes)return {settled:false};
    return {settled:true,response:new Response(Uint8Array.from(raw,v=>v.charCodeAt(0)),
      {headers:{'content-type':reply.mime,'content-length':String(raw.length)}})};
  }catch{return {settled:false};}
}
async function readNativePhoto(item: LocalPhotoRecord, kind: LocalPhotoKind, bytes: number, options:NativePhotoReadOptions={}): Promise<Response | undefined> {
  const streaming = streamingSupported();
  if (!bridge() || blocked || options.signal?.aborted || bytes > (streaming ? maxImage : limit) || (bytes !== -1 && bytes < 1)) return;
  const version = epoch;
  if(streaming){
    const fast=await readFastNativePhoto(item,kind,bytes,options,version);
    if(fast.settled)return fast.response;
  }
  // A navigation hint must never reserve the shared stream or read a large
  // preview. A real visible tile retains the full existing read protocol.
  if(options.speculative)return;
  const streamQueued=performance.now();
  const release=await acquireNativePhotoRead(options);
  if(release)photoReadMetric(item,kind,'native-stream-queue','unknown',performance.now()-streamQueued);
  if(!release)return;
  const cancelled=()=>options.signal?.aborted===true;
  for (let wait = 0; active && !blocked && !cancelled() && wait < 15; wait++)
    await new Promise<void>(resolve => setTimeout(resolve, 100));
  if (blocked || active || cancelled() || version !== epoch) { release(); return; }
  active = true;
  let readToken: string | undefined;
  let readDone = false;
  // Explicit busy is not a missing copy. Retry only busy, never an uncertain
  // token or offset after a timeout. Keep the existing single read owner.
  const readRequest = async (request:Record<string,unknown>, timeout:number, cleanup=false):Promise<Reply|null> => {
    for(let attempt=0;attempt<12&&!blocked&&version===epoch&&(cleanup||!cancelled());attempt++) {
      const reply=await send(request,timeout);
      if(!reply?.busy)return reply;
      await new Promise<void>(resolve=>setTimeout(resolve,100));
    }
    return null;
  };
  try {
    if (streaming) {
      const started=performance.now();
      const info = await readRequest({op:'photo-read-start',...identity(item,kind,bytes),inlineThumbnail:kind==='thumbnail',binaryThumbnail:kind==='thumbnail'},15000);
      photoReadMetric(item,kind,'native-stream-start',info?.ok?'local':'error',performance.now()-started);
      if(info?.ok && typeof info.token==='string' && info.token && !info.inline)readToken=info.token;
      if (!info?.ok || !info.mime?.startsWith('image/') || blocked || cancelled() || version!==epoch ||
          !Number.isSafeInteger(info.bytes) || !info.bytes || info.bytes < 1 || info.bytes > maxImage ||
          (bytes > 0 && info.bytes !== bytes)) return;
      if(info.inline===true){
        if(kind!=='thumbnail'||info.token||info.bytes>131072)return;
        if(info.binaryBody!==undefined){
          if(!(info.binaryBody instanceof Uint8Array)||info.binaryBody.byteLength!==info.bytes||info.data!==undefined)return;
          return new Response(info.binaryBody,{headers:{'content-type':info.mime,'content-length':String(info.bytes)}});
        }
        if(typeof info.data!=='string'||info.data.length>174764)return;
        const raw=atob(info.data);
        if(raw.length!==info.bytes)return;
        return new Response(Uint8Array.from(raw,value=>value.charCodeAt(0)),{headers:{'content-type':info.mime,'content-length':String(info.bytes)}});
      }
      if(!info.token)return;
      readToken = info.token;
      const parts: Uint8Array[] = [];
      let offset = 0;
      while (offset < info.bytes && !blocked && !cancelled() && version === epoch) {
        const part = await readRequest({op:'photo-read-next',token:info.token,offset},5000);
        if (cancelled() || !part?.ok || !part.data) return;
        const raw = atob(part.data);
        if (raw.length < 1 || raw.length > partSize || offset + raw.length > info.bytes) return;
        parts.push(Uint8Array.from(raw, value=>value.charCodeAt(0)));
        offset += raw.length;
        if (part.done !== (offset === info.bytes)) return;
      }
      if (offset !== info.bytes || blocked || cancelled() || version !== epoch) return;
      readDone = true;
      return new Response(new Blob(parts as BlobPart[],{type:info.mime}),{headers:{'content-type':info.mime,'content-length':String(offset)}});
    }
    const reply = await readRequest({op: 'read', ...identity(item, kind, bytes)}, 1500);
    if (blocked || cancelled() || version !== epoch || !reply?.ok || !reply.data || reply.data.length > 1_400_000 || !reply.mime?.startsWith('image/')) return;
    const raw = atob(reply.data);
    if (raw.length < 1 || raw.length > limit || (bytes > 0 && raw.length !== bytes) ||
        (reply.bytes != null && reply.bytes !== raw.length)) return;
    const data = Uint8Array.from(raw, char => char.charCodeAt(0));
    return new Response(data, {headers: {'content-type': reply.mime, 'content-length': String(raw.length)}});
  } catch { return; } finally {
    if (readToken && !readDone && !blocked && version === epoch) await readRequest({op:'photo-read-close'},1500,true);
    active = false; release();
  }
}
// Single native stream owner. Visible jobs can overtake nearby work, but
// cannot preempt a started native request or break its close/cleanup barrier.
function grantNextNativePhotoRead():void {
  if(readLocked||!readWaiters.length)return;
  let index=0, best=-Infinity;
  for(let i=0;i<readWaiters.length;i++){
    let rank=0;
    try { rank=readWaiters[i].priority(); } catch { /* non-critical preference */ }
    if(!Number.isFinite(rank))rank=0;
    if(rank>best){best=rank;index=i;}
  }
  const [next]=readWaiters.splice(index,1);
  readLocked=true;
  next.grant();
}
function acquireNativePhotoRead(options:NativePhotoReadOptions):Promise<(() => void)|null> {
  if(options.signal?.aborted)return Promise.resolve(null);
  return new Promise(resolve=>{
    const signal=options.signal;
    const abort=()=>{
      const at=readWaiters.indexOf(waiter);
      if(at<0)return;
      readWaiters.splice(at,1);
      signal?.removeEventListener('abort',abort);
      resolve(null);
    };
    const waiter={priority:options.priority??(()=>2),signal,grant:()=>{
      signal?.removeEventListener('abort',abort);
      let released=false;
      resolve(()=>{
        if(released)return;
        released=true;readLocked=false;grantNextNativePhotoRead();
      });
    }};
    readWaiters.push(waiter);
    signal?.addEventListener('abort',abort,{once:true});
    grantNextNativePhotoRead();
  });
}
async function importPhotoChunks(item:LocalPhotoRecord,kind:LocalPhotoKind,blob:Blob,version:number,signal?:AbortSignal):Promise<boolean>{
  const started = await catalogMessage({op:'photo-start',...identity(item,kind,blob.size),mime:blob.type.toLowerCase()},15000,version);
  if (started?.capacityDenied) throw new DOMException('Sin capacidad para otra copia nativa.','QuotaExceededError');
  if (!started?.ok) return false;
  let confirmed = false;
  try {
    for (let offset=0;offset<blob.size;offset+=partSize) {
      if (blocked || version!==epoch || signal?.aborted) return false;
      const chunk = new Uint8Array(await blob.slice(offset,offset+partSize).arrayBuffer());
      let raw='';
      for (let pos=0;pos<chunk.length;pos+=8192) raw+=String.fromCharCode(...chunk.subarray(pos,pos+8192));
      const reply = await catalogMessage({op:'photo-append',offset,data:btoa(raw)},5000,version);
      if (reply?.capacityDenied) throw new DOMException('Sin capacidad para otra copia nativa.','QuotaExceededError');
      if (!reply?.ok) return false;
    }
    if (blocked || version!==epoch || signal?.aborted) return false;
    const reply = await catalogMessage({op:'photo-commit'},15000,version);
    if (reply?.capacityDenied) throw new DOMException('Sin capacidad para otra copia nativa.','QuotaExceededError');
    confirmed=reply?.ok===true;
    return confirmed;
  } finally { if(!confirmed && !blocked && version === epoch) await catalogMessage({op:'photo-abort'},5000,version); }
}
async function importPhotoBlob(item: LocalPhotoRecord, kind: LocalPhotoKind, blob: Blob, version: number, signal?: AbortSignal): Promise<boolean> {
  const data = new Uint8Array(await blob.arrayBuffer());
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const sha = Array.from(digest, byte => byte.toString(16).padStart(2,'0')).join('');
  let raw = '';
  for (let start=0; start<data.length; start+=8192) raw += String.fromCharCode(...data.subarray(start,start+8192));
  if (signal?.aborted || blocked || version !== epoch) return false;
  const reply = await send({op:'import', ...identity(item,kind,blob.size), mime:blob.type.toLowerCase(),sha,data:btoa(raw)}, 3000);
  if (blocked || version !== epoch || signal?.aborted) return false;
  if (reply?.capacityDenied === true) throw new DOMException('Sin capacidad para otra copia nativa.', 'QuotaExceededError');
  return reply?.ok === true;
}

export async function readConfirmedNativePhoto(item: Omit<LocalPhotoRecord,'accountId'> & {accountId?:string}, kind: LocalPhotoKind, options?:NativePhotoReadOptions): Promise<Response | undefined> {
  return item.accountId ? readNativePhoto({...item,accountId:item.accountId}, kind, -1,options) : undefined;
}

export function readNativePhotoBlob(item:LocalPhotoRecord,kind:LocalPhotoKind,access:LocalPhotoAccess,options?:NativePhotoReadOptions) {
  return verifiedNativePhotoBlob(item,kind,access,{loadNativePhotoCatalog:loadAuthorizedNativePhotoCatalog,readConfirmedNativePhoto},options);
}

export async function retainNativeThumbnail(item: LocalPhotoRecord, blob: Blob,
  mode:'grid'|'google'|'drime', proof:string|undefined, current:()=>boolean):
  Promise<'stored'|'present'|'retry'|'denied'|'capacity'> {
  if (!bridge() || blocked || !current() || blob.type!=='image/jpeg' || blob.size<4 || blob.size>131072)
    return 'denied';
  const version=epoch;
  const bytes=new Uint8Array(await blob.arrayBuffer());
  if (blocked || version!==epoch || !current()) return 'denied';
  let raw='';
  for (const byte of bytes) raw+=String.fromCharCode(byte);
  const reply=await send({op:'photo-retain-thumbnail',...identity(item,'thumbnail',blob.size),
    mime:blob.type,mode,proof,data:btoa(raw)},15000);
  if (blocked || version!==epoch || !current()) return 'denied';
  if (reply?.ok && (reply.state==='stored'||reply.state==='present')) return reply.state;
  if (reply?.state==='denied'||reply?.state==='capacity') return reply.state;
  return 'retry';
}
export async function saveNewNativePhoto(item: Omit<LocalPhotoRecord,'accountId'> & {accountId?:string}, kind: LocalPhotoKind, blob: Blob, signal: AbortSignal): Promise<boolean> {
  if (!item.accountId || !bridge() || blocked || signal.aborted || blob.size < 1 || blob.size > (streamingSupported()?maxImage:limit)) return false;
  const version = epoch;
  // An explicit sync must not fail merely because a gallery read or optional
  // migration currently owns the native bridge. Wait only for local activity;
  // keep the existing single owner, cancellation and clear barriers.
  for (let wait = 0; active && !blocked && !signal.aborted && version === epoch && wait < 50; wait++)
    await new Promise<void>(resolve => setTimeout(resolve, 100));
  if (active || blocked || signal.aborted || version !== epoch || !bridge()) return false;
  active = true;
  try {
    const bound={...item,accountId:item.accountId};
    return streamingSupported()?await importPhotoChunks(bound,kind,blob,version,signal):
      await importPhotoBlob(bound, kind, blob, version, signal);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'QuotaExceededError') throw error;
    return false;
  } finally { active = false; }
}
/** Copy a verified web receipt only; never download a second body. Single-flight
 * and bounded. A busy bridge simply skips this optional migration opportunity. */
function offerNativePhoto(item: LocalPhotoRecord, kind: LocalPhotoKind, response: Response, bytes: number): void {
  if (!bridge() || blocked || active || !response.ok || bytes > (streamingSupported()?maxImage:limit) || bytes < 1) return;
  if (!response.headers.get('content-type')?.toLowerCase().startsWith('image/')) return;
  active = true;
  const version = epoch;
  void (async () => {
    try {
      const blob = await readBoundedImageBlob(response.clone(), bytes);
      if (blob.size !== bytes) return;
      if (blocked || version !== epoch) return;
      if(streamingSupported())await importPhotoChunks(item,kind,blob,version);
      else await importPhotoBlob(item,kind,blob,version);
    } catch { /* preserve the web copy */ } finally { active = false; }
  })();
}
/** Called only after the canonical account, revision, opt-in and receipt gate.
 * Native misses, disabled migration, and failures all retain the web path. */
export async function matchNativeAwarePhoto(url: string, item?: LocalPhotoRecord, kind?: LocalPhotoKind,
    bytes?: number, authenticated?: boolean, autoWifi?: boolean): Promise<Response | undefined> {
  const version = epoch;
  if (item && kind) {
    const native = await readNativePhoto(item,kind,bytes ?? -1);
    if (version !== epoch) return;
    if (native) return native;
  }
  const web = typeof caches === 'undefined' ? undefined : await (await caches.open(PHOTO_CACHE_NAME)).match(url);
  if (version !== epoch) return;
  if (web && authenticated && item && kind && bytes) offerNativePhoto(item,kind,web,bytes);
  if (!web && authenticated && autoWifi && supportsRepair() && !blocked && !repairsPaused && !active && item && kind && bytes && bytes <= limit) {
    active = true;
    // The repair acknowledgement is not a photo body. Keep the bridge's
    // single-flight reservation but let the normal online path start now.
    void send({op:'repair', ...identity(item,kind,bytes)}, 300)
      .catch(() => {}).finally(() => { active = false; });
  }
  return web;
}
export async function setNativePhotoRepairEnabled(enabled: boolean): Promise<void> {
  if (!bridge() || !supportsRepair()) return;
  repairsPaused = !enabled;
  const reply = await send({op:'repair-setting', enabled}, 5000);
  if (!reply?.ok) throw Error('native_photo_repair_setting_failed');
}
/** Release keeps consent; revoke (logout/disable) never grants a new session.
 * Android stays blocked until both native and web cleanup have succeeded. */
export async function clearNativePhotoCopies(release = false): Promise<(() => Promise<void>) | undefined> {
  if (!bridge()) return;
  blocked = true;
  videoRecovered = false;
  clearSucceeded = false;
  const version=++epoch;
  // Invalidate outstanding replies immediately; their continuations cannot
  // write or publish anything in the next generation.
  for (const finish of pending.values()) finish(null);
  const reply = await send({op:'clear',release}, 10_000);
  if (!reply?.ok || version!==epoch) throw Error('native_photo_clear_failed');
  if (!release) return;
  const token = reply.releaseToken;
  if (!token) throw Error('native_photo_release_requires_updated_android');
  return async () => {
    if (version !== epoch || !blocked) throw Error('native_photo_release_stale');
    const resumed = await send({op:'resume-clear',token},5000);
    if (!resumed?.ok || version !== epoch) throw Error('native_photo_release_unconfirmed');
    blocked = false;
  };
}

/** Feature detection is an acknowledged quota-read; older APKs return no quota. */
export const NATIVE_PHOTO_QUOTAS = [32, 64, 128, 512, 2048, 5120, 10240].map(mib => mib * 1024 * 1024);
export async function alignNativePhotoQuota(bytes:number):Promise<void>{
  if (!streamingSupported()) return;
  const usage = await readNativePhotoQuota();
  if (!usage) throw Error('native_photo_quota_unconfirmed');
  if (usage.quota !== bytes) await setNativePhotoQuota(bytes);
}
export type NativePhotoUsage = { quota: number; used: number | null; reserved: number | null; available: number | null };
function parseQuota(reply: Reply | null): NativePhotoUsage | null {
  if (!reply?.ok || !NATIVE_PHOTO_QUOTAS.includes(reply.quota ?? 0)) return null;
  const nonnegative = (n?: number) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null;
  return {quota: reply.quota!, used: nonnegative(reply.used), reserved: nonnegative(reply.reserved), available: nonnegative(reply.available)};
}
export async function readNativePhotoQuota(): Promise<NativePhotoUsage | null> {
  if (!bridge() || !supportsQuota() || blocked) return null;
  const version = epoch;
  // Retry only an explicit transient busy response, never an unknown old bridge.
  for (let attempt = 0; attempt < 3 && !blocked; attempt++) {
    const reply = await send({op:'quota-read'}, 1500);
    if (blocked || version !== epoch) return null;
    if (!reply?.busy) return parseQuota(reply);
    if (attempt < 2) await new Promise<void>(resolve => setTimeout(resolve, 250));
  }
  return null;
}
export async function setNativePhotoQuota(quota: number): Promise<NativePhotoUsage> {
  if (!bridge() || blocked || !NATIVE_PHOTO_QUOTAS.includes(quota)) throw Error('native_photo_quota_invalid');
  const reply = await send({op:'quota-set', quota}, 5000);
  if (!reply?.ok || reply.quota !== quota) throw Error('native_photo_quota_failed');
  const usage = parseQuota(reply);
  if (!usage) throw Error('native_photo_quota_failed');
  return usage;
}

/** One message dispatcher also owns selected originals. No competing onmessage. */
export type OriginalKind = 'video' | 'audio';
export type OriginalSelection = {
  kind: OriginalKind; accountId: string; key: string; remoteId: string; name: string;
  size: number; mimeType: string; uploadedAt: string; driveModifiedAt?: string | null;
  sha256Checksum?: string | null;
};
export const ORIGINAL_QUOTAS = [512 * 1024 ** 2, 2 * 1024 ** 3, 5 * 1024 ** 3];
export const ORIGINAL_HOURS = [24, 48, 72];
export type OriginalUsage = {quota: number; used: number; reserved: number; hours: number; inventoryVersion?:number; permanent?:boolean};
function originalUsage(reply: Reply | null): OriginalUsage | null {
  if (!reply?.ok || !ORIGINAL_QUOTAS.includes(reply.quota ?? 0) ||
      !ORIGINAL_HOURS.includes(reply.hours ?? 0) ||
      !Number.isSafeInteger(reply.used) || !Number.isSafeInteger(reply.reserved) ||
      reply.used! < 0 || reply.reserved! < 0) return null;
  return {quota:reply.quota!,used:reply.used!,reserved:reply.reserved!,hours:reply.hours!,inventoryVersion:reply.inventoryVersion,permanent:reply.permanent===true};
}
export async function readOriginalUsage(kind: OriginalKind): Promise<OriginalUsage | null> {
  if (!bridge() || blocked) return null;
  return originalUsage(await send({op:'original-read',kind},2500));
}
export async function configureOriginal(kind: OriginalKind, quota: number, hours: number): Promise<OriginalUsage> {
  if (blocked || !ORIGINAL_QUOTAS.includes(quota) || !ORIGINAL_HOURS.includes(hours)) throw Error('original_config_invalid');
  const usage = originalUsage(await send({op:'original-configure',kind,quota,hours},5000));
  if (!usage || usage.quota !== quota || usage.hours !== hours) throw Error('original_config_unconfirmed');
  return usage;
}
export async function queueOriginal(selection: OriginalSelection): Promise<string> {
  if (blocked || !bridge()) throw Error('original_unavailable');
  const reply = await send({op:'original-download',selection},10000);
  if (!reply?.ok || !reply.job) throw Error('original_queue_unconfirmed');
  return reply.job;
}
export type OriginalJob = {job: string | null; state: string; ready?:number;total?:number;skipped?:number};
export async function originalStatus(job?: string, deviceLocal=false): Promise<OriginalJob | null> {
  if ((blocked && !videoRecovered) || !bridge()) return null;
  const reply = await send({op:deviceLocal?'original-device-status':'original-status',job},5000);
  if (!reply?.ok || !reply.state || !['IDLE','ENQUEUED','RUNNING','BLOCKED','SUCCEEDED','FAILED','CANCELLED'].includes(reply.state)) return null;
  return {job:reply.job ?? null,state:reply.state,ready:reply.ready,total:reply.total,skipped:reply.skipped};
}
export async function cancelOriginal(): Promise<void> {
  if (!(await send({op:'original-cancel'},5000))?.ok) throw Error('original_cancel_unconfirmed');
}

export type SavedOriginal = {id: string; name: string; bytes: number; expires: number};
export async function listSavedOriginals(kind: OriginalKind): Promise<SavedOriginal[] | null> {
  if (!bridge() || blocked) return null;
  const reply = await send({op:'original-list',kind},5000);
  if (!reply?.ok || !Array.isArray(reply.items)) return null;
  return reply.items.filter((row): row is SavedOriginal => Boolean(row && /^[a-f0-9]{64}$/.test(row.id) &&
    typeof row.name === 'string' && Number.isSafeInteger(row.bytes) && row.bytes > 0 &&
    Number.isSafeInteger(row.expires) && row.expires > Date.now()));
}
export async function playSavedOriginal(copy: string): Promise<void> {
  if (blocked || !bridge() || !/^[a-f0-9]{64}$/.test(copy)) throw Error('original_unavailable');
  if (!(await send({op:'original-play',copy},120000))?.ok) throw Error('original_play_unconfirmed');
}

export type OriginalInspection = {id:string;state:'saved'|'recoverable'|'missing'|'unsupported'};
/** Exact native receipt match for a visible catalog page. */
export async function inspectOriginals(selections:OriginalSelection[]):Promise<OriginalInspection[]|null> {
  if (!bridge() || blocked || selections.length<1 || selections.length>20) return null;
  for (let attempt=0;attempt<3 && !blocked;attempt++) {
    const reply=await send({op:'original-inspect',selections},5000);
    if (!reply?.busy) {
      if (!reply?.ok || !Array.isArray(reply.items) || reply.items.length!==selections.length ||
          !reply.items.every(row=>row && (row.state==='unsupported' && row.id==='' ||
            /^[a-f0-9]{64}$/.test(row.id) && ['saved','recoverable','missing'].includes(row.state)))) return null;
      return reply.items as OriginalInspection[];
    }
    await new Promise<void>(resolve=>setTimeout(resolve,200));
  }
  return null;
}

/** Gallery-only local-first open. Old APKs and PWA retain the previous route.
 * A confirmed miss can fall back to existing OPFS. A timeout after launching
 * must not start a second player. */
export async function openPreparedGalleryVideo(selection:OriginalSelection, deviceLocal=false):Promise<'opened'|'miss'|'unconfirmed'> {
  if (!bridge() || (blocked && !videoRecovered) || selection.kind!=='video') return deviceLocal?'unconfirmed':'miss';
  try {
    const native=(window as Window & {HavanaNativeUploads?: {
      supportsNativeCompressedOffline?:()=>boolean;
    }}).HavanaNativeUploads;
    if(native?.supportsNativeCompressedOffline?.()!==true) return deviceLocal?'unconfirmed':'miss';
    const version=epoch;
    for(let attempt=0;attempt<(deviceLocal?12:3) && (!blocked || videoRecovered) && version===epoch;attempt++) {
      const reply=await send({op:deviceLocal?'original-play-local':'original-play',selection},120000);
      if ((blocked && !videoRecovered) || version!==epoch || !reply) return 'unconfirmed';
      if (!reply.busy) return reply.ok?'opened':deviceLocal&&reply.state!=='miss'?'unconfirmed':'miss';
      await new Promise<void>(resolve=>setTimeout(resolve,150));
    }
    return deviceLocal?'unconfirmed':'miss';
  } catch { return 'unconfirmed'; }
}

/** Existing Smart Offline Sync requests the same persistent Android transfer
 * owner after verifying its catalogue. Older APKs/PWA remain unchanged. */
export async function syncNativeCompressedVideos(signal:AbortSignal,onProgress:(state:OriginalJob)=>void,deviceLocal=false):
    Promise<'unsupported'|'complete'|'partial'|'paused'|'pending'> {
  if(!bridge() || (blocked && !videoRecovered && !clearSucceeded)) return 'unsupported';
  const version=epoch;
  let job:string|null=null;
  try {
    const native=(window as Window & {HavanaNativeUploads?: {
      supportsNativeCompressedOffline?:()=>boolean;
    }}).HavanaNativeUploads;
    if(native?.supportsNativeCompressedOffline?.()!==true) return 'unsupported';
    for(let attempt=0;attempt<3 && (!blocked || videoRecovered || clearSucceeded) && version===epoch && !signal.aborted;attempt++) {
      const reply=await send({op:deviceLocal?'original-device-sync':'original-sync'},60000);
      if(version!==epoch) return 'pending';
      if(!reply?.busy) { job=reply?.ok && reply.job ? reply.job:null; if(job && blocked) videoRecovered=true; break; }
      await new Promise<void>(resolve=>setTimeout(resolve,200));
    }
    if(!job) return signal.aborted?'paused':'pending';
    let failures=0;
    while((!blocked || videoRecovered) && version===epoch) {
      if(signal.aborted) {
        // Exact job only. A stale cancel cannot stop a successor/audio job.
        for(let attempt=0;attempt<5 && (!blocked || videoRecovered) && version===epoch;attempt++) {
          const reply=await send({op:deviceLocal?'original-device-pause':'original-sync-pause',job},10000);
          if(reply?.ok) return 'paused';
          await new Promise<void>(resolve=>setTimeout(resolve,300));
        }
        return 'pending';
      }
      const status=await originalStatus(job,deviceLocal);
      if(status?.job===job) {
        failures=0;
        onProgress(status);
        if(status.state==='SUCCEEDED') return 'complete';
        if(status.state==='FAILED') return 'partial';
        if(status.state==='CANCELLED') return 'paused';
      } else if(++failures>=5) return 'pending';
      await new Promise<void>(resolve=>setTimeout(resolve,2000));
    }
    return 'pending';
  } catch { return 'pending'; }
}
