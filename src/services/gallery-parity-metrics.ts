/** Bounded anonymous session-only timings. No network, IDs, URLs or storage.
 * Time to decoded DOM layer is not a physical display/pixel measurement.
 * Percentiles use the most recent 128 samples per controlled category. */
export type ParityProvider='google'|'drime'|'shared';
export type ParityMetric='catalog-resource'|'thumbnail-resource'|'preview-resource'|'display-resource'|'original-resource'|'thumbnail-visible'|'thumbnail-local-wait'|'thumbnail-before-request'|'thumbnail-response-wait'|'thumbnail-response-body'|'thumbnail-session-memory'|'upload-observed-to-thumbnail'|'photo-layer-ready'|'original-layer-ready'|'drime-thumbnail-fetch-headers'|'drime-thumbnail-fetch-body'|'drime-queue'|'drime-body'|'video-frame'|'native-fast-queue'|'native-fast-roundtrip'|'native-fast-timeout'|'native-worker-queue'|'native-proof'|'native-disk-read'|'native-stream-queue'|'native-stream-start';
export type ParitySource='network-or-cache'|'browser-cache-indicated'|'service-worker-indicated'|'local'|'edge-hit'|'edge-miss'|'rate-local'|'rate-provider'|'error'|'aborted'|'unknown';
// Typed callers supply only fixed categories. Guard untyped runtime input as well.
const allowed=/^(google|drime|shared) \/ (catalog-resource|thumbnail-resource|preview-resource|display-resource|original-resource|thumbnail-visible|thumbnail-local-wait|thumbnail-before-request|thumbnail-response-wait|thumbnail-response-body|thumbnail-session-memory|upload-observed-to-thumbnail|photo-layer-ready|original-layer-ready|drime-thumbnail-fetch-headers|drime-thumbnail-fetch-body|drime-queue|drime-body|video-frame|native-fast-queue|native-fast-roundtrip|native-fast-timeout|native-worker-queue|native-proof|native-disk-read|native-stream-queue|native-stream-start) \/ (network-or-cache|browser-cache-indicated|service-worker-indicated|local|edge-hit|edge-miss|rate-local|rate-provider|error|aborted|unknown)$/;
type Bucket={count:number;recent:number[]};
const buckets=new Map<string,Bucket>();
export function parityProvider(item:{storageProvider?:string;accountId:string}):ParityProvider{
 return item.storageProvider==='drime'||item.accountId==='drime:primary'?'drime':'google';
}
export function recordParity(provider:ParityProvider,metric:ParityMetric,source:ParitySource,ms:number):void{
 const key=provider+' / '+metric+' / '+source;
 if(!allowed.test(key)||!Number.isFinite(ms)||ms<0)return;
 let b=buckets.get(key);
 if(!b){b={count:0,recent:[]};buckets.set(key,b);}
 b.count++;b.recent.push(Math.min(300000,Math.round(ms)));if(b.recent.length>128)b.recent.shift();
}
/** Successful explicit Drime thumbnail fetch only: wall time to headers and
 * body read/assembly. Not ResourceTiming, provider processing or pixel time.
 * No URL, storage, requests, observers or cache ownership added. */
export function recordDrimeThumbnailFetch(source:ParitySource,started:number,headersAt:number,bodyAt:number):void{
 if(![started,headersAt,bodyAt].every(Number.isFinite)||started<0||headersAt<started||bodyAt<headersAt)return;
 recordParity('drime','drime-thumbnail-fetch-headers',source,headersAt-started);
 recordParity('drime','drime-thumbnail-fetch-body',source,bodyAt-headersAt);
}
export function readParityMetrics(){
 return [...buckets.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([category,b])=>{
 const samples=[...b.recent].sort((a,b)=>a-b);const pct=(p:number)=>samples[Math.max(0,Math.ceil(samples.length*p)-1)]??0;
 return {category,count:b.count,samples:samples.length,p50:pct(.5),p95:pct(.95),max:samples.at(-1)??0};
 });
}
/** One URL parse supplies both passive resource counters. A malformed encoded
 * media key can still count as a resource, but never as a provider timing. */
export function parityResource(entry:Pick<PerformanceResourceTiming,'name'|'initiatorType'|'duration'|'transferSize'|'decodedBodySize'>&Partial<Pick<PerformanceResourceTiming,'startTime'|'requestStart'|'responseStart'|'responseEnd'|'workerStart'>>,origin:string):string|undefined{
 try{
  const url=new URL(entry.name);if(url.origin!==origin)return;
  if(url.pathname==='/api/bootstrap'&&entry.initiatorType==='fetch'){
   recordParity('shared','catalog-resource','network-or-cache',entry.duration);return;
  }
  if(entry.initiatorType!=='img'&&entry.initiatorType!=='video')return;
  const match=/^\/api\/media\/([^/]+)\/(thumbnail|preview|display|content)$/.exec(url.pathname);if(!match)return;
  try{
   const provider=decodeURIComponent(match[1]).startsWith('drime:')?'drime':'google';
   const metric=match[2]==='thumbnail'?'thumbnail-resource':match[2]==='preview'?'preview-resource':match[2]==='display'?'display-resource':'original-resource';
   const source=entry.transferSize===0&&entry.decodedBodySize>0?'browser-cache-indicated':'network-or-cache';
   recordParity(provider,metric,source,entry.duration);
   // Optional same-origin browser timing, NOT a server or disk-cache trace.
   // Preserve the historical metric and skip missing/redacted phase fields.
   if(metric==='thumbnail-resource'){
    const {startTime,requestStart,responseStart,responseEnd,workerStart}=entry;
    const phaseSource=typeof workerStart==='number'&&workerStart>0?'service-worker-indicated':source;
    if(typeof startTime==='number'&&startTime>=0&&typeof requestStart==='number'&&requestStart>0&&requestStart>=startTime&&requestStart-startTime<=entry.duration)
     recordParity(provider,'thumbnail-before-request',phaseSource,requestStart-startTime);
    if(typeof requestStart==='number'&&requestStart>0&&typeof responseStart==='number'&&responseStart>=requestStart&&responseStart-requestStart<=entry.duration)
     recordParity(provider,'thumbnail-response-wait',phaseSource,responseStart-requestStart);
    if(typeof responseStart==='number'&&responseStart>0&&typeof responseEnd==='number'&&responseEnd>=responseStart&&responseEnd-responseStart<=entry.duration)
     recordParity(provider,'thumbnail-response-body',phaseSource,responseEnd-responseStart);
   }
  }catch{/* malformed key: preserve only the anonymous resource count */}
  return match[2];
 }catch{/* Optional observation only. */}
}


// Only current-session receipts observed after the first status poll count.
// IDs are transient matching keys, not reported metrics or stored telemetry.
const recentUploadDone={drime:new Map<string,number>(),google:new Map<string,number>()};
type UploadProvider='drime'|'google';
export function observeUploadDone(provider:UploadProvider,ids:readonly string[],at=performance.now()):void{
 const pending=recentUploadDone[provider];
 for(const id of ids){
  if(!(provider==='drime'?/^[1-9][0-9]{0,15}$/:/^[A-Za-z0-9_-]{1,256}$/).test(id)||pending.has(id))continue;
  pending.set(id,at);
  if(pending.size>128){
   const oldest=pending.keys().next().value!;
   recordParity(provider,'upload-observed-to-thumbnail','aborted',at-pending.get(oldest)!);
   pending.delete(oldest);
  }
 }
}
export function observeUploadThumbnail(item:{storageProvider?:string;accountId:string;remoteId:string},at=performance.now()):void{
 const provider=parityProvider(item);
 if(provider==='shared'||provider==='drime'&&(item.storageProvider!=='drime'||item.accountId!=='drime:primary'))return;
 const pending=recentUploadDone[provider];
 const start=pending.get(item.remoteId);
 if(start===undefined)return;
 pending.delete(item.remoteId);
 if(at>=start)recordParity(provider,'upload-observed-to-thumbnail',at-start<=300000?'unknown':'aborted',at-start);
}
