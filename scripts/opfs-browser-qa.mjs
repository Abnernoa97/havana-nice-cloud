// Real Chromium OPFS smoke test on loopback (a secure context).
// This is NOT physical Android/iPhone QA; there are no users, Google sessions,
// uploads, API calls, or pre-existing storage. Chrome profile is ephemeral.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {transformSync} from 'esbuild';
import {runChromeDom} from './chrome-cdp.mjs';

const entry=resolve(import.meta.dirname, '..','src/features/offline-video/opfs-diagnostics.ts');
const compiled=transformSync(readFileSync(entry,'utf8'),{
  loader:'ts',format:'esm',target:'es2022'
}).code;
const html = '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
  '<pre id="report">Not started</pre>' +
  '<script type="module">' +
  "import {inspectVideoOpfs,probeVideoOpfs} from '/probe.js';" +
  'const el=document.getElementById("report");' +
  'try {' +
  'const capabilities=await inspectVideoOpfs();' +
  'const result=await probeVideoOpfs();' +
  'const worker=await new Promise((resolve,reject)=>{' +
  'const task=new Worker("/opfs-worker-fixture.js",{type:"module"});' +
  'const timeout=setTimeout(()=>{task.terminate();reject(Error("worker timeout"));},9000);' +
  'task.onmessage=event=>{clearTimeout(timeout);task.terminate();resolve(event.data);};' +
  'task.onerror=event=>{clearTimeout(timeout);task.terminate();reject(Error(event.message));};' +
  'task.postMessage({run:true});' +
  '});' +
  'el.textContent=JSON.stringify({capabilities,result,worker,secure:isSecureContext,origin:location.origin});' +
  '} catch(error) {el.textContent=JSON.stringify({fatal:String(error)});}' +
  'el.dataset.ready="true";' +
  '</script></body></html>';
let unexpected=[];
const server=createServer((req,res)=>{
  const path=new URL(req.url||'/','http://127.0.0.1').pathname;
  if (path==='/') {
    res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
    res.end(html);
  } else if(path==='/probe.js') {
    res.writeHead(200,{'content-type':'text/javascript; charset=utf-8','cache-control':'no-store'});
    res.end(compiled);
  } else if(path==='/opfs-worker-fixture.js') {
    res.writeHead(200,{'content-type':'text/javascript; charset=utf-8','cache-control':'no-store'});
    res.end(readFileSync(resolve(import.meta.dirname,'opfs-worker-fixture.mjs'),'utf8'));
  } else if(path==='/favicon.ico') {
    // Chrome may request its conventional favicon without any app code.
    // It is not an API, video or private asset request.
    res.writeHead(204,{'cache-control':'no-store'});
    res.end();
  } else {
    unexpected.push(path);
    res.writeHead(404);
    res.end('Not found');
  }
});
await new Promise((resolve,reject)=>{
  server.once('error',reject);
  server.listen(0,'127.0.0.1',resolve);
});
try {
  const port=server.address().port;
  const dom=await runChromeDom({
    url:'http://127.0.0.1:'+port+'/',
    selector:'js:document.querySelector("#report")?.dataset.ready==="true"',
    timeoutMs:22000,
  });
  const match=dom.match(/<pre id="report" data-ready="true">([^<]+)<\/pre>/);
  assert.ok(match,'Isolated OPFS test report missing: '+dom.slice(-950));
  const report=JSON.parse(match[1]);
  assert.equal(report.fatal,undefined,'Unexpected browser failure: '+report.fatal);
  assert.equal(report.secure,true,'Loopback must be treated as a secure browser context');
  assert.equal(report.capabilities.apiAvailable,undefined,'Use the audited supported contract');
  assert.equal(report.capabilities.supported,true,'Chromium must expose navigator.storage.getDirectory');
  assert.equal(report.capabilities.rootAccessible,true,'OPFS root unavailable in actual browser');
  assert.equal(report.result.success,true,'Real Chrome OPFS write/read/cleanup failed: '+JSON.stringify(report.result));
  assert.equal(report.result.exact,true);
  assert.equal(report.result.deleted,true);
  assert.ok(report.result.written>0 && report.result.written===report.result.read);
  assert.equal(report.worker?.success,true,'Dedicated Web Worker OPFS write/read/delete failed: '+JSON.stringify(report.worker));
  assert.equal(report.worker?.readbackExact,true);
  assert.equal(report.worker?.deleted,true);
  assert.equal(report.worker?.dedicatedWorker,true);
  assert.ok(report.worker.bytesWritten>0 && report.worker.bytesWritten===report.worker.bytesRead);
  assert.equal(report.worker?.syncHandleSupported,true,
    'Headless Chromium must support createSyncAccessHandle inside a dedicated worker');
  assert.deepEqual(unexpected,[],'No additional resources or private APIs may be requested');
  console.log('OPFS REAL BROWSER QA: '+JSON.stringify({
    chrome:true,secureContext:true,temporaryBytes:report.result.written,
    exactRead:report.result.exact,cleaned:report.result.deleted,
    workerSyncHandle:report.worker.syncHandleSupported,
    workerBytesWritten:report.worker.bytesWritten,
    workerReadbackExact:report.worker.readbackExact,
    workerCleaned:report.worker.deleted,
    originUsageEstimate:report.capabilities.usageEstimateBytes,
    originQuotaEstimate:report.capabilities.quotaEstimateBytes,
    persistenceGranted:report.capabilities.persistent,
    realSamsungQA:false,realIphoneQA:false,productionTouched:false,
  }));
} finally {
  await new Promise(resolve=>server.close(resolve));
}
