import assert from 'node:assert/strict';
import {
  readLocalThumbnailObjectUrl, clearThumbnailManifest, clearPhotoCopiesIncludingNative,
} from '../src/local-first-thumbnails-test-build.mjs';

// Synthetic photo; no network, no Cloudflare, no Android, no real local DB.
const photo={
  key:'synthetic-photo',
  accountId:'account-alpha',
  mimeType:'image/jpeg',
  uploadedAt:'2026-10-05T00:00:00Z',
  driveModifiedAt:'2026-10-10T00:00:00Z',
};
const path='/api/media/synthetic-photo/thumbnail';
const online={mode:'authenticated',sessionConfirmed:true,catalogItem:photo};
const offline={mode:'offline',offlineOptIn:true};
const records={receipt:{
  id:'thumbnail:synthetic-photo',url:path,version:photo.driveModifiedAt,
  bytes:5,verifiedAt:'2026-10-11T00:00:00Z',
}};
const calls={setting:0,snapshot:0,receipt:0,match:0,remote:0,put:0,delete:0,create:0};
const ports={
  readSettings:async()=>{calls.setting++;return{enabled:true};},
  readSnapshot:async()=>{calls.snapshot++;return{data:{items:[photo]}};},
  readReceipt:async()=>{calls.receipt++;return records.receipt;},
  matchPhoto:async()=>{calls.match++;return new Response('IMAGE',{status:200,headers:{'content-type':'image/jpeg'}});},
};
const createObjectUrl=blob=>{
  calls.create++;
  assert.equal(blob.type,'image/jpeg');
  assert.equal(blob.size,5);
  return 'blob:synthetic/'+calls.create;
};
for(const access of [online,offline]){
  const result=await readLocalThumbnailObjectUrl(photo,access,{ports,createObjectUrl});
  assert.deepEqual(result,{status:'hit',url:'blob:synthetic/'+calls.create});
}
assert.equal(calls.remote,0);
assert.equal(calls.put,0);
assert.equal(calls.delete,0);
assert.equal(calls.create,2);

const changed={...photo,driveModifiedAt:'2026-10-12T00:00:00Z'};
let response=await readLocalThumbnailObjectUrl(changed,{mode:'authenticated',sessionConfirmed:true,catalogItem:changed},{ports,createObjectUrl});
assert.equal(response.status,'miss');
assert.equal(response.reason,'unauthorized');

const differentAccount={...photo,accountId:'account-bravo'};
response=await readLocalThumbnailObjectUrl(differentAccount,{mode:'authenticated',sessionConfirmed:true,catalogItem:differentAccount},{ports,createObjectUrl});
assert.equal(response.status,'miss');
assert.equal(response.reason,'unauthorized');

response=await readLocalThumbnailObjectUrl(photo,{mode:'authenticated',sessionConfirmed:false,catalogItem:photo},{ports,createObjectUrl});
assert.equal(response.status,'miss');
assert.equal(response.reason,'unauthorized');

response=await readLocalThumbnailObjectUrl({...photo,mimeType:'video/mp4'},online,{ports,createObjectUrl});
assert.equal(response.status,'miss');
assert.equal(response.reason,'unauthorized');

const damaged={...ports,matchPhoto:async()=>new Response('NOPE',{status:200,headers:{'content-type':'text/html'}})};
response=await readLocalThumbnailObjectUrl(photo,online,{ports:damaged,createObjectUrl});
assert.equal(response.status,'miss');
assert.equal(response.reason,'stale');

const zero={...ports,matchPhoto:async()=>new Response(null,{status:200,headers:{'content-type':'image/jpeg'}})};
response=await readLocalThumbnailObjectUrl(photo,online,{ports:zero,createObjectUrl});
assert.equal(response.status,'miss');
assert.equal(response.reason,'invalid-image-blob');

const badCache={...ports,matchPhoto:async()=>undefined};
response=await readLocalThumbnailObjectUrl(photo,online,{ports:badCache,createObjectUrl});
assert.equal(response.status,'miss');
assert.equal(response.reason,'missing');

const exception={...ports,readReceipt:async()=>{throw Error('IDB failed');}};
response=await readLocalThumbnailObjectUrl(photo,online,{ports:exception,createObjectUrl});
assert.equal(response.status,'miss');
assert.equal(response.reason,'unavailable');

clearThumbnailManifest();
assert.equal(calls.remote,0);
assert.equal(calls.put,0);
assert.equal(calls.delete,0);
console.log('PASS: verified local images use object URL with zero network; wrong account/version/unauthorized, corrupt/absent content use existing remote fallback; no writes.');

// PWA fallback still calls its original cleanup exactly once, including failures.
let cleared=0;
await clearPhotoCopiesIncludingNative(async()=>{cleared++;});
assert.equal(cleared,1);
await assert.rejects(clearPhotoCopiesIncludingNative(async()=>{throw Error('web_clear_failed');}),/web_clear_failed/);

 // Body length is authoritative even when a cache response omits Content-Length.
 for(const body of ['IMAG','IMAGE-EXTRA']){
   const corrupt={...ports,matchPhoto:async()=>new Response(body,{headers:{'content-type':'image/jpeg'}})};
   for(const access of [online,offline]){
     const count=calls.create;
     const result=await readLocalThumbnailObjectUrl(photo,access,{ports:corrupt,createObjectUrl});
     assert.deepEqual(result,{status:'miss',reason:'invalid-image-blob'});
     assert.equal(calls.create,count);
   }
 }
 assert.equal(calls.put,0);assert.equal(calls.delete,0);

 // E6: a corrupted stream without Content-Length is cancelled at the receipt
 // boundary; do not accumulate the rest of an unexpectedly large body.
 let cancelled=false;
 const oversized={...ports,matchPhoto:async()=>new Response(new ReadableStream({
   start(controller){controller.enqueue(new Uint8Array(6));},
   cancel(){cancelled=true;},
 }),{headers:{'content-type':'image/jpeg'}})};
 const before=calls.create;
 const bounded=await readLocalThumbnailObjectUrl(photo,online,{ports:oversized,createObjectUrl});
 assert.deepEqual(bounded,{status:'miss',reason:'invalid-image-blob'});
 assert.equal(cancelled,true);
 assert.equal(calls.create,before);
 assert.equal(calls.put,0);assert.equal(calls.delete,0);
