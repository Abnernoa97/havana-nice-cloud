import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { recordParity, type ParitySource } from '../services/gallery-parity-metrics';
import { drimeSessionThumbnailMemory as memory, type DrimeThumbnailProof } from '../services/drime-thumbnail-memory';
import { offerVerifiedDrimeThumbnail, offerVerifiedGoogleThumbnail, googleThumbnailProof } from '../features/offline/engine';
import type { MediaRecord } from '../services/media-types';
import { drimeCachedSnapshotHint } from '../../integrations/drime/edge-thumbnail';

export function retainDecodedDrimeThumbnail(item:MediaRecord,blob:Blob,generation:number):void{
  offerVerifiedDrimeThumbnail(item,blob,()=>generation===memory.generation);
}

/** Shared cache-first URL lifecycle for gallery and viewer. The verified
 * bytes have one memory owner; each mounted surface owns its object URL. */
export function useDrimeSessionImage(proof:DrimeThumbnailProof|null,enabled:boolean) {
  const key=proof?.key||'',size=proof?.size||0;
  const [entry,setEntry]=useState<{key:string;url:string;blob:Blob;generation:number}|null>(null);
  useLayoutEffect(()=>{
    setEntry(null);
    if(!enabled||!key)return;
    const blob=memory.get({key,size});
    if(!blob)return;
    const url=URL.createObjectURL(blob);
    setEntry({key,url,blob,generation:memory.generation});
    return()=>URL.revokeObjectURL(url);
  },[enabled,key,size]);
  const session=enabled&&key&&entry?.key===key&&entry.generation===memory.generation?entry:null;
  const discard=()=>{
    if(!session||!proof)return;
    memory.discard(proof,session.blob,session.generation);
    setEntry(null);
  };
  return {session,url:session?.url,discard};
}

type Result = {url: string|null; status:'idle'|'loading'|'ready'|'error'|'limited'; httpStatus?:number; upstreamStatus?:boolean; catalogUnavailable?:boolean; discardDecoded?:()=>void};
type Job = {src:string; priority:number; signal:AbortSignal; finish:(result:Result)=>void; attempts:number; localDeferred?:boolean; catalogRetries:number; lastHttpStatus?:number; catalogUnavailable?:boolean; deadline:number; readyAt:number; maxBytes:number; memoryProof:DrimeThumbnailProof|null; networkOnly:boolean; snapshotHint?:string; retainItem?:MediaRecord; generation:number; enqueuedAt:number};
// A decoding failure must discard only the exact bytes shown by this request.
function decodedResult(blob:Blob,proof:DrimeThumbnailProof|null,generation:number):Result {
  return {url:URL.createObjectURL(blob),status:'ready',discardDecoded:()=>{
    if(proof)memory.discard(proof,blob,generation);
  }};
}
const queue:Job[]=[];
let active=0, activeOriginals=0, nextStart=0, cooldownUntil=0, recoveryPauseUntil=0, catalogPauseUntil=0;
let interval=750, successes=0, lastIncrease=0;
const inFlightDerivatives=new Set<string>();
let timer:ReturnType<typeof setTimeout>|undefined;
const delay=(ms:number)=>Math.max(0,ms);
// One per-attempt timeout for bounded derivatives, never an original.
// Use AbortController so older Android WebViews need no AbortSignal.any.
function thumbnailAttempt(job:Job) {
  if (!/\/(thumbnail|preview|display)(?:\?|$)/.test(job.src)) return {signal:job.signal,dispose:()=>{}};
  const controller=new AbortController();
  const abort=()=>controller.abort();
  job.signal.addEventListener('abort',abort,{once:true});
  if(job.signal.aborted)abort();
  const timer=setTimeout(abort,Math.min(45000,Math.max(0,job.deadline-Date.now())));
  return {signal:controller.signal,dispose:()=>{
    clearTimeout(timer);
    job.signal.removeEventListener('abort',abort);
  }};
}
// A verified derivative can probe the existing edge cache even during a
// provider cooldown. The authenticated Worker admits only real misses.
// Local 429s defer only the affected job; unrelated verified edge probes
// must not wait. A local-only deferred retry may recheck the edge once its
// server-specified delay expires; genuine provider throttling still applies.
function mayProbeCachedDerivative(job:Pick<Job,'memoryProof'|'attempts'|'priority'|'networkOnly'|'localDeferred'>):boolean {
  return !!job.memoryProof&&!job.networkOnly&&(job.attempts===0||job.localDeferred===true)&&job.priority<3;
}
// Another tile/slide may have received the same verified derivative while
// this job was waiting. Recheck the SAME memory before spending a slot.
function queuedDerivativeBlob(job:Job):Blob|null {
  if(job.networkOnly||job.priority>=3||!job.memoryProof||job.signal.aborted||
     job.generation!==memory.generation)return null;
  const blob=memory.get(job.memoryProof);
  return blob&&blob.size<=job.maxBytes?blob:null;
}
// A marked 503 means the server could not safely resolve the catalog.
// Its SQL quota guard lasts up to 60 seconds. Keep one shared pause, not
// one timer per tile; local verified hits still drain before network admission.
function isDirectSource(src:string):boolean{return /[?&]drimeId=/.test(src);}
function isOnlineCatalogDerivative(job:Pick<Job,'src'|'priority'|'networkOnly'>):boolean {
  return !isDirectSource(job.src)&&!job.networkOnly&&job.priority<3&&/^\/api\/media\/[^/]+\/(thumbnail|preview|display)(?:\?|$)/.test(job.src);
}
function catalogRetryAt(job:Job,now:number,pauseUntil:number,generation:number,wait=60000):number|null {
  const due=Math.max(now+wait,pauseUntil);
  return isOnlineCatalogDerivative(job)&&job.catalogRetries<1&&job.attempts<5&&
    !job.signal.aborted&&job.generation===generation&&due<job.deadline?due:null;
}
function catalogReadyAt(job:Job):number {
  return isOnlineCatalogDerivative(job)?Math.max(job.readyAt,catalogPauseUntil):job.readyAt;
}
// The gallery and viewer may request the very same immutable JPEG. Wait for
// the existing fetch instead of spending another admission slot. The next
// schedule drains its verified bytes from session memory before networking.
function inFlightDerivativeKey(job:Job):string|null {
  return !job.networkOnly&&job.priority<3&&job.memoryProof&&job.generation===memory.generation
    ? JSON.stringify([job.generation,job.memoryProof.key,job.memoryProof.size]):null;
}
function hasInFlightDerivative(job:Job):boolean {
  const key=inFlightDerivativeKey(job);return key!==null&&inFlightDerivatives.has(key);
}
function schedule() {
  if(timer!==undefined){clearTimeout(timer);timer=undefined;}
  for(let i=queue.length-1;i>=0;i--){
    const j=queue[i];
    if(j.signal.aborted||j.generation!==memory.generation||Date.now()>=j.deadline||(j.networkOnly&&!isDirectSource(j.src)&&Date.now()<recoveryPauseUntil)){
      queue.splice(i,1);
      j.finish({url:null,status:j.signal.aborted||j.generation!==memory.generation?'idle':'limited',httpStatus:j.lastHttpStatus,catalogUnavailable:j.catalogUnavailable});
    }
  }
  for(let i=queue.length-1;i>=0;i--){
    const job=queue[i],cached=queuedDerivativeBlob(job);
    if(!cached)continue;
    queue.splice(i,1);
    if(job.retainItem)offerVerifiedDrimeThumbnail(job.retainItem,cached,()=>job.generation===memory.generation);
    recordParity('drime','drime-body','local',0);
    job.finish(decodedResult(cached,job.memoryProof,job.generation));
  }
  if(active>=6||!queue.length)return;
  const now=Date.now();
  const due=Math.max(nextStart,cooldownUntil);
  // Selection and wake-up use the same eligibility calculation; no second
  // scheduling policy that could disagree or repeatedly wake too early.
  const eligibleAt=(j:Job):number=>{
    if(j.priority>=3)return activeOriginals===0?Math.max(j.readyAt,cooldownUntil):Infinity;
    if(hasInFlightDerivative(j)||active>=5)return Infinity;
    if(mayProbeCachedDerivative(j))return Math.max(catalogReadyAt(j),j.attempts>0?cooldownUntil:0);
    return active<(interval<=500?3:2)?Math.max(catalogReadyAt(j),due):Infinity;
  };
  const available=queue.filter(j=>eligibleAt(j)<=now).sort((a,b)=>b.priority-a.priority);
  const job=available[0];
  if(!job){
    const earliest=Math.min(...queue.map(j=>Math.min(eligibleAt(j),j.deadline)));
    timer=setTimeout(schedule,delay(earliest-now));return;
  }
  const fastJob=mayProbeCachedDerivative(job);
  job.localDeferred=false;
  queue.splice(queue.indexOf(job),1);
  const derivativeKey=inFlightDerivativeKey(job);
  if(derivativeKey!==null)inFlightDerivatives.add(derivativeKey);
  active++;if(job.priority>=3)activeOriginals++;else if(!fastJob)nextStart=now+interval;
  const scheduledStart=nextStart;
  const started=performance.now();
  recordParity('drime','drime-queue','unknown',started-job.enqueuedAt);
  void (async()=>{
    const attempt=thumbnailAttempt(job);
    try{
      // A catalog-recovery read must reach the authenticated server. Never
      // accept the service worker's unverified fallback for a local miss.
      const revalidate=!!job.memoryProof&&!job.networkOnly&&job.priority<3;
      const response=await fetch(job.src,{credentials:'same-origin',signal:attempt.signal,cache:revalidate?'no-cache':'no-store',headers:{...(job.networkOnly?{'x-hn-offline-sync':'1'}:revalidate?{'x-hn-drime-revalidate':'1'}:{}),...(job.snapshotHint?{'x-hn-drime-snapshot':job.snapshotHint}:{})}});
      if(job.signal.aborted||job.generation!==memory.generation){
        if(response.body)await response.body.cancel().catch(()=>{});
        job.finish({url:null,status:'idle'});return;
      }
      if(job.networkOnly&&!isDirectSource(job.src)&&response.status===503){
        if(response.headers.get('x-hn-drime-recovery-miss')!=='1')recoveryPauseUntil=Date.now()+60000;
        if(response.body)await response.body.cancel().catch(()=>{});
        job.finish({url:null,status:'limited',httpStatus:503,catalogUnavailable:response.headers.get('x-hn-drime-recovery-miss')==='1'});return;
      }
      if(response.status===503&&response.headers.get('x-hn-drime-recovery-miss')==='1'&&isOnlineCatalogDerivative(job)){
        if(response.body)await response.body.cancel().catch(()=>{});
        const now=Date.now();
        // Scoped catalog mutation is not an account-wide quota outage.
        const scoped=response.headers.get('x-hn-drime-catalog-scope')==='item';
        if(!scoped)catalogPauseUntil=Math.max(catalogPauseUntil,now+60000);
        job.lastHttpStatus=503;job.catalogUnavailable=true;
        recordParity('drime','drime-body','error',performance.now()-started);
        const retryAt=catalogRetryAt(job,now,catalogPauseUntil,memory.generation,scoped?2000:60000);
        if(retryAt!==null){
          job.catalogRetries++;job.attempts++;job.readyAt=retryAt;
          job.enqueuedAt=performance.now();queue.push(job);
        }else job.finish({url:null,status:'limited',httpStatus:503,catalogUnavailable:true});
        return;
      }
      const upstreamCode=response.headers.get('x-hn-drime-upstream-status');
      if(upstreamCode==='401'||upstreamCode==='403'){
        if(response.body)await response.body.cancel().catch(()=>{});
        job.finish({url:null,status:'error',httpStatus:Number(upstreamCode),upstreamStatus:true});
        return;
      }
      // Temporary provider errors must not trigger an original-size fallback.
      // A bounded derivative retry uses the existing shared provider pacing.
      if([408,500,502,503,504].includes(response.status)&&(isOnlineCatalogDerivative(job)||isDirectSource(job.src)&&job.priority<3)){
        if(response.body)await response.body.cancel().catch(()=>{});
        const raw=Number(response.headers.get('retry-after')||5);
        const wait=Math.max(1,Math.min(3600,Number.isFinite(raw)?raw:5))*1000;
        // An individual upstream failure is not proof of account throttling.
        // Retry this image only; HTTP 429 still controls account-wide pacing.
        job.lastHttpStatus=response.status;job.catalogUnavailable=false;
        recordParity('drime','drime-body','error',performance.now()-started);
        job.readyAt=Date.now()+wait;job.attempts++;job.catalogRetries++;
        if(job.catalogRetries===1&&job.attempts<6&&job.readyAt<job.deadline&&!job.signal.aborted&&job.generation===memory.generation){
          job.enqueuedAt=performance.now();queue.push(job);
        }else job.finish({url:null,status:'limited',httpStatus:response.status});
        return;
      }
      if(response.status===429){
        const header=Number(response.headers.get('retry-after')||60);
        const wait=Math.max(1,Math.min(3600,Number.isFinite(header)?header:60))*1000;
        if(response.body)await response.body.cancel().catch(()=>{});
        // Local admission is also 429; use the actual Retry-After, not repeated full-file fallback.
        const local=response.headers.get('x-hn-drime-admission')==='local';
        recordParity('drime','drime-body',local?'rate-local':'rate-provider',performance.now()-started);
        if(!local){cooldownUntil=Math.max(cooldownUntil,Date.now()+wait);interval=Math.min(1500,Math.max(750,interval*2));successes=0;lastIncrease=cooldownUntil;}
        job.lastHttpStatus=429;job.catalogUnavailable=false;
        job.attempts++;job.localDeferred=local;
        // Store only the affected job's own delay for a local admission denial.
        // The scheduler still enforces the independent provider cooldown.
        job.readyAt=(local?Date.now()+wait:Math.max(cooldownUntil,Date.now()+wait))+Math.floor(Math.random()*250);
        if(job.attempts<6&&job.readyAt<job.deadline&&!job.signal.aborted){job.enqueuedAt=performance.now();queue.push(job);}
        else job.finish({url:null,status:'limited',httpStatus:429});
        return;
      }
      if(!response.ok||!response.headers.get('content-type')?.startsWith('image/')){
        if(response.body)await response.body.cancel().catch(()=>{});
        job.finish({url:null,status:'error',httpStatus:response.ok?undefined:response.status});return;
      }
      // Derivatives are capped at 1 MiB; only the actively opened photo can use a larger bound.
      const length=Number(response.headers.get('content-length')||0);
      if(length>job.maxBytes){if(response.body)await response.body.cancel().catch(()=>{});job.finish({url:null,status:'error'});return;}
      const reader=response.body?.getReader();
      if(!reader){job.finish({url:null,status:'error'});return;}
      let size=0;const parts:Uint8Array<ArrayBuffer>[]=[];
      try {for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>job.maxBytes)break;parts.push(new Uint8Array(value));}}finally{await reader.cancel().catch(()=>{});}
      const blob=new Blob(parts,{type:response.headers.get('content-type')||'image/jpeg'});
      if(job.generation!==memory.generation){job.finish({url:null,status:'idle'});return;}
      if(attempt.signal.aborted||!blob.size||size>job.maxBytes||(length>0&&length!==size)){job.finish({url:null,status:'error'});return;}
      const cacheResult=response.headers.get('x-hn-drime-memory');
      const edge=response.headers.get('x-hn-drime-edge');
      const source:ParitySource=edge==='HIT'?'edge-hit':edge==='MISS'?'edge-miss':'network-or-cache';
      recordParity('drime','drime-body',source,performance.now()-started);
      if(job.memoryProof&&['HIT','MISS','COALESCED'].includes(cacheResult||'')){
        memory.put(job.memoryProof,blob,job.generation);
        if(job.retainItem)offerVerifiedDrimeThumbnail(job.retainItem,blob,()=>job.generation===memory.generation);
      }
      // Cache hits do not consume the provider pacing slot. Keep the shared server guard for misses.
      if(cacheResult==='HIT'||cacheResult==='COALESCED'){
        if(!fastJob&&nextStart===scheduledStart)nextStart=Date.now();
      }else if(job.priority<3){successes++;if(successes>=16&&Date.now()-lastIncrease>=15000){interval=Math.max(500,interval-125);successes=0;lastIncrease=Date.now();}}
      job.finish(decodedResult(blob,job.memoryProof,job.generation));
    }catch{
      recordParity('drime','drime-body',job.signal.aborted?'aborted':'error',performance.now()-started);
      // A transient network/timeout failure is not a missing derivative.
      // Retry once; never escalate an unavailable network to a full original.
      if(!job.signal.aborted&&(isOnlineCatalogDerivative(job)||isDirectSource(job.src)&&job.priority<3)){
        job.readyAt=Date.now()+5000;job.attempts++;job.catalogRetries++;
        if(job.catalogRetries===1&&job.attempts<6&&job.readyAt<job.deadline&&job.generation===memory.generation&&navigator.onLine!==false){job.enqueuedAt=performance.now();queue.push(job);}
        else job.finish({url:null,status:'limited',httpStatus:job.lastHttpStatus});
      }else job.finish({url:null,status:job.signal.aborted?'idle':'error'});
    }
    finally{attempt.dispose();if(derivativeKey!==null)inFlightDerivatives.delete(derivativeKey);active--;if(job.priority>=3)activeOriginals--;schedule();}
  })();
  schedule();
}

/** One bounded in-memory queue per web view; verified derivatives may be reused in session memory.
 * Callers use the existing authorized offline receipt before requesting a derivative.
 */
export function useDrimeRemoteImage(src:string|undefined, enabled:boolean, priority:number, proof:string, maxBytes=1024*1024, memoryProof:DrimeThumbnailProof|null=null, networkOnly=false, retainItem?:MediaRecord, snapshotItem?:MediaRecord):Result {
  const [result,setResult]=useState<Result&{identity:string}>({identity:'',url:null,status:'idle'});
  const jobRef=useRef<Job|null>(null);
  const priorityRef=useRef(priority);
  useEffect(()=>{priorityRef.current=priority;if(jobRef.current){jobRef.current.priority=priority;schedule();}},[priority]);
  const memoryKey=memoryProof?.key||'';
  const memorySize=memoryProof?.size||0;
  const snapshotHint=snapshotItem&&(networkOnly||!!src&&isDirectSource(src))?drimeCachedSnapshotHint(snapshotItem,!!src&&/\/display(?:\?|$)/.test(src)):'';
  // Connected images use the browser's native image loader, as Drive does.
  // The authenticated endpoint still validates the original and sidecar.
  // Historical derivatives also use native image loading during normal online
  // browsing. Keep the explicit network-only recovery and original lanes intact.
  const direct=!!src&&navigator.onLine!==false&&(isDirectSource(src)||!networkOnly&&/^\/api\/media\/[^/]+\/(thumbnail|preview|display)(?:\?|$)/.test(src));
  const canRetainDirect=!!(retainItem&&memoryProof&&retainItem.mimeType.startsWith('image/')&&retainItem.drimeThumbnail&&
    !networkOnly&&snapshotHint&&src&&/\/thumbnail(?:\?|$)/.test(src)&&isDirectSource(src));
  const directUrl=enabled&&src&&direct?(snapshotHint&&isDirectSource(src)?src+'&drimeImage='+encodeURIComponent(snapshotHint)+(canRetainDirect?'&hnRetain=1':''):src):null;
  // The existing native image loader remains the request owner. Its SW may
  // offer the same verified bytes, only to this page, with no second download.
  useLayoutEffect(()=>{
    if(!directUrl||!canRetainDirect||!retainItem||!memoryKey||!navigator.serviceWorker)return;
    const expected=retainItem.drimeThumbnail!,generation=memory.generation;
    const url=new URL(directUrl,location.href).href;
    let current=true;
    const receive=(event:MessageEvent)=>{
      const data=event.data;
      if(!current||generation!==memory.generation||data?.type!=='hn-drime-image'||data.url!==url||
        !(data.blob instanceof Blob)||data.blob.type!=='image/jpeg'||data.blob.size!==expected.size)return;
      const blob=data.blob as Blob;
      void (async()=>{
        const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');
        if(!current||generation!==memory.generation||digest!==expected.sha256)return;
        memory.put({key:memoryKey,size:memorySize},blob,generation);
        offerVerifiedDrimeThumbnail(retainItem,blob,()=>generation===memory.generation);
      })().catch(()=>{});
    };
    navigator.serviceWorker.addEventListener('message',receive);
    return()=>{current=false;navigator.serviceWorker.removeEventListener('message',receive);};
  },[directUrl,canRetainDirect,memoryKey,memorySize]);
  const identity=enabled&&src&&!direct?JSON.stringify([src,proof,memoryKey,networkOnly,snapshotHint]):'';
  useEffect(()=>{
    if(!identity||!src)return;
    const controller=new AbortController();
    let objectUrl:string|null=null;
    const authorized=memoryKey&&!networkOnly?{key:memoryKey,size:memorySize}:null;
    const generation=memory.generation;
    const cached=authorized?memory.get(authorized):null;
    if(cached){if(retainItem)offerVerifiedDrimeThumbnail(retainItem,cached,()=>generation===memory.generation);recordParity('drime','drime-body','local',0);const value=decodedResult(cached,authorized,generation);objectUrl=value.url;setResult({identity,...value});return()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};}
    setResult({identity,url:null,status:'loading'});
    // Verified thumbnail and ordinary preview are identical bytes and share
    // the versioned HTTP cache key. HD/original/recovery keep their own routes.
    const requestSrc=authorized?src.replace(/\/preview(?=\?|$)/,'/thumbnail'):src;
    const job:Job={src:requestSrc,priority:priorityRef.current,signal:controller.signal,attempts:0,catalogRetries:0,maxBytes,memoryProof:authorized,networkOnly,snapshotHint,retainItem:authorized?retainItem:undefined,generation,enqueuedAt:performance.now(),readyAt:Date.now(),deadline:Date.now()+180000,finish:value=>{
      if(controller.signal.aborted||generation!==memory.generation){if(value.url)URL.revokeObjectURL(value.url);return;}
      objectUrl=value.url;setResult({...value,identity});
    }};
    jobRef.current=job;queue.push(job);schedule();
    return ()=>{controller.abort();if(jobRef.current===job)jobRef.current=null;if(objectUrl)URL.revokeObjectURL(objectUrl);schedule();};
  },[identity,src,maxBytes,memoryKey,memorySize,networkOnly,snapshotHint]);
  if(direct)return {url:directUrl,status:directUrl?'ready':'idle'};
  return identity&&result.identity===identity?result:{url:null,status:identity?'loading':'idle'};
}

/** Shared retention surface: the gallery never imports the offline writer. */
export { googleThumbnailProof };
export function useGoogleThumbnailRetention(proof:string|null,src:string|undefined,item:MediaRecord|undefined):void{
  useLayoutEffect(()=>{
    if(!proof||!src||!item||!navigator.serviceWorker)return;
    const generation=memory.generation,url=new URL(src,location.href).href;
    let active=true;
    const receive=(event:MessageEvent)=>{
      const data=event.data;
      if(!active||generation!==memory.generation||data?.type!=='hn-google-thumbnail'||
         data.url!==url||data.proof!==proof||!(data.blob instanceof Blob))return;
      offerVerifiedGoogleThumbnail(item,data.blob,proof,()=>generation===memory.generation);
    };
    navigator.serviceWorker.addEventListener('message',receive);
    return()=>{active=false;navigator.serviceWorker.removeEventListener('message',receive);};
  },[proof,src]);
}
