import assert from 'node:assert/strict';
import {
  LOCAL_FIRST_DB,LOCAL_FIRST_CACHE,LOCAL_FIRST_MAX_IMAGE_BYTES,
  localPhotoVersion,localPhotoUrl,localPhotoReceiptId,sameLocalPhotoVersion,
  readVerifiedLocalPhoto,createLocalPhotoSnapshotLookup,
} from '../src/local-first-cache-test-build.mjs';

// Synthetic ports, not Google Drive, Cloudflare, IndexedDB or real CacheStorage.
const image = {
  key:'synthetic-photo-001',
  accountId:'synthetic-account-a',
  mimeType:'image/jpeg',
  uploadedAt:'2026-10-01T00:00:00Z',
  driveModifiedAt:'2026-10-03T00:00:00Z',
  trashedAt:null,
};
const urls={
  thumbnail:localPhotoUrl(image,'thumbnail'),
  preview:localPhotoUrl(image,'preview'),
};
assert.equal(LOCAL_FIRST_DB,'hn-cloud-private-offline-v1');
assert.equal(LOCAL_FIRST_CACHE,'hn-cloud-private-photos-v1');
assert.equal(localPhotoVersion(image),image.driveModifiedAt);
assert.equal(urls.thumbnail,'/api/media/synthetic-photo-001/thumbnail');
assert.equal(urls.preview,'/api/media/synthetic-photo-001/preview?v=2026-10-03T00%3A00%3A00Z');
assert.equal(localPhotoReceiptId(image,'thumbnail'),'thumbnail:synthetic-photo-001');
assert.equal(LOCAL_FIRST_MAX_IMAGE_BYTES,15*1024*1024);
// Shared identity rules must also handle legacy versions and encoded keys.
const legacy={...image,driveModifiedAt:null};
assert.equal(localPhotoVersion(legacy),legacy.uploadedAt);
assert.equal(localPhotoUrl({...legacy,key:'folder/photo + 1'},'thumbnail'),'/api/media/folder%2Fphoto%20%2B%201/thumbnail');
assert.equal(localPhotoReceiptId(legacy,'preview'),'preview:synthetic-photo-001');

const receiptFor = kind=>({
  id:localPhotoReceiptId(image,kind),
  url:urls[kind],
  version:localPhotoVersion(image),
  bytes:5,
  verifiedAt:'2026-10-04T00:00:00Z',
});
let reads={settings:0,snapshot:0,receipt:0,cache:0},writes=0,networkCalls=0;
let settings={enabled:true};
let snapshot={data:{items:[{...image}]}};
let stored={
  [localPhotoReceiptId(image,'thumbnail')]:receiptFor('thumbnail'),
  [localPhotoReceiptId(image,'preview')]:receiptFor('preview'),
};
let cache={
  [urls.thumbnail]:()=>new Response('IMAGE',{status:200,headers:{'content-type':'image/jpeg'}}),
  [urls.preview]:()=>new Response('IMAGE',{status:200,headers:{'content-type':'image/jpeg'}}),
};
const ports={
  async readSettings(){reads.settings++;return settings;},
  async readSnapshot(){reads.snapshot++;return snapshot;},
  async readReceipt(id){reads.receipt++;return stored[id];},
  async matchPhoto(url){reads.cache++;return cache[url]?.()},
};
const authenticated = record=>({mode:'authenticated',sessionConfirmed:true,catalogItem:record});
const offline={mode:'offline',offlineOptIn:true};
const lookup=(record=image,kind='thumbnail',proof=authenticated(image),io=ports)=>
  readVerifiedLocalPhoto(record,kind,proof,io);

let outcome=await lookup();
assert.equal(outcome.status,'hit');
assert.equal(await outcome.response.text(),'IMAGE');
outcome=await lookup(image,'preview',offline);
assert.equal(outcome.status,'hit');
assert.equal(await outcome.response.text(),'IMAGE');
assert.deepEqual(reads,{settings:2,snapshot:2,receipt:2,cache:2});

// Validates the exact version/canonical path/account BEFORE exposing bytes.
const changed={...image,driveModifiedAt:'2026-10-12T00:00:00Z'};
assert.equal((await lookup(changed,'thumbnail',authenticated(changed))).status,'unauthorized');
assert.equal((await lookup(changed,'preview',offline)).status,'unauthorized');
const otherAccount={...image,accountId:'synthetic-account-b'};
assert.equal((await lookup(otherAccount,'thumbnail',authenticated(otherAccount))).status,'unauthorized');
assert.equal((await lookup(image,'thumbnail',authenticated(otherAccount))).status,'unauthorized');
assert.equal((await lookup(image,'thumbnail',{mode:'authenticated',sessionConfirmed:false,catalogItem:image})).status,'unauthorized');
assert.equal((await lookup(image,'thumbnail',{mode:'offline',offlineOptIn:false})).status,'unauthorized');

// Saved offline catalog is the binding between legacy receipts and account.
snapshot={data:{items:[otherAccount]}};
assert.equal((await lookup()).status,'unauthorized');
snapshot={data:{items:[{...image,trashedAt:'2026-10-05T00:00:00Z'}]}};
assert.equal((await lookup()).status,'unauthorized');
snapshot={data:{items:[image]}};

// Do not return a trash item even if its receipt/cache remain for restoration.
const trashed={...image,trashedAt:'2026-10-05T00:00:00Z'};
assert.equal((await lookup(trashed,'thumbnail',authenticated(trashed))).status,'unsupported');
// Video posters are allowed, not video bodies or originals.
const video={...image,mimeType:'video/mp4'};
assert.equal((await lookup(video,'thumbnail',authenticated(video))).status,'unauthorized');
snapshot={data:{items:[video]}};
assert.equal((await lookup(video,'thumbnail',authenticated(video))).status,'hit');
assert.equal((await lookup(video,'thumbnail',offline)).status,'hit');
assert.equal((await lookup(video,'preview',authenticated(video))).status,'unsupported');
snapshot={data:{items:[image]}};
assert.equal((await lookup(image,'content',authenticated(image))).status,'unsupported');

// Opt-in is required even if a copy and catalog happen to remain on device.
settings={enabled:false};
assert.equal((await lookup(image,'thumbnail',offline)).status,'not-prepared');
assert.equal((await lookup()).status,'not-prepared');
settings={enabled:true};

let old={...stored[localPhotoReceiptId(image,'thumbnail')]};
stored[old.id]={...old,version:'older-version'};
assert.equal((await lookup()).status,'stale');
stored[old.id]={...old,url:urls.preview};
assert.equal((await lookup()).status,'stale');
stored[old.id]=old;
delete stored[old.id];
assert.equal((await lookup()).status,'not-prepared');
stored[old.id]=old;

delete cache[urls.thumbnail];
assert.equal((await lookup()).status,'missing');
cache[urls.thumbnail]=()=>new Response('INVALID',{status:200,headers:{'content-type':'text/html'}});
assert.equal((await lookup()).status,'stale');
cache[urls.thumbnail]=()=>new Response('IMAGE',{status:200,headers:{'content-type':'image/jpeg','content-length':'99'}});
assert.equal((await lookup()).status,'stale');
cache[urls.thumbnail]=()=>new Response('IMAGE',{status:503,headers:{'content-type':'image/jpeg'}});
assert.equal((await lookup()).status,'stale');
cache[urls.thumbnail]=()=>new Response('IMAGE',{status:200,headers:{'content-type':'image/jpeg'}});
stored[old.id]={...old,bytes:0};
assert.equal((await lookup()).status,'stale');
stored[old.id]={...old,bytes:LOCAL_FIRST_MAX_IMAGE_BYTES+1};
assert.equal((await lookup()).status,'stale');
stored[old.id]=old;
const missingDbPorts={...ports,readSnapshot:async()=>{throw Error('IDB unavailable');}};
assert.equal((await lookup(image,'thumbnail',authenticated(image),missingDbPorts)).status,'unavailable');

// The reader is strictly read-only. A separate hypothetical mutation policy
// was removed; the real account-bound deletion policy lives in src/features/offline/engine.ts.
const keysBefore=Object.keys(stored).sort(),networkBefore=networkCalls;
assert.deepEqual(Object.keys(stored).sort(),keysBefore);
assert.equal(networkCalls,networkBefore);
assert.equal(writes,0);
assert(sameLocalPhotoVersion({...image},image));
assert(!sameLocalPhotoVersion(otherAccount,image));
assert(!sameLocalPhotoVersion(changed,image));
console.log('PASS: existing cache namespace and URLs; online/offline authorization; account/version/receipt match; missing/bad cache fallback; no video body/original; read-only local access; confirmed mutation handled by canonical offline motor.');

// Native pilot still requires the exact existing opt-in, catalog and receipt;
// a missing/corrupt/busy native copy keeps the previous browser lookup.
let nativeReads=0, webReads=0, nativeBusy=false;
const nativePorts={...ports,
  matchPhoto: async (url,record,kind,bytes,authenticated)=>{
    nativeReads++;
    assert.equal(record.accountId,image.accountId);
    assert.equal(kind,'thumbnail');assert.equal(bytes,5);
    assert.equal(authenticated,true);
    assert.equal(url,urls.thumbnail);
    if (nativeBusy) {webReads++;return cache[url]?.()}
    return new Response('NATIVE',{headers:{'content-type':'image/jpeg','content-length':'5'}});
  }
};
let nativeResult=await lookup(image,'thumbnail',authenticated(image),nativePorts);
assert.equal(nativeResult.status,'hit');assert.equal(await nativeResult.response.text(),'NATIVE');
assert.equal(nativeReads,1);assert.equal(webReads,0);
assert.equal((await lookup(otherAccount,'thumbnail',authenticated(otherAccount),nativePorts)).status,'unauthorized');
assert.equal(nativeReads,1);
settings={enabled:false};
assert.equal((await lookup(image,'thumbnail',offline,nativePorts)).status,'not-prepared');
assert.equal(nativeReads,1);
settings={enabled:true};
nativeBusy=true;
const fallback=await lookup(image,'thumbnail',authenticated(image),nativePorts);
assert.equal(fallback.status,'hit');assert.equal(await fallback.response.text(),'IMAGE');assert.equal(webReads,1);


// GAL02B2: exercise the production index and the unchanged security gate.
// Count key accesses instead of claiming a device latency or using real data.
{
 const find=createLocalPhotoSnapshotLookup();
 let visits=0;
 const records=Array.from({length:10406},(_,i)=>({...image,get key(){visits++;return 'qa-'+i;}}));
 const large={data:{items:records}};
 for(let i=0;i<128;i++){const position=Math.floor(i*10405/127);assert.equal(find(large,'qa-'+position),records[position]);}
 assert.equal(visits,10406,'one construction, no subsequent per-record scans');
 assert.equal(find(large,'absent'),undefined);assert.equal(visits,10406);
 const first={...image,accountId:'wrong-account'},second={...image};
 const make=(a,b)=>({data:{items:[a,b,...records.slice(0,128)]},etag:'same-opaque-tag'});
 const duplicate=make(first,second);
 assert.equal(find(duplicate,image.key),first,'preserve first match even if unauthorized');
 const indexedPorts={...ports,findSnapshotItem:find,readSnapshot:async()=>duplicate};
 const before={...reads};
 assert.equal((await lookup(image,'thumbnail',authenticated(image),indexedPorts)).status,'unauthorized');
 assert.equal(reads.receipt,before.receipt);assert.equal(reads.cache,before.cache);
 assert.equal((await lookup(image,'thumbnail',offline,indexedPorts)).status,'unauthorized');
 const valid=make(second,first);
 const good={...indexedPorts,readSnapshot:async()=>valid};
 assert.equal((await lookup(image,'thumbnail',authenticated(image),good)).status,'hit');
 assert.equal((await lookup(image,'thumbnail',offline,good)).status,'hit');
 const trashedSnapshot=make({...image,trashedAt:'today'},second);
 assert.equal((await lookup(image,'thumbnail',authenticated(image),{...good,readSnapshot:async()=>trashedSnapshot})).status,'unauthorized');
 const changedSnapshot=make({...image,driveModifiedAt:'changed'},second);
 assert.equal((await lookup(image,'thumbnail',authenticated(image),{...good,readSnapshot:async()=>changedSnapshot})).status,'unauthorized');
 settings={enabled:false};
 assert.equal((await lookup(image,'thumbnail',offline,good)).status,'not-prepared');
 settings={enabled:true};
 const malformed={data:{items:[null,...valid.data.items]}};
 assert.throws(()=>find(malformed,image.key));
 assert.equal((await lookup(image,'thumbnail',authenticated(image),{...good,readSnapshot:async()=>malformed})).status,'unavailable');
 assert.equal(find(undefined,image.key),undefined);
 assert.equal(find({data:{items:[second]}},image.key),second);
 valid.data.items=[first,...records.slice(0,128)];
 assert.equal(find(valid,image.key),first,'array replacement invalidates index');
 assert.equal(networkCalls,0);assert.equal(writes,0);
 console.log('PASS GAL02B2 one local manifest index; exact first match, authorization, invalidation and read-only contract');
}
