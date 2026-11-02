// HAVANA CLOUD: real Service Worker code, synthetic cache / network only.
// Never invoke a real network, upload, media delete, Cloudflare, or production URL.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const origin = 'https://havana-cloud.qa.invalid';
const source = readFileSync('public/sw.js', 'utf8');
const cachesData = new Map();
const hit = [];
const keyOf = value => new URL(typeof value === 'string' ? value : value.url, origin).href;
const photosName = 'hn-cloud-private-photos-v1';
const shellName = 'hn-cloud-shell-v1';
const originalPhotoKey = origin + '/api/media/qa-photo-1/thumbnail';
const photoBytes = 'PRIVATE_QA_THUMBNAIL_NOT_A_REAL_PHOTO';
const photoCache = new Map([[originalPhotoKey, new Response(photoBytes,{status:200})]]);
cachesData.set(photosName,photoCache);
cachesData.set('hn-cloud-shell-old-qa',new Map([['/',new Response('old')]]));
cachesData.set('unrelated-other-app',new Map([['x',new Response('untouched')]]));

const mockCaches={
  async keys(){return [...cachesData.keys()];},
  async delete(name){return cachesData.delete(name);},
  async open(name){
    if(!cachesData.has(name))cachesData.set(name,new Map());
    const data=cachesData.get(name);
    return {
      async put(key,response){data.set(keyOf(key),response.clone());},
      async match(key){return data.get(keyOf(key))?.clone();},
    };
  }
};
const response=(body,status=200,headers={})=>new Response(body,{status,headers});
let apiCalls=0;
const mockFetch=async req=>{
  const url = new URL(keyOf(req),origin);
  hit.push(url.pathname);
  if(url.pathname.startsWith('/api/')){
    apiCalls += 1;
    if(url.pathname.endsWith('/thumbnail')){
      if(url.searchParams.has('auth-denied'))return response('AUTH_FAILURE',401);
      throw Error('Synthetic network is offline');
    }
    throw Error('Forbidden real API call in QA');
  }
  if(url.pathname==='/'){
    return response('<!doctype html><html><script type="module" src="/assets/qa-hash-1.js"></script><link rel="stylesheet" href="/assets/qa-hash-2.css"/></html>',200,{'content-type':'text/html'});
  }
  if(url.pathname.startsWith('/assets/'))return response('synthetic asset '+url.pathname,200);
  if(url.pathname==='/manifest.webmanifest')return response('{"name":"QA"}',200);
  if(url.pathname==='/icon.svg')return response('<svg/>',200);
  throw Error('Unknown synthetic request '+url.pathname);
};
const listeners=new Map();
const serviceWorker={
  location:{origin},
  addEventListener(event,fn){listeners.set(event,fn);},
  skipWaiting(){return Promise.resolve();},
  clients:{claim(){return Promise.resolve();}},
};
runInNewContext(source,{
  self:serviceWorker,caches:mockCaches,fetch:mockFetch,
  URL,Headers,Response,Request,console,
},{filename:'public/sw.js',timeout:1000});
const findings=[];
async function check(name,fn){
  try{await fn();findings.push({name,result:'PASS'});}
  catch(e){findings.push({name,result:'FAIL',error:String(e)});}
}
async function lifecycle(type){
  let waiting;
  listeners.get(type)({waitUntil(promise){waiting=promise;}});
  assert.ok(waiting, 'service worker must use waitUntil');
  await waiting;
}
async function intercepted({pathname,method='GET',mode='cors',headers={}}){
  let waiting;
  listeners.get('fetch')({
    request:{url:origin+pathname,method,mode,headers:new Headers(headers)},
    respondWith(promise){waiting=Promise.resolve(promise);},
  });
  return waiting;
}
await check('SW lifecycle: install caches synthetic shell and hashed assets',async()=>{
  await lifecycle('install');
  const shell=cachesData.get(shellName);
  assert.ok(shell?.has(origin+'/'));
  assert.ok(shell.has(origin+'/assets/qa-hash-1.js'));
  assert.ok(shell.has(origin+'/assets/qa-hash-2.css'));
});
await check('SW activation: clean only obsolete shell; keep private photos',async()=>{
  await lifecycle('activate');
  assert.equal(cachesData.has('hn-cloud-shell-old-qa'),false);
  assert.equal(cachesData.has(photosName),true);
  assert.equal(cachesData.has('unrelated-other-app'),true);
  assert.equal(await cachesData.get(photosName).get(originalPhotoKey).clone().text(),photoBytes);
});
await check('SW: thumbnail offline falls back to previously authorized private cache',async()=>{
  const p=await intercepted({pathname:'/api/media/qa-photo-1/thumbnail?retry=5'});
  assert.ok(p,'thumbnail must be intercepted');
  const r=await p;assert.equal(r.status,200);assert.equal(await r.text(),photoBytes);
});
await check('SW: explicit offline-sync header does not return an old cached photo',async()=>{
  await assert.rejects(
    () => intercepted({pathname:'/api/media/qa-photo-1/thumbnail',headers:{'x-hn-offline-sync':'1'}}),
    /Synthetic network is offline/,
  );
});
await check('SW: authentication 401 must not use private photo fallback',async()=>{
  const p=await intercepted({pathname:'/api/media/qa-photo-1/thumbnail?auth-denied=1'});
  const r=await p;assert.equal(r.status,401);assert.equal(await r.text(),'AUTH_FAILURE');
});
await check('SW: auth, bootstrap, originals, streams and POST pass through uncached',async()=>{
  for(const [pathname,method] of [
    ['/api/auth/status','GET'],['/api/bootstrap','GET'],
    ['/api/media/qa-photo-1/content','GET'],['/api/video/qa-video-1/stream','GET'],
    ['/api/media/qa-photo-1/trash','POST'],
  ]){
    const interceptedRequest=await intercepted({pathname,method});
    assert.equal(interceptedRequest,undefined,pathname+' should be left to native fetch');
  }
});
await check('SW: cache-first static assets do not contact production or APIs',async()=>{
  const before=hit.length;
  const p=await intercepted({pathname:'/assets/qa-hash-1.js'});
  const r=await p;
  assert.equal(r.status,200);
  assert.ok((await r.text()).includes('synthetic asset'));
  assert.equal(hit.length,before);
});
await check('SW: navigation prefers online HTML and updates shell only',async()=>{
  const p=await intercepted({pathname:'/',mode:'navigate'});
  const r=await p;
  assert.equal(r.status,200);
  assert.ok((await r.text()).includes('qa-hash-1'));
  assert.equal(await cachesData.get(photosName).get(originalPhotoKey).clone().text(),photoBytes);
});
await check('SW: private photo bytes preserved through lifecycle and navigation',async()=>{
  assert.equal(await cachesData.get(photosName).get(originalPhotoKey).clone().text(),photoBytes);
  assert.equal(cachesData.has(photosName),true);
  assert.equal(cachesData.get(photosName).size,1);
});
const result={total:findings.length,passed:findings.filter(x=>x.result==='PASS').length,failed:findings.filter(x=>x.result==='FAIL'),networkCalls:hit,apiCalls,results:findings};
console.log(JSON.stringify(result,null,2));
assert.equal(result.failed.length,0,'Service Worker isolation regression');
