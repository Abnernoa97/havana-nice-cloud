import assert from 'node:assert/strict';
import {
  installCloudDiagnostics, readCloudDiagnostics,
  recordDiagnosticAction, saveCloudDiagnosticsNow,
} from '../src/cloud-diagnostics-test-build.mjs';

// Simulate the browser. Absolutely no network calls or photo content.
const store=new Map(), listeners=new Map(), timers=new Map();
let timerId=0;const used=[];
globalThis.window={
  location:{origin:'https://havana-nice-cloud.test',href:'https://havana-nice-cloud.test/'},
  localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},
  setTimeout:cb=>{let id=++timerId;timers.set(id,cb);return id;},
  clearTimeout:id=>timers.delete(id),
  addEventListener:(k,cb)=>listeners.set('window:'+k,cb),
  removeEventListener:(k)=>listeners.delete('window:'+k),
  fetch:async(input,init)=>{
    const url=typeof input==='string'?input:String(input);
    used.push(url);
    if(url.includes('failing')) throw Error('PRIVATE_TOKEN=never-log');
    const status=url.includes('/api/bootstrap')?304:
      url.includes('/api/media/duplicates')?503:
      url.includes('/api/media/testkey/preview')?401:200;
    return {status,ok:status<400};
  },
};
globalThis.document={
  visibilityState:'visible',
  addEventListener:(k,cb)=>listeners.set('document:'+k,cb),
  removeEventListener:k=>listeners.delete('document:'+k),
};
const stop=installCloudDiagnostics();
recordDiagnosticAction('openPhoto');
recordDiagnosticAction('openVideoNative');
recordDiagnosticAction('openFolder');
await window.fetch('/api/bootstrap',{headers:{'If-None-Match':'etag-private'}});
await window.fetch('/api/media/testkey/thumbnail');
await window.fetch('/api/media/testkey/preview');
await window.fetch('/api/media/duplicates');
await window.fetch('/api/google/accounts/refresh',{method:'POST'});
await window.fetch('/api/media/testkey/preview',{headers:{'X-HN-OFFLINE-SYNC':'1'}});
try { await window.fetch('/api/media/failing/thumbnail'); } catch {}
const d=readCloudDiagnostics();
assert.equal(d.actions.appLaunch,1);
assert.equal(d.actions.openPhoto,1);
assert.equal(d.actions.openVideoNative,1);
assert.equal(d.actions.openFolder,1);
assert.equal(d.requests.bootstrap.requests,1);
assert.equal(d.requests.bootstrap.http304,1);
assert.equal(d.requests.imageThumbnail.requests,2); // one success and one network error
assert.equal(d.requests.imageThumbnail.networkErrors,1);
assert.equal(d.requests.imagePreview.http4xx,1);
assert.equal(d.requests.duplicateScan.http5xx,1);
assert.equal(d.requests.driveQuota.successes,1);
assert.equal(d.requests.offlineImage.requests,1);
assert.equal(d.recentIssues.length,4); // preview 401, offline 401, duplicates 503, network error
saveCloudDiagnosticsNow();
const raw=store.get('hn-cloud-ops-summary-v1');
assert(raw && !raw.includes('testkey') && !raw.includes('PRIVATE_TOKEN') && !raw.includes('etag-private'));
assert(!raw.includes('havana-nice-cloud.test'));
stop();
assert.equal(listeners.size,0);
console.log('Unified telemetry passed 304/200/401/503/network, action events, privacy and teardown.');


// External upload and static resources must not construct diagnostic Headers.
{
 const RealHeaders=globalThis.Headers;let headers=0;
 globalThis.Headers=class extends RealHeaders{constructor(...args){super(...args);headers++;}};
 try{
  const cleanup=installCloudDiagnostics();
  const before=readCloudDiagnostics();
  await window.fetch('https://www.googleapis.com/upload/drive/v3/files',{method:'PUT',headers:{'X-Test':'fixture'}});
  await window.fetch('/assets/logo.png');
  await window.fetch('https://outside.test/other');
  assert.equal(headers,0);
  await window.fetch('/api/media/testkey/preview',{headers:{'X-HN-OFFLINE-SYNC':'1'}});
  assert.equal(headers,1);
  const after=readCloudDiagnostics();
  assert.equal(after.requests.directGoogleUpload.requests,(before.requests.directGoogleUpload?.requests??0)+1);
  assert.equal(after.requests.offlineImage.requests,before.requests.offlineImage.requests+1);
  cleanup();
 }finally{globalThis.Headers=RealHeaders;}
}

// GAL04C: copied diagnostic report must describe scope, sample gaps and
// distinct fetch phases without inventing causal provider or disk latency.
{
 const {readFileSync}=await import('node:fs');
 const report=readFileSync('src/features/profile/UnifiedCloudDiagnostics.tsx','utf8');
 for(const label of ['drime-queue','drime-thumbnail-fetch-headers','drime-thumbnail-fetch-body','thumbnail-visible','edge-hit / edge-miss','solo a miniaturas exitosas','No sumar P50/P95','Categoría ausente = sin observaciones'])
   assert.ok(report.includes(label),label);
 assert.match(report,/\.\.\.readParityMetrics\(\)\.map/);
 console.log('PASS GAL04C report explains independent session samples and fetch phase scope');
}
