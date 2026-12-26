import { readAppImplementation } from './helpers/app-source.mjs';
import { readWorkerImplementation } from './helpers/worker-source.mjs';
// Baseline recovery tests: synthetic fixtures only. NEVER fetch remote,
 // touch Google Drive, Cloudflare, phone storage, or modify real catalogs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';

const BASE = 'aa8d6e0e89a18274748c9909399e728e438e99b3';
const BACKUP2 = 'e7649637b64ea160635aec563c829b85940e4ee1';
const BACKUP3 = 'bf80ea5984015bb17845e2d707b1a03aedf81ca1';
const ORIGIN = 'https://baseline.test.invalid';
const swSource = readFileSync('public/sw.js', 'utf8');
const offlineSource = readFileSync('src/features/offline/engine.ts', 'utf8');
const mainSource = readAppImplementation();
const viewerSource = readFileSync('src/features/viewer/ViewerPhotoSurface.tsx', 'utf8');
const workerSource = readWorkerImplementation();
const videoSource = readFileSync('android/app/src/main/java/com/havananice/cloud/NativeVideoActivity.kt', 'utf8');
const docsSource = readFileSync('docs/LOCAL_FIRST_PHASE_01_GUARDRAILS.md', 'utf8');

function assertBaselineCodeUnchanged() {
  const current = execFileSync('git', ['rev-parse','HEAD'], {encoding:'utf8'}).trim();
  assert.match(current, /^[0-9a-f]{40}$/);
  const baseCommit = execFileSync('git',['cat-file','-t',BASE],{encoding:'utf8'}).trim();
  assert.equal(baseCommit,'commit');
  const modified = execFileSync('git',['diff','--name-only',BASE,'HEAD','--','src','worker','public','android','index.html','wrangler.jsonc','vite.config.ts'],{encoding:'utf8'}).trim();
  assert.equal(modified, '', 'Phase 01 MUST NOT change runtime, native, Worker or app files');
  for(const sha of [BASE,BACKUP2,BACKUP3]){
    assert(docsSource.includes(sha),'baseline or backup SHA missing from safety document');
  }
  for(const p of ['hn-cloud-private-offline-v1','hn-cloud-private-photos-v1']){
    assert(offlineSource.includes(p),'existing offline storage identity must remain stable');
  }
  assert(offlineSource.includes('MAX_RESPONSE = 15 * 1024 * 1024'));
  assert(offlineSource.includes('const DEFAULT_BYTES = 2 * 1024 * 1024 * 1024'));
  assert(offlineSource.includes('if (!(await offlineSettings()).enabled) return'));
  assert(mainSource.includes('loadOfflineCatalogVersion<'));
  assert(mainSource.includes('await loadPrivateData()'));
  assert(mainSource.includes('function queueMediaTrash('));
  assert(mainSource.includes('async function permanentlyDeleteTrashItems('));
  assert(viewerSource.includes('function ViewerPhotoSurface('));
  assert(workerSource.includes("url.pathname === '/api/media/delete'"));
  assert(workerSource.includes("url.pathname === '/api/trash/delete'"));
  assert(workerSource.includes("method: 'DELETE'"));
  assert(workerSource.includes("url.pathname === '/api/bootstrap'"));
  assert(videoSource.includes('LeastRecentlyUsedCacheEvictor(512L * 1024L * 1024L)'));
}

function makeSW(networkFn, photoEntries = {}) {
  const handlers = {};
  const calls = [];
  const photoMap = new Map(Object.entries(photoEntries));
  const shellMap = new Map();
  const assetMap = new Map();
  const cacheFrom = map => ({
    async match(req) {
      const key = typeof req === 'string' ? req : req.url;
      return map.get(key)?.clone();
    },
    async put(req, res) {
      const key = typeof req === 'string' ? req : req.url;
      map.set(key, res.clone());
    },
    async delete(req) {
      const key = typeof req === 'string' ? req : req.url;
      return map.delete(key);
    },
    async keys() { return [...map.keys()].map(u => new Request(u)); },
  });
  const caches = {
    async open(name) {
      if (name === 'hn-cloud-private-photos-v1') return cacheFrom(photoMap);
      if (name === 'hn-cloud-shell-v1') return cacheFrom(shellMap);
      return cacheFrom(assetMap);
    },
    async keys() { return ['hn-cloud-private-photos-v1','hn-cloud-shell-v1']; },
    async delete() { throw new Error('tests never run real cache deletion'); },
  };
  const context = {
    URL, Request, Response,
    fetch: async req => {
      calls.push(req);
      return networkFn(req);
    },
    caches,
    self: {
      location: {origin: ORIGIN},
      addEventListener(type, cb) { handlers[type]=cb; },
      skipWaiting() {},
      clients: {claim: async()=>{}},
    },
  };
  vm.runInNewContext(swSource, context, {filename: 'public/sw.js', timeout: 2000});
  assert.equal(typeof handlers.fetch, 'function');
  function dispatch(url, {method='GET',headers={}}={}) {
    let reply;
    const request = new Request(ORIGIN+url,{method,headers});
    handlers.fetch({
      request,
      respondWith(res) { reply=Promise.resolve(res); },
    });
    return reply;
  }
  return { dispatch, calls, photoMap, shellMap };
}

const imageURL = ORIGIN+'/api/media/synthetic-image/thumbnail';
const previewNew = ORIGIN+'/api/media/synthetic-image/preview?v=new-version';
const previewOld = ORIGIN+'/api/media/synthetic-image/preview?v=old-version';
const local = () => new Response('LOCAL-SYNTHETIC',{status:200,headers:{'content-type':'image/jpeg'}});

// Baseline MUST be network-first while connected. No phase-02 behavior yet.
{
  const sw = makeSW(async()=>new Response('REMOTE-SYNTHETIC',{status:200}),{[imageURL]:local()});
  assert.equal(await (await sw.dispatch('/api/media/synthetic-image/thumbnail')).text(),'REMOTE-SYNTHETIC');
  assert.equal(sw.calls.length,1,'baseline fetches network even for cached images');
  assert.equal(await sw.photoMap.get(imageURL).text(),'LOCAL-SYNTHETIC','fixture was never deleted');
}
// After a synthetic network failure, the same exact, already stored private
// thumbnail can render offline, without a second network attempt.
{
  const sw=makeSW(async()=>{throw new TypeError('synthetic offline');},{[imageURL]:local()});
  const result=await sw.dispatch('/api/media/synthetic-image/thumbnail?retry=2');
  assert.equal(await result.text(),'LOCAL-SYNTHETIC');
  assert.equal(sw.calls.length,1);
}
// Preview query version is NOT interchangeable; never resurrect old versions.
{
  const sw=makeSW(async()=>{throw new TypeError('synthetic offline');},{[previewOld]:local()});
  const result=await sw.dispatch('/api/media/synthetic-image/preview?v=new-version');
  assert.equal(result.status,503,'wrong preview version is rejected');
  assert.equal(await result.text(),'');
}
{
  const sw=makeSW(async()=>{throw new TypeError('synthetic offline');},{[previewNew]:local()});
  const result=await sw.dispatch('/api/media/synthetic-image/preview?v=new-version');
  assert.equal(await result.text(),'LOCAL-SYNTHETIC');
}
// Server authentication/permission/not-found errors must not fall back to local.
for(const status of [401,403,404]){
  const sw=makeSW(async()=>new Response('REMOTE-DENIED',{status}),{[imageURL]:local()});
  const response=await sw.dispatch('/api/media/synthetic-image/thumbnail');
  assert.equal(response.status,status);
  assert.equal(await response.text(),'REMOTE-DENIED');
}
// Smart Offline Sync explicitly bypasses fallback on network failures;
// a cached image is NOT proof of a fresh download.
{
  const sw=makeSW(async()=>{throw new TypeError('synthetic network offline');},{[imageURL]:local()});
  await assert.rejects(sw.dispatch('/api/media/synthetic-image/thumbnail',{
    headers:{'x-hn-offline-sync':'1'}
  }),/synthetic network offline/);
  assert.equal(sw.calls.length,1);
}
// Originals, native video streams, auth/catalog and POST mutations are excluded.
{
  const sw=makeSW(async()=>{throw Error('must not be called');},{[imageURL]:local()});
  assert.equal(sw.dispatch('/api/media/synthetic-image/content'),undefined);
  assert.equal(sw.dispatch('/api/bootstrap'),undefined);
  assert.equal(sw.dispatch('/api/auth/status'),undefined);
  assert.equal(sw.dispatch('/api/media/delete',{method:'POST'}),undefined);
  assert.equal(sw.dispatch('/api/trash/delete',{method:'POST'}),undefined);
  assert.equal(sw.calls.length,0);
}
assertBaselineCodeUnchanged();
console.log('PASS: production code unchanged, backup SHA pins, local offline fallback, version distinction, auth guard, sync bypass, original/video isolation.');
