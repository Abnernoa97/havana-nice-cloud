import assert from 'node:assert/strict';
import { observeGalleryMediaResources, recordParity, readParityMetrics } from '../src/gallery-resource-telemetry-test-build.mjs';

// Do not use real DOM, Google Drive, Durable Objects or Cloudflare.
const storage = new Map();
const timers = new Map();
let counter = 0;
const listeners = new Map();
const day = new Date().toISOString().slice(0, 10);
globalThis.window = {
  location: { origin: 'https://havana-cloud.test' },
  localStorage: {
    getItem: k => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, v),
  },
  setTimeout: callback => { const id = ++counter; timers.set(id, callback); return id; },
  clearTimeout: id => timers.delete(id),
  addEventListener: (name, fn) => listeners.set(name, fn),
  removeEventListener: name => listeners.delete(name),
};
globalThis.document = {
  visibilityState: 'visible',
  addEventListener: (name, fn) => listeners.set(name, fn),
  removeEventListener: name => listeners.delete(name),
};
let observed = null;
let disconnected = false;
globalThis.PerformanceObserver = class {
  constructor(callback) { observed = callback; }
  observe(opts) { assert.equal(opts.type, 'resource'); }
  disconnect() { disconnected = true; }
};
const stop = observeGalleryMediaResources();
assert.equal(typeof stop,'function');
assert.equal(disconnected,false);
const resources = [
 {initiatorType:'img',name:'https://havana-cloud.test/api/media/private-key-1/thumbnail?retry=1'},
 {initiatorType:'img',name:'https://havana-cloud.test/api/media/private-key-2/thumbnail'},
 {initiatorType:'img',name:'https://havana-cloud.test/api/media/private-key-2/preview?v=2'},
 {initiatorType:'img',name:'https://havana-cloud.test/api/media/private-key-2/content'},
 {initiatorType:'video',name:'https://havana-cloud.test/api/media/private-key-3/content'},
 {initiatorType:'fetch',name:'https://havana-cloud.test/api/media/private-key-3/thumbnail'},
 {initiatorType:'img',name:'https://attacker.test/api/media/private-key-3/thumbnail'},
 {initiatorType:'img',name:'https://havana-cloud.test/api/media/private-key-4/metadata'},
 {initiatorType:'img',name:'https://havana-cloud.test/assets/logo.png'},
];
observed({getEntries:()=>resources});
assert.equal(timers.size, 1, 'only one batched localStorage flush for nine resources');
for(const callback of timers.values()) callback();
const saved = JSON.parse(storage.get('hn-cloud-activity-diagnostics-v1'));
assert.equal(saved.date,day);
assert.equal(saved.counts.galleryThumbnailResources,2);
assert.equal(saved.counts.galleryPreviewResources,1);
assert.equal(saved.counts.galleryOriginalResources,2);
assert.equal(saved.counts.semanticOnlineThumbnail,0);
assert(!JSON.stringify(saved).includes('private-key'), 'no filenames, IDs or URLs in metrics');
assert(!JSON.stringify(saved).includes('attacker.test'));
stop();
assert.equal(disconnected,true);
console.log('Passive Resource Timing counters passed; no media requests made.');

const valid={initiatorType:'img',name:'https://havana-cloud.test/api/media/drime%3Aprivate-key/thumbnail',duration:12,transferSize:0,decodedBodySize:24};
const stop2=observeGalleryMediaResources();observed({getEntries:()=>[valid,{...valid,name:'https://attacker.test/api/media/drime%3Asecret/thumbnail'},{...valid,initiatorType:'fetch'}]});
for(let i=1;i<=200;i++)recordParity('drime','drime-queue','unknown',i);
const metrics=readParityMetrics();const queue=metrics.find(x=>x.category==='drime / drime-queue / unknown');assert.equal(queue.count,200);assert.equal(queue.samples,128);assert.equal(queue.p50,136);assert.equal(queue.p95,194);
assert.equal(metrics.find(x=>x.category==='drime / thumbnail-resource / browser-cache-indicated').count,1);assert(!JSON.stringify(metrics).includes('private-key'));assert(!JSON.stringify(metrics).includes('attacker.test'));stop2();

const {readFileSync}=await import('node:fs');
const {stripTypeScriptTypes}=await import('node:module');
const metricSource=stripTypeScriptTypes(readFileSync('src/services/gallery-parity-metrics.ts','utf8'),{mode:'strip'});
const timing=await import('data:text/javascript;base64,'+Buffer.from(metricSource).toString('base64'));
const item={storageProvider:'drime',accountId:'drime:primary',remoteId:'123'};
timing.observeUploadDone('drime',['123','456'],100);
timing.observeUploadDone('google',['drive-id','123'],100);
timing.observeUploadThumbnail({...item,storageProvider:'google-drive'},110);
timing.observeUploadThumbnail(item,250);
timing.observeUploadThumbnail(item,350);
timing.observeUploadThumbnail({...item,remoteId:'456'},300101);
timing.observeUploadThumbnail({storageProvider:'google-drive',accountId:'google:1',remoteId:'drive-id'},300);
timing.observeUploadThumbnail({storageProvider:'google-drive',accountId:'google:1',remoteId:'123'},400);
const summary=timing.readParityMetrics();
assert.deepEqual(summary,[
 {category:'drime / upload-observed-to-thumbnail / aborted',count:1,samples:1,p50:300000,p95:300000,max:300000},
 {category:'drime / upload-observed-to-thumbnail / unknown',count:1,samples:1,p50:150,p95:150,max:150},
 {category:'google / upload-observed-to-thumbnail / unknown',count:2,samples:2,p50:200,p95:300,max:300}
]);
assert(!JSON.stringify(summary).includes('"remoteId"'));


// Passive P2 metrics: local wait and HD display must not disappear into other categories.
timing.recordParity('drime','thumbnail-local-wait','local',12);
timing.recordParity('drime','thumbnail-local-wait','unknown',250);
timing.parityResource({name:'https://havana-cloud.test/api/media/drime%3Aprivate-hd/display?drimeId=123',initiatorType:'img',duration:37,transferSize:80,decodedBodySize:64},'https://havana-cloud.test');
const p2=timing.readParityMetrics();
assert.equal(p2.find(x=>x.category==='drime / display-resource / network-or-cache').p50,37);
assert.equal(p2.find(x=>x.category==='drime / thumbnail-local-wait / local').p50,12);
assert.equal(p2.find(x=>x.category==='drime / thumbnail-local-wait / unknown').p50,250);
assert(!JSON.stringify(p2).includes('private-hd'));


// P6: count constructor calls, not synthetic device latency. Preserve both
// diagnostic streams, malformed-key counting and origin isolation.
{
 const RealURL=globalThis.URL;let parses=0;
 globalThis.URL=class extends RealURL{constructor(...args){super(...args);parses++;}};
 try{
  const stop3=observeGalleryMediaResources();
  const img={initiatorType:'img',duration:5,transferSize:0,decodedBodySize:12};
  const origin='https://havana-cloud.test';
  const before=JSON.parse(storage.get('hn-cloud-activity-diagnostics-v1')).counts;
  const entries=[
   ...Array.from({length:400},(_,i)=>({...img,name:origin+'/api/media/drime%3A'+i+'/thumbnail'})),
   {...img,name:origin+'/api/media/%ZZ/thumbnail'},
   {...img,name:origin+'/api/media/drime%3A1/display'},
   {...img,name:origin+'/api/bootstrap',initiatorType:'fetch'},
   {...img,name:origin+'/api/media/drime%3A2/preview',initiatorType:'fetch'},
   {...img,name:'https://outside.test/api/media/drime%3A2/thumbnail'}
  ];
  observed({getEntries:()=>entries});assert.equal(parses,entries.length);
  stop3();
  const after=JSON.parse(storage.get('hn-cloud-activity-diagnostics-v1')).counts;
  assert.equal(after.galleryThumbnailResources-before.galleryThumbnailResources,401);
  assert.equal(after.galleryOriginalResources,before.galleryOriginalResources);
  assert.equal(after.galleryPreviewResources,before.galleryPreviewResources);
  assert(!JSON.stringify(after).includes('%ZZ'));
 }finally{globalThis.URL=RealURL;}
}


// GAL02B1: reuse the existing passive observer; preserve baseline categories,
// split only available resource phases, and never infer physical disk hits.
{
 const origin='https://havana-cloud.test';
 const image={name:origin+'/api/media/drime%3Aphase-fixture/thumbnail',initiatorType:'img',duration:9000,transferSize:0,decodedBodySize:100,startTime:100,requestStart:8100,responseStart:8900,responseEnd:9100,workerStart:101};
 timing.parityResource(image,origin);
 const result=()=>timing.readParityMetrics();
 const get=(metric,source)=>result().find(x=>x.category==='drime / '+metric+' / '+source);
 assert.equal(get('thumbnail-resource','browser-cache-indicated').p50,9000);
 assert.equal(get('thumbnail-before-request','service-worker-indicated').p50,8000);
 assert.equal(get('thumbnail-response-wait','service-worker-indicated').p50,800);
 assert.equal(get('thumbnail-response-body','service-worker-indicated').p50,200);
 const prior=get('thumbnail-before-request','service-worker-indicated').count;
 for(const patch of [{requestStart:0,responseStart:0,responseEnd:0},{requestStart:99,responseStart:0,responseEnd:0},{requestStart:NaN,responseStart:0,responseEnd:0},{requestStart:10000,responseStart:0,responseEnd:0},{name:'https://outside.test/api/media/drime%3Aphase-fixture/thumbnail'},{name:origin+'/api/media/drime%3Aphase-fixture/preview'}])
   timing.parityResource({...image,...patch},origin);
 assert.equal(get('thumbnail-before-request','service-worker-indicated').count,prior);
 assert.equal(get('thumbnail-response-wait','service-worker-indicated').count,1);
 assert.equal(get('thumbnail-response-body','service-worker-indicated').count,1);
 timing.parityResource({...image,workerStart:0},origin);
 assert.equal(get('thumbnail-before-request','browser-cache-indicated').p50,8000);
 timing.recordParity('drime','thumbnail-session-memory','local',12);
 assert.equal(get('thumbnail-session-memory','local').p50,12);
 assert(!JSON.stringify(result()).includes('phase-fixture'));
 const grid=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
 assert.match(grid,/if\(isDrime&&sessionThumb&&src===sessionUrl\)recordParity\('drime','thumbnail-session-memory','local',elapsed\)/);
 console.log('PASS GAL02B1 optional phase and verified memory metrics, no network or storage changes');
}


// GAL04B: explicit fetch phases are distinct from native img ResourceTiming.
// Invalid, reversed or nonfinite clocks never add a partial sample.
{
 const get=(metric,source)=>timing.readParityMetrics().find(x=>x.category==='drime / '+metric+' / '+source);
 timing.recordDrimeThumbnailFetch('edge-hit',100,900,1100);
 assert.equal(get('drime-thumbnail-fetch-headers','edge-hit').p50,800);
 assert.equal(get('drime-thumbnail-fetch-body','edge-hit').p50,200);
 for(const args of [[-1,20,30],[100,99,200],[100,200,199],[NaN,20,30],[100,Infinity,200]])
   timing.recordDrimeThumbnailFetch('edge-hit',...args);
 assert.equal(get('drime-thumbnail-fetch-headers','edge-hit').count,1);
 assert.equal(get('drime-thumbnail-fetch-body','edge-hit').count,1);
 timing.recordDrimeThumbnailFetch('edge-miss',100,110,110);
 assert.equal(get('drime-thumbnail-fetch-body','edge-miss').p50,0);
 const hook=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 assert.ok(hook.indexOf('const headersAt=')>hook.indexOf('const response=await fetch('));
 assert.ok(hook.indexOf('const bodyAt=')>hook.indexOf('const blob=new Blob(parts'));
 assert.ok(hook.indexOf('if(thumbnailFetch)recordDrimeThumbnailFetch')>hook.indexOf('if(attempt.signal.aborted||!blob.size'));
 console.log('PASS GAL04B successful explicit thumbnail fetch phases only');
}
