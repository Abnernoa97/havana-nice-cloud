/** Bounded anonymous session-only timings. No network, IDs, URLs or storage.
 * Time to decoded DOM layer is not a physical display/pixel measurement.
 * Percentiles use the most recent 128 samples per controlled category. */
export type ParityProvider='google'|'drime'|'shared';
export type ParityMetric='catalog-resource'|'thumbnail-resource'|'preview-resource'|'original-resource'|'thumbnail-visible'|'photo-layer-ready'|'original-layer-ready'|'drime-queue'|'drime-body'|'video-frame';
export type ParitySource='network-or-cache'|'browser-cache-indicated'|'local'|'edge-hit'|'edge-miss'|'rate-local'|'rate-provider'|'error'|'aborted'|'unknown';
const providers=['google','drime','shared'] as const;
const metrics=['catalog-resource','thumbnail-resource','preview-resource','original-resource','thumbnail-visible','photo-layer-ready','original-layer-ready','drime-queue','drime-body','video-frame'] as const;
const sources=['network-or-cache','browser-cache-indicated','local','edge-hit','edge-miss','rate-local','rate-provider','error','aborted','unknown'] as const;
type Bucket={count:number;recent:number[]};
const buckets=new Map<string,Bucket>();
export function parityProvider(item:{storageProvider?:string;accountId:string}):ParityProvider{
 return item.storageProvider==='drime'||item.accountId==='drime:primary'?'drime':'google';
}
export function recordParity(provider:ParityProvider,metric:ParityMetric,source:ParitySource,ms:number):void{
 if(!providers.includes(provider)||!metrics.includes(metric)||!sources.includes(source)||!Number.isFinite(ms)||ms<0)return;
 const key=provider+' / '+metric+' / '+source;let b=buckets.get(key);
 if(!b){b={count:0,recent:[]};buckets.set(key,b);}
 b.count++;b.recent.push(Math.min(300000,Math.round(ms)));if(b.recent.length>128)b.recent.shift();
}
export function readParityMetrics(){
 return [...buckets.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([category,b])=>{
 const samples=[...b.recent].sort((a,b)=>a-b);const pct=(p:number)=>samples[Math.max(0,Math.ceil(samples.length*p)-1)]??0;
 return {category,count:b.count,samples:samples.length,p50:pct(.5),p95:pct(.95),max:samples.at(-1)??0};
 });
}
export function parityResource(entry:Pick<PerformanceResourceTiming,'name'|'initiatorType'|'duration'|'transferSize'|'decodedBodySize'>,origin:string):void{
 try{
  const url=new URL(entry.name);if(url.origin!==origin)return;
  if(url.pathname==='/api/bootstrap'&&entry.initiatorType==='fetch'){
   recordParity('shared','catalog-resource','network-or-cache',entry.duration);return;
  }
  const match=/^\/api\/media\/([^/]+)\/(thumbnail|preview|content)$/.exec(url.pathname);if(!match)return;
  const provider=decodeURIComponent(match[1]).startsWith('drime:')?'drime':'google';
  // Fetch timing for Drime UI is recorded explicitly by its queue.
  // Do not count semantic/offline fetches as gallery loads.
  if(entry.initiatorType!=='img'&&entry.initiatorType!=='video')return;
  const metric=match[2]==='thumbnail'?'thumbnail-resource':match[2]==='preview'?'preview-resource':'original-resource';
  recordParity(provider,metric,entry.transferSize===0&&entry.decodedBodySize>0?'browser-cache-indicated':'network-or-cache',entry.duration);
 }catch{/* Optional observation only. */}
}
