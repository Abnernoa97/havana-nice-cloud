import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// The actual classic service worker runs in a fake isolated browser context.
// No user photos, phone storage, remote network, Cloudflare or Google Drive.
const worker = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
// The release changed the public shell from v1 to v2; the test must exercise
// the ACTIVE shell, while legacy fixtures continue validating safe upgrades.
const SHELL = worker.match(/const SHELL = '([^']+)'/)?.[1];
const LEGACY_SHELL = 'hn-cloud-shell-v1';
assert.ok(SHELL?.startsWith('hn-cloud-shell-'));
const origin = 'https://havana.test';
const image = () => new Response('PHOTO', {headers:{'content-type':'image/jpeg'}});
const offlineNetwork = async () => { throw new TypeError('synthetic airplane mode'); };

function harness({network=offlineNetwork, photoCopies={}, initialCaches={}}={}) {
  const handlers = {};
  let skipWaitingCalls = 0;
  const messages = [];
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
    skipWaiting(){ skipWaitingCalls++; },
    clients:{claim:async()=>{},get:async id=>({postMessage:message=>messages.push({id,message})})},
  };
  vm.runInNewContext(worker,{self,caches,fetch:async request=>{
    calls.push(request);
    return network(request);
  },URL,Response,Request,Blob,Uint8Array,encodeURIComponent}, {filename:'public/sw.js',timeout:2000});
  async function request(path,{method='GET',headers={},mode,destination,clientId}={}) {
    let result;
    // Node's Request constructor does not permit mode=navigate; emulate
    // that browser-only input while still executing the actual SW handler.
    const incoming = mode === 'navigate'
      ? {url:origin+path, method, mode, headers:new Headers(headers)}
      : new Request(origin+path,{method,headers});
    if(destination)Object.defineProperty(incoming,'destination',{value:destination});
    const background=[];
    handlers.fetch({
      clientId,
      request:incoming,
      respondWith(answer){result=Promise.resolve(answer);},
      waitUntil(promise){background.push(Promise.resolve(promise));},
    });
    const response=await result;
    await Promise.all(background);
    return response;
  }
  async function lifecycle(name) {
    let work;
    assert.equal(typeof handlers[name],'function');
    handlers[name]({waitUntil(value){work=Promise.resolve(value);}});
    await work;
  }
  return {request,lifecycle,calls,touches,messages,cacheEntries,get skipWaitingCalls(){return skipWaitingCalls;}};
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
    initialCaches:{[SHELL]:{'/':new Response('SAVED-APP')}},
  });
  const result=await state.request('/',{mode:'navigate'});
  assert.equal(result.status,200);
  assert.equal(await result.text(),'SAVED-APP');
  assert.equal(await (await state.cacheEntries.get('hn-cloud-private-photos-v1').get(origin+preview)).text(),'PHOTO');
  assert.deepEqual(state.touches,[]);
});
test('hashed shell assets already saved open offline without fetching again',async()=>{
  const asset='/assets/app-abc123.js';
  const state=harness({initialCaches:{[SHELL]:{[origin+asset]:new Response('APP-JS')}}});
  const result=await state.request(asset);
  assert.equal(await result.text(),'APP-JS');
  assert.equal(state.calls.length,0);
  assert.deepEqual(state.touches,[]);
});
test('failed install keeps previous offline HTML and photo bytes unchanged',async()=>{
  const oldRoot=new Response('<html><script src="/assets/old.js"></script></html>');
  const nextRoot='<html><script src="/assets/new.js"></script><link href="/assets/new.css" rel="stylesheet"></html>';
  const state=harness({
    photoCopies:cachePhoto(preview),
    initialCaches:{[LEGACY_SHELL]:{'/':oldRoot,'/assets/old.js':new Response('OLD-JS')}},
    network:async request=>{
      if(request==='/') return new Response(nextRoot);
      if(request==='/assets/new.js') return new Response('NEW-JS');
      if(request==='/assets/new.css') return new Response(null,{status:503});
      return new Response(null,{status:404});
    },
  });
  await assert.rejects(state.lifecycle('install'),/offline_shell_install_incomplete/);
  assert.equal(state.skipWaitingCalls,0,'failed install cannot replace working SW');
  const shell=state.cacheEntries.get(LEGACY_SHELL);
  assert.equal(await (await shell.get('/')).text(),'<html><script src="/assets/old.js"></script></html>');
  assert.equal(await (await shell.get('/assets/old.js')).text(),'OLD-JS');
  assert.equal(await (await state.cacheEntries.get('hn-cloud-private-photos-v1').get(origin+preview)).text(),'PHOTO');
  assert.ok(!state.touches.some(x=>x.action==='put'&&x.key==='/'));
  assert.ok(!state.touches.some(x=>x.name==='hn-cloud-private-photos-v1'));
});
test('failed upgrade never activates over a different, still usable shell version',async()=>{
  const state=harness({
    photoCopies:cachePhoto(thumb),
    initialCaches:{'hn-cloud-shell-v0':{
      '/':new Response('<script src="/assets/old.js"></script>'),
      '/assets/old.js':new Response('OLD-ASSET'),
    }},
    network:async request=>{
      if(request==='/')return new Response('<script src="/assets/new.js"></script>');
      if(request==='/assets/new.js')return new Response(null,{status:503});
      return new Response(null,{status:404});
    },
  });
  await assert.rejects(state.lifecycle('install'),/offline_shell_install_incomplete/);
  assert.equal(state.skipWaitingCalls,0);
  assert.equal(state.cacheEntries.has('hn-cloud-shell-v0'),true);
  assert.equal(await (await state.cacheEntries.get('hn-cloud-shell-v0').get('/')).text(),
    '<script src="/assets/old.js"></script>');
  assert.equal(await (await state.cacheEntries.get('hn-cloud-private-photos-v1').get(origin+thumb)).text(),'PHOTO');
  assert.ok(!state.touches.some(x=>x.action==='delete-cache'));
});

test('successful install commits HTML only after every new JS/CSS entrypoint',async()=>{
  const latest='<html><script src="/assets/new.js"></script><link href="/assets/new.css" rel="stylesheet"></html>';
  const state=harness({
    photoCopies:cachePhoto(preview),
    initialCaches:{[LEGACY_SHELL]:{'/':new Response('OLD-ROOT')}},
    network:async request=>{
      if(request==='/')return new Response(latest);
      if(request==='/assets/new.js')return new Response('JS');
      if(request==='/assets/new.css')return new Response('CSS');
      return new Response(null,{status:404});
    },
  });
  await state.lifecycle('install');
  const writes=state.touches.filter(x=>x.action==='put'&&x.name===SHELL);
  const rootIndex=writes.findIndex(x=>x.key==='/');
  assert.ok(rootIndex>=0 && writes.findIndex(x=>x.key==='/assets/new.js')<rootIndex);
  assert.ok(writes.findIndex(x=>x.key==='/assets/new.css')<rootIndex);
  assert.equal(await (await state.cacheEntries.get(SHELL).get('/')).text(),latest);
  assert.ok(!state.touches.some(x=>x.name==='hn-cloud-private-photos-v1'));
});
test('online navigation returns immediately and preserves old offline page if entrypoint fails',async()=>{
  const state=harness({
    initialCaches:{[SHELL]:{'/':new Response('OLD-ROOT')}},
    network:async request=>{
      if(request.url===origin+'/')return new Response('<script src="/assets/missing.js"></script>');
      if(request==='/assets/missing.js')return new Response(null,{status:404});
      return new Response(null,{status:404});
    },
  });
  const online=await state.request('/',{mode:'navigate'});
  assert.equal(await online.text(),'<script src="/assets/missing.js"></script>');
  assert.equal(await (await state.cacheEntries.get(SHELL).get('/')).text(),'OLD-ROOT');
});
test('online navigation with complete entrypoint updates offline page safely',async()=>{
  const state=harness({
    initialCaches:{[SHELL]:{'/':new Response('OLD-ROOT')}},
    network:async request=>{
      if(request.url===origin+'/')return new Response('<script src="/assets/new.js"></script>');
      if(request==='/assets/new.js')return new Response('NEW-JS');
      return new Response(null,{status:404});
    },
  });
  assert.equal((await state.request('/',{mode:'navigate'})).status,200);
  assert.equal(await (await state.cacheEntries.get(SHELL).get('/')).text(),
    '<script src="/assets/new.js"></script>');
  assert.equal(await (await state.cacheEntries.get(SHELL).get('/assets/new.js')).text(),'NEW-JS');
});
test('phase E shell updates never delete cached old scripts needed by open tabs',async()=>{
  const state=harness({
    initialCaches:{[SHELL]:{'/':new Response('OLD-ROOT'),
      '/assets/old.js':new Response('OLD-JS')}},
    network:async request=>{
      if(request==='/')return new Response('<script src="/assets/new.js"></script>');
      if(request==='/assets/new.js')return new Response('NEW-JS');
      return new Response(null,{status:404});
    },
  });
  await state.lifecycle('install');
  assert.equal(await (await state.cacheEntries.get(SHELL).get('/assets/old.js')).text(),'OLD-JS');
  assert.ok(!state.touches.some(x=>x.action==='delete-entry'));
});
test('service worker remains independent of photo cache receipts and does not delete private cache',()=>{
  assert.match(worker,/const PHOTOS = 'hn-cloud-private-photos-v1'/);
  assert.match(worker,/if \(req\.headers\.get\('x-hn-offline-sync'\) === '1'\)/);
  assert.match(worker,/if \(fresh\.ok \|\| fresh\.status === 401 \|\| fresh\.status === 403 \|\| fresh\.status === 404\)/);
  assert.doesNotMatch(worker,/caches\.delete\(PHOTOS\)/);
  assert.doesNotMatch(worker,/cache\.put\(.*PHOTOS/);
});

test('direct Drime descriptor does not substitute a canonical stale offline photo',async()=>{
 const path='/api/media/drime%3Afixture/thumbnail',url=path+'?drimeId=123&drimeImage=hint';
 const state=harness({photoCopies:cachePhoto(path),network:async()=>new Response('unavailable',{status:503})});
 assert.equal((await state.request(url)).status,503);
 assert.equal(await (await state.request(path)).text(),'PHOTO');
 assert.deepEqual(state.touches,[]);
});
test('native image handoff reuses the one private response only for its requesting client',async()=>{
 const bytes=new Uint8Array([255,216,1,2,255,217]);
 const path='/api/media/drime%3Afixture/thumbnail?drimeId=123&drimeImage=hint&hnRetain=1';
 const state=harness({network:async()=>new Response(bytes,{headers:{'content-type':'image/jpeg','content-length':String(bytes.length),'x-hn-drime-edge':'MISS'}})});
 const result=await state.request(path,{clientId:'page-one',destination:'image'});
 assert.deepEqual(new Uint8Array(await result.arrayBuffer()),bytes);
 assert.equal(state.calls.length,1);assert.equal(state.messages.length,1);
 assert.equal(state.messages[0].id,'page-one');assert.equal(state.messages[0].message.url,origin+path);
 assert.deepEqual(new Uint8Array(await state.messages[0].message.blob.arrayBuffer()),bytes);
 assert.deepEqual(state.touches,[]);
 await state.request(path.replace('&hnRetain=1',''),{clientId:'page-two',destination:'image'});
 assert.equal(state.messages.length,1);
});


test('Google retention offers only a provider-versioned normal JPEG to the requesting page, without extra fetch or writes',async()=>{
 const bytes=new Uint8Array([255,216,1,2,255,217]);
 const path=thumb+'?v=2026-11-03T10%3A00%3A00Z&hnRetain=1',proof='exact-provider-proof';
 const headers={'content-type':'image/jpeg','content-length':String(bytes.length),'x-hn-google-thumb':proof,'x-hn-thumbnail-cache':'HIT'};
 const state=harness({network:async()=>new Response(bytes,{headers})});
 const result=await state.request(path,{clientId:'page-one',destination:'image'});
 assert.deepEqual(new Uint8Array(await result.arrayBuffer()),bytes);assert.equal(state.calls.length,1);assert.equal(state.messages.length,1);
 assert.equal(state.messages[0].id,'page-one');assert.equal(state.messages[0].message.type,'hn-google-thumbnail');assert.equal(state.messages[0].message.proof,proof);assert.equal(state.messages[0].message.url,origin+path);assert.deepEqual(state.touches,[]);
 for(const changes of [{'x-hn-google-thumb':''},{'x-hn-thumbnail-cache':'LEGACY-ORIGINAL'},{'content-length':'131073'},{'content-type':'text/html'}]){
  const s=harness({network:async()=>new Response(bytes,{headers:{...headers,...changes}})});await s.request(path,{clientId:'page',destination:'image'});assert.equal(s.messages.length,0);
 }
 await state.request(path.replace('&hnRetain=1',''),{clientId:'page-two',destination:'image'});assert.equal(state.messages.length,1);
 await state.request(path,{clientId:'page-two',destination:'image',headers:{'x-hn-offline-sync':'1'}});assert.equal(state.messages.length,1);
});
