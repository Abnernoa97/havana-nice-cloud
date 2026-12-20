import { drimeSessionThumbnailMemory as memory } from './drime-thumbnail-memory';
import { mediaSourceUrl } from './original-media-url';
import type { MediaRecord } from './media-types';
import { GridRateLimit, readGridBytes, readGridSample } from './drime-grid-media';
import { drimeCachedSnapshotHint } from '../../integrations/drime/edge-thumbnail';

// Run only for a missing/failed Drime tile. Ordinary authenticated thumbnails,
// Google Drive, offline receipts and the original viewer bypass this queue.
const waiting=new Set<()=>Promise<void>>();
let busy=false, pausedUntil=0;
let wake:number|undefined;
function drain() {
  if (busy) return;
  const next=waiting.values().next().value;
  if (!next) return;
  const pause=pausedUntil-Date.now();
  if (pause>0) {
    window.clearTimeout(wake);
    wake=window.setTimeout(drain,pause);
    return;
  }
  waiting.delete(next);
  busy=true;
  void next().catch(()=>{}).finally(()=>{busy=false;drain();});
}
const listeners=new Map<string,Set<()=>void>>();
function publish(key:string,blob:Blob,generation:number) {
  if (generation!==memory.generation || !blob.size || blob.size>131072 || blob.type!=='image/jpeg') return;
  memory.put({key:'grid:'+key,size:blob.size},blob,generation);
  listeners.get(key)?.forEach(read=>read());
}

function encode(node:HTMLImageElement|HTMLVideoElement):Promise<Blob|null> {
  const video=node instanceof HTMLVideoElement;
  const w=video?node.videoWidth:node.naturalWidth,h=video?node.videoHeight:node.naturalHeight;
  if (!w || !h) return Promise.resolve(null);
  const scale=Math.min(1,384/Math.max(w,h));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(w*scale));
  canvas.height=Math.max(1,Math.round(h*scale));
  const context=canvas.getContext('2d',{alpha:false});
  if (!context) return Promise.resolve(null);
  context.drawImage(node,0,0,canvas.width,canvas.height);
  return new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.75));
}

// A photograph already opened by the user can repair a tile beyond the
// automatic size budget without another network request.
export async function fromViewer(key:string,node:HTMLImageElement,src:string,generation:number,retain?:(blob:Blob,generation:number)=>void) {
  if (!key || !node.complete || !node.isConnected || node.getAttribute('src')!==src ||
      generation!==memory.generation || memory.gridProof(key)) return;
  const blob=await encode(node);
  if (!blob || !node.isConnected || node.getAttribute('src')!==src || generation!==memory.generation) return;
  publish(key,blob,generation);
  if (generation===memory.generation) retain?.(blob,generation);
}

async function decode(blob:Blob,signal:AbortSignal) {
  signal.throwIfAborted();
  const video=blob.type.startsWith('video/');
  const node=video?document.createElement('video'):new Image();
  const url=URL.createObjectURL(blob);
  try {
    if (node instanceof HTMLVideoElement) {
      node.muted=true;
      node.playsInline=true;
      node.preload='auto';
    }
    await new Promise<void>((resolve,reject)=>{
      const finish=(failed:boolean)=>{
        clearTimeout(timer);
        signal.removeEventListener('abort',fail);
        node.removeEventListener('error',fail);
        node.removeEventListener(event,success);
        if (failed) reject(Error('preview_decode')); else resolve();
      };
      const event=video?'loadeddata':'load';
      const success=()=>finish(false);
      const fail=()=>finish(true);
      const timer=setTimeout(fail,5000);
      signal.addEventListener('abort',fail,{once:true});
      node.addEventListener('error',fail,{once:true});
      node.addEventListener(event,success,{once:true});
      node.src=url;
    });
    signal.throwIfAborted();
    return await encode(node);
  } finally {
    node.removeAttribute('src');
    if (node instanceof HTMLVideoElement) node.load();
    URL.revokeObjectURL(url);
  }
}

type Outcome = {image?:Blob; storedCandidate?:Blob; generated?:boolean; missing?:boolean; wait?:number; limited?:boolean};
async function checkThumbnail(url:string,signal:AbortSignal,progress:(bytes:number)=>void):Promise<Outcome> {
  const r=await fetch(url,{credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal});
  const declared=r.headers.get('content-length');
  const length=declared===null?1048576:Number(declared);
  const type=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if (r.status===200 && r.body && Number.isSafeInteger(length) && length>0 && length<=1048576 &&
      /^image\/(?:jpeg|webp|png|avif|gif)$/.test(type)) {
    const bytes=await readGridBytes(r.body,length,signal,progress,declared!==null);
    return {image:new Blob([bytes],{type})};
  }
  await r.body?.cancel().catch(()=>{});
  const upstream=r.headers.get('x-hn-drime-upstream-status');
  if (upstream==='401' || upstream==='403') return {};
  if (r.status===404 && (!upstream || upstream==='404')) return {missing:true};
  if (r.status===429) {
    const limit=new GridRateLimit(r);
    return {limited:!limit.local,wait:limit.wait};
  }
  if (r.status===408 || r.status>=500) {
    const seconds=Number(r.headers.get('retry-after') || 2);
    if (Number.isFinite(seconds) && seconds>=0 && seconds<=3600) return {wait:1000*Math.max(1,seconds)};
  }
  return {};
}

async function recover(item:MediaRecord,signal:AbortSignal,progress:(bytes:number)=>void):Promise<Outcome> {
  const base=mediaSourceUrl(item,'thumbnail',true);
  if (!base.includes('?drimeId=') || item.trashedAt || item.driveTrashed) return {};
  const url=base+'&v='+encodeURIComponent(item.driveModifiedAt||item.uploadedAt||'1');
  const hint=drimeCachedSnapshotHint(item);
  // A native <img> error carries no status. Recheck its exact descriptor
  // before consulting the vendor. A denial or a timeout is never a 404.
  let result=await checkThumbnail(hint?url+'&drimeImage='+encodeURIComponent(hint)+'&retry=grid':url,signal,progress);
  // Preserve only the bytes from the exact private sidecar route. The
  // existing offline writer still verifies the descriptor, size, SHA-256,
  // consent and quota before any physical write. Re-encoded pixels are not it.
  const storedCandidate=hint&&item.mimeType.startsWith('image/')&&
    result.image?.type==='image/jpeg'&&result.image.size===item.drimeThumbnail?.size
    ? result.image : undefined;
  if (hint && result.missing) result=await checkThumbnail(url+'&retry=vendor',signal,progress);
  if (result.image) {
    const image=await decode(result.image,signal)??undefined;
    return {image,...(image?(storedCandidate?{storedCandidate}:{generated:true}):{})};
  }
  if (!result.missing) return result;
  signal.throwIfAborted();
  const source={url:mediaSourceUrl(item,'content',true),size:item.size,mime:item.mimeType,progress};
  const image=await readGridSample(source,signal,decode)??undefined;
  return {image,...(image?{generated:true}:{})};
}

/** Each tile owns its URL. Recheck the shared session after waiting so
 * a second album cover never has to download the same repaired image. */
export function watchGridPreview(key:string,item:MediaRecord,node:HTMLImageElement,
    lifetime:AbortSignal,receive:(url:string)=>void,route?:string,
    retainStored?:(blob:Blob,generation:number)=>void,
    local?:{restore:(current:()=>boolean)=>Promise<Blob|null>;retain:(blob:Blob,generation:number)=>void}) {
  if (lifetime.aborted || !key) return;
  const generation=memory.generation;
  let controller:AbortController|undefined, timer:number|undefined, url:string|undefined;
  let visible=false, attempts=0, retryNotBefore=0, triedLocal=false;
  let observer:IntersectionObserver|undefined;
  const group=listeners.get(key)??new Set<()=>void>();
  const valid=()=>!lifetime.aborted && generation===memory.generation && node.isConnected && navigator.onLine!==false;
  const read=()=>{
    if (!valid() || url) return;
    const proof=memory.gridProof(key);
    const image=proof&&memory.get(proof);
    if (image) {
      if (route) memory.markGridRoute(key,route,image,generation);
      url=URL.createObjectURL(image);
      stop();
      observer?.disconnect();
      receive(url);
    }
  };
  const eligible=()=>valid() && visible && !document.hidden && !url;
  const schedule=(ms:number)=>{
    window.clearTimeout(timer);
    if (eligible()) timer=window.setTimeout(()=>{if (eligible()) {waiting.add(run);drain();}},Math.max(ms,retryNotBefore-Date.now()));
  };
  const retry=(ms:number)=>{
    retryNotBefore=Date.now()+ms;
    schedule(ms);
  };
  const run=async()=>{
    read();
    if (!eligible()) return;
    const own=new AbortController();
    controller=own;
    if(local&&!triedLocal){
      triedLocal=true;
      let timer:number|undefined,reading=true;
      // The existing private store must not stall the network recovery lane.
      const current=()=>reading&&eligible()&&!own.signal.aborted;
      try{
        const cached=await Promise.race([local.restore(current),new Promise<null>(resolve=>{timer=window.setTimeout(()=>{reading=false;resolve(null);},250);})]);
        if(cached&&current()){publish(key,cached,generation);return;}
      }catch{/* Leave the existing network path available. */}
      finally{
        reading=false;window.clearTimeout(timer);
        if(!eligible()||own.signal.aborted){if(controller===own)controller=undefined;}
      }
      if(!eligible()||own.signal.aborted)return;
    }
    // Never restart a slow, progressing download from byte zero.
    let received=0, timeout:number|undefined;
    const progress=(bytes:number)=>{
      received+=bytes;
      window.clearTimeout(timeout);
      timeout=window.setTimeout(()=>own.abort(),20000);
    };
    progress(0);
    try {
      const result=await recover(item,own.signal,progress);
      if (result.limited && result.wait) pausedUntil=Math.max(pausedUntil,Date.now()+result.wait);
      if (!eligible() || own.signal.aborted) return;
      if (result.image) {
        publish(key,result.image,generation);
        // The tile already has decoded pixels. Only the authenticated caller
        // can offer the original sidecar bytes to the existing private writer.
        if (result.generated && generation===memory.generation) {
          try {local?.retain(result.image,generation);} catch { /* No impact on visible pixels. */ }
        }
        if (result.storedCandidate && generation===memory.generation) {
          try {retainStored?.(result.storedCandidate,generation);} catch { /* Display is independent of storage. */ }
        }
      }
      else if (result.wait && attempts++<1) retry(result.wait);
    } catch (error) {
      if (error instanceof GridRateLimit && !error.local) pausedUntil=Math.max(pausedUntil,Date.now()+error.wait);
      if (controller!==own || !eligible() || attempts++>=1) return;
      // A decode failure or a mismatched range cannot improve by downloading
      // the same bytes twice. Retry only transport failures and timeouts.
      if (error instanceof GridRateLimit) retry(error.wait);
      else if (!received && (own.signal.aborted || error instanceof TypeError)) retry(2500);
    } finally {
      window.clearTimeout(timeout);
      if (controller===own) controller=undefined;
    }
  };
  function stop() {
    waiting.delete(run);
    window.clearTimeout(timer);
    controller?.abort();
    controller=undefined;
  }
  function update() {
    if (!eligible()) stop();
    else if (!controller) schedule(200);
  }
  group.add(read);
  listeners.set(key,group);
  lifetime.addEventListener('abort',()=>{
    stop();
    observer?.disconnect();
    document.removeEventListener('visibilitychange',update);
    group.delete(read);
    if (!group.size) listeners.delete(key);
    if (url) URL.revokeObjectURL(url);
  },{once:true});
  read();
  if (url) return;
  document.addEventListener('visibilitychange',update);
  if (typeof IntersectionObserver==='undefined') {visible=true;update();return;}
  observer=new IntersectionObserver(entries=>{visible=entries.some(e=>e.isIntersecting);update();});
  observer.observe(node);
}
