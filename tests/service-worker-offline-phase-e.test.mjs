import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// The actual classic service worker runs in a fake isolated browser context.
// No user photos, phone storage, remote network, Cloudflare or Google Drive.
const worker = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const origin = 'https://havana.test';
const image = () => new Response('PHOTO', {headers:{'content-type':'image/jpeg'}});
const offlineNetwork = async () => { throw new TypeError('synthetic airplane mode'); };

function harness({network=offlineNetwork, photoCopies={}, initialCaches={}}={}) {
  const handlers = {};
  const touches = [];
  const calls = [];
  const cacheEntries = new Map();
  for (const [name, entries] of Object.entries(initialCaches)) {
    cacheEntries.set(name, new Map(Object.entries(entries).map(([key,value])=>[key,value.clone()])));
  }
  cacheEntries.set('hn-cloud-private-photos-v1',
    new Map(Object.entries(photoCopies).map(([key,value])=>[key,value.clone()])));
  const caches = {
    async open(name) {
      if (!cacheEntries.has(name)) cacheEntries.set(name,new Map());
      const map = cacheEntries.get(name);
      const key = value => typeof value === 'string' ? value : value.url;
      return {
        async match(request) {return map.get(key(request))?.clone();},
        async put(request,response) {
          touches.push({action:'put',name,key:key(request)});
          map.set(key(request),response.clone());
        },
        async delete(request) {
          touches.push({action:'delete-entry',name,key:key(request)});
          return map.delete(key(request));
        },
        async keys() {return [...map.keys()].map(value=>new Request(new URL(value,origin)));},
      };
    },
    async keys() {return [...cacheEntries.keys()];},
    async delete(name) {
      touches.push({action:'delete-cache',name});
      return cacheEntries.delete(name);
    },
  };
  const self = {
    location:{origin},
    addEventListener(name,listener) { handlers[name]=listener; },
    skipWaiting(){},
    clients:{claim:async()=>{}},
  };
  vm.runInNewContext(worker,{self,caches,fetch:async request=>{
    calls.push(request);
    return network(request);
  },URL,Response,Request,encodeURIComponent}, {filename:'public/sw.js',timeout:2000});
  async function request(path,{method='GET',headers={},mode}={}) {
    let result;
    // Node's Request constructor does not permit mode=navigate; emulate
    // that browser-only input while still executing the actual SW handler.
    const incoming = mode === 'navigate'
      ? {url:origin+path, method, mode, headers:new Headers(headers)}
      : new Request(origin+path,{method,headers});
    handlers.fetch({
      request:incoming,
      respondWith(answer){result=Promise.resolve(answer);},
    });
    return result;
  }
  async function lifecycle(name) {
    let work;
    assert.equal(typeof handlers[name],'function');
    handlers[name]({waitUntil(value){work=Promise.resolve(value);}});
    await work;
  }
  return {request,lifecycle,calls,touches,cacheEntries};
}
const thumb = '/api/media/photo-1/thumbnail';
const preview = '/api/media/photo-1/preview?v=2026-11-03T10%3A00%3A00Z';
const cachePhoto = path=>({[origin+path]:image()});

test('airplane mode serves prepared thumbnail immediately without cache changes',async()=>{
  const state=harness({photoCopies:cachePhoto(thumb)});
  const response=await state.request(thumb+'?retry=2');
  assert.equal(response.status,200);
  assert.equal(await response.text(),'PHOTO');
  assert.equal(state.calls.length,1,'a failed network call precedes SW fallback');
  assert.deepEqual(state.touches,[],'fallback cannot modify the saved photo');
});
test('airplane mode serves exact prepared preview and ignores retry/AI diagnostics',async()=>{
  for (const extra of ['','&retry=3','&ai=1','&retry=3&ai=1']) {
    const state=harness({photoCopies:cachePhoto(preview)});
    const response=await state.request(preview+extra);
    assert.equal(response.status,200);
    assert.equal(await response.text(),'PHOTO');
    assert.deepEqual(state.touches,[]);
  }
});
test('preview lookup never substitutes an older version for a newer version',async()=>{
  const old='/api/media/photo-1/preview?v=old';
  const state=harness({photoCopies:cachePhoto(old)});
  const response=await state.request(preview+'&retry=1');
  assert.equal(response.status,503);
  assert.equal(state.calls.length,1);
});
test('preview with encoded spaces matches writer encodeURIComponent form',async()=>{
  const canonical='/api/media/photo-1/preview?v=late%20revision';
  const state=harness({photoCopies:cachePhoto(canonical)});
  const response=await state.request(canonical+'&retry=5');
  assert.equal(await response.text(),'PHOTO');
});
test('successful network image always wins over cached image',async()=>{
  const state=harness({photoCopies:cachePhoto(thumb),network:async()=>new Response('FRESH',{status:200})});
  const response=await state.request(thumb);
  assert.equal(await response.text(),'FRESH');
  assert.deepEqual(state.touches,[]);
});
test('HTTP 401/403/404 are never bypassed by offline photo fallback',async()=>{
  for (const status of [401,403,404]) {
    const state=harness({photoCopies:cachePhoto(thumb),network:async()=>new Response('NO',{status})});
    const response=await state.request(thumb);
    assert.equal(response.status,status);
    assert.equal(await response.text(),'NO');
  }
});
test('server errors may use prepared fallback without writing into photo cache',async()=>{
  const state=harness({photoCopies:cachePhoto(thumb),network:async()=>new Response('ERROR',{status:503})});
  assert.equal(await (await state.request(thumb)).text(),'PHOTO');
  assert.deepEqual(state.touches,[]);
});
test('without a prepared copy airplane mode fails safely, never fabricates an image',async()=>{
  const state=harness();
  const response=await state.request(thumb);
  assert.equal(response.status,503);
});
test('download worker header bypasses cache even in airplane mode',async()=>{
  const state=harness({photoCopies:cachePhoto(thumb)});
  await assert.rejects(state.request(thumb,{headers:{'x-hn-offline-sync':'1'}}),/synthetic airplane mode/);
  assert.deepEqual(state.touches,[]);
});
test('originals, videos, auth/bootstrap and all POST operations remain outside photo fallback',async()=>{
  const state=harness({photoCopies:cachePhoto(thumb)});
  for (const path of ['/api/media/photo-1/content','/api/media/photo-1/video','/api/bootstrap','/api/auth/status']) {
    assert.equal(await state.request(path),undefined,path);
  }
  assert.equal(await state.request(thumb,{method:'POST'}),undefined);
  assert.equal(await state.request('/api/trash/delete',{method:'POST'}),undefined);
  assert.equal(state.calls.length,0);
});
test('SW install/activate never clears private prepared photos even when pruning old app shell',async()=>{
  const oldShell='hn-cloud-shell-v0';
  const state=harness({
    photoCopies:cachePhoto(preview),
    initialCaches:{[oldShell]:{'/assets/outdated.js':new Response('OLD')}},
    network:async req=>{
      const path=typeof req==='string'?req:req.url;
      if(path==='/')return new Response('<html>app</html>',{headers:{'content-type':'text/html'}});
      return new Response(null,{status:404});
    },
  });
  await state.lifecycle('install');
  await state.lifecycle('activate');
  assert.equal(await (await state.cacheEntries.get('hn-cloud-private-photos-v1').get(origin+preview)).text(),'PHOTO');
  assert.equal(state.cacheEntries.has(oldShell),false);
  assert.equal(state.cacheEntries.has('hn-cloud-private-photos-v1'),true);
  assert.ok(state.touches.some(x=>x.action==='delete-cache'&&x.name===oldShell));
  assert.ok(!state.touches.some(x=>x.name==='hn-cloud-private-photos-v1'));
});
test('offline navigation returns the cached app shell and leaves all private photos intact',async()=>{
  const state=harness({
    photoCopies:cachePhoto(preview),
    initialCaches:{'hn-cloud-shell-v1':{'/':new Response('SAVED-APP')}},
  });
  const result=await state.request('/',{mode:'navigate'});
  assert.equal(result.status,200);
  assert.equal(await result.text(),'SAVED-APP');
  assert.equal(await (await state.cacheEntries.get('hn-cloud-private-photos-v1').get(origin+preview)).text(),'PHOTO');
  assert.deepEqual(state.touches,[]);
});
test('hashed shell assets already saved open offline without fetching again',async()=>{
  const asset='/assets/app-abc123.js';
  const state=harness({initialCaches:{'hn-cloud-shell-v1':{[origin+asset]:new Response('APP-JS')}}});
  const result=await state.request(asset);
  assert.equal(await result.text(),'APP-JS');
  assert.equal(state.calls.length,0);
  assert.deepEqual(state.touches,[]);
});
test('service worker remains independent of photo cache receipts and does not delete private cache',()=>{
  assert.match(worker,/const PHOTOS = 'hn-cloud-private-photos-v1'/);
  assert.match(worker,/if \(req\.headers\.get\('x-hn-offline-sync'\) === '1'\)/);
  assert.match(worker,/if \(fresh\.ok \|\| fresh\.status === 401 \|\| fresh\.status === 403 \|\| fresh\.status === 404\)/);
  assert.doesNotMatch(worker,/caches\.delete\(PHOTOS\)/);
  assert.doesNotMatch(worker,/cache\.put\(.*PHOTOS/);
});
