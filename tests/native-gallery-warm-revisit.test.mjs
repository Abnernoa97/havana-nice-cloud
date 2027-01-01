import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const paths=['receipt-policy.ts','native-photo-identity.ts','native-photo-reader-state.ts','native-photo-reader.ts'];
function lab(port){
  const code=stripTypeScriptTypes(paths.map(path=>readFileSync(new URL('../src/features/offline/'+path,import.meta.url),'utf8').replace(/^import .*$/gm,'')).join('\n'),{mode:'strip'}).replace(/\bexport\s+/g,'');
  return new Function('port','window','readBoundedImageBlob',code+';return {read:(item,kind,access,options)=>readNativePhotoBlob(item,kind,access,port,options),resetNativePhotoReader,refreshNativePhotoReader,acquireAuthorizedWarmNativeThumbnail,primeNativePhotoManifest,indexNativePhotoManifest,hasWarmNativeThumbnail,discardWarmNativeThumbnail,nativePhotoReadEpoch,putNativeWarmThumbnail,getNativeWarmThumbnail};')(port,{HavanaNativePhotos:{}},async response=>response.blob());
}
const item={key:'photo',accountId:'account',mimeType:'image/jpeg',uploadedAt:'v1'};
const offline={mode:'offline',offlineOptIn:true};
const photo=(size=1024)=>new Blob([new Uint8Array(size)],{type:'image/jpeg'});
function fixture(records=[item]){
 let reads=0,catalogs=0;
 const a=lab({loadNativePhotoCatalog:async()=>{catalogs++;return {data:{items:records},etag:'"hn-catalog-lab"'}},readConfirmedNativePhoto:async()=>{reads++;return new Response(photo())}});
 return {a,reads:()=>reads,catalogs:()=>catalogs};
}
test('visited native thumbnail is reused after remount without another disk or bridge read',async()=>{
 const {a,reads,catalogs}=fixture();
 const first=await a.read(item,'thumbnail',offline);
 assert.equal(first.status,'hit');assert.equal(a.hasWarmNativeThumbnail(item),true);
 const second=await a.read({...item},'thumbnail',offline);
 assert.equal(second.status,'hit');assert.equal(first.blob,second.blob);
 assert.equal(reads(),1);assert.equal(catalogs(),1);
});
test('actual authorization is evaluated even when memory contains bytes',async()=>{
 const {a,reads}=fixture();
 await a.read(item,'thumbnail',offline);
 for(const [record,access] of [[item,{mode:'offline',offlineOptIn:false}],[item,{mode:'authenticated',sessionConfirmed:false,catalogItem:item}],[item,{mode:'authenticated',sessionConfirmed:true,catalogItem:{...item,accountId:'other'}}],[{...item,uploadedAt:'new'},offline],[{...item,trashedAt:'gone'},offline]])
   assert.equal((await a.read(record,'thumbnail',access)).status,'miss');
 assert.equal(reads(),1);
});
test('reset and decode rejection discard only volatile bytes; previews never enter warm cache',async()=>{
 const {a,reads,catalogs}=fixture();
 await a.read(item,'thumbnail',offline);
 a.discardWarmNativeThumbnail(item);
 assert.equal(a.hasWarmNativeThumbnail(item),false);
 await a.read(item,'thumbnail',offline);
 assert.equal(reads(),2);
 const epoch=a.nativePhotoReadEpoch();
 a.resetNativePhotoReader();
 a.putNativeWarmThumbnail('late',photo(),epoch);
 assert.equal(a.getNativeWarmThumbnail('late',a.nativePhotoReadEpoch()),null);
 assert.equal(a.hasWarmNativeThumbnail(item),false);
 await a.read(item,'preview',offline);
 assert.equal(a.hasWarmNativeThumbnail(item),false);
 assert.equal(catalogs(),2);
 await a.read(item,'thumbnail',offline);
 assert.equal(reads(),4);
});
test('working set enforces byte cap and never retains HD or oversized images',()=>{
 const {a}=fixture();
 const epoch=a.nativePhotoReadEpoch();
 a.putNativeWarmThumbnail('large',photo(128*1024+1),epoch);
 assert.equal(a.getNativeWarmThumbnail('large',epoch),null);
 for(let i=0;i<200;i++)a.putNativeWarmThumbnail('k'+i,photo(128*1024),epoch);
 assert.equal(a.getNativeWarmThumbnail('k0',epoch),null);
 assert.ok(a.getNativeWarmThumbnail('k199',epoch));
 for(let i=0;i<600;i++)a.putNativeWarmThumbnail('tiny'+i,photo(2),epoch);
 assert.equal(a.getNativeWarmThumbnail('tiny0',epoch),null);
 assert.ok(a.getNativeWarmThumbnail('tiny599',epoch));
});

function delayedFixture(records=[item]){
  const requests=[];
  const a=lab({loadNativePhotoCatalog:async()=>({data:{items:records},etag:'"hn-catalog-lab"'}),
    readConfirmedNativePhoto:(record,kind,options)=>new Promise(resolve=>requests.push({record,kind,options,resolve}))});
  return {a,requests};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('two visible surfaces share one verified native thumbnail read, including video covers',async()=>{
  const video={...item,key:'video',mimeType:'video/mp4'};
  const {a,requests}=delayedFixture([item,video]);
  for(const media of [item,video]){
    const first=a.read(media,'thumbnail',offline,{priority:()=>0});
    const second=a.read({...media},'thumbnail',offline,{priority:()=>1});
    await tick();
    const request=requests.at(-1);
    assert.equal(request.record.key,media.key);
    assert.equal(request.options.priority(),1);
    request.resolve(new Response(photo()));
    const [x,y]=await Promise.all([first,second]);
    assert.equal(x.status,'hit');assert.equal(x.blob,y.blob);
  }
  assert.equal(requests.length,2);
});
test('one cancelled tile does not cancel another authorized subscriber',async()=>{
  const {a,requests}=delayedFixture();
  const controller=new AbortController();
  const first=a.read(item,'thumbnail',offline,{signal:controller.signal,priority:()=>2});
  const second=a.read(item,'thumbnail',offline,{priority:()=>1});
  await tick();assert.equal(requests.length,1);
  controller.abort();
  assert.equal((await first).status,'invalidated');
  assert.equal(requests[0].options.signal.aborted,false);
  assert.equal(requests[0].options.priority(),1);
  requests[0].resolve(new Response(photo()));
  assert.equal((await second).status,'hit');
});
test('reset invalidates all waiting surfaces and late bytes cannot repopulate RAM',async()=>{
  const {a,requests}=delayedFixture();
  const first=a.read(item,'thumbnail',offline);
  const second=a.read(item,'thumbnail',offline);
  await tick();assert.equal(requests.length,1);
  a.resetNativePhotoReader();
  assert.equal(requests[0].options.signal.aborted,true);
  assert.deepEqual((await Promise.all([first,second])).map(x=>x.status),['invalidated','invalidated']);
  requests[0].resolve(new Response(photo()));await tick();
  assert.equal(a.hasWarmNativeThumbnail(item),false);
});
test('all cancelled subscribers abort their flight; a fresh tile can retry',async()=>{
  const {a,requests}=delayedFixture();
  const c=new AbortController();
  const pending=a.read(item,'thumbnail',offline,{signal:c.signal});
  await tick();c.abort();assert.equal((await pending).status,'invalidated');
  assert.equal(requests[0].options.signal.aborted,true);
  const next=a.read(item,'thumbnail',offline);
  await tick();assert.equal(requests.length,2);
  requests[0].resolve(new Response(photo()));
  requests[1].resolve(new Response(photo()));assert.equal((await next).status,'hit');
});
test('different revisions and unauthorized records never join a thumbnail flight',async()=>{
  const newer={...item,uploadedAt:'v2'};
  const {a,requests}=delayedFixture([item,newer]);
  const first=a.read(item,'thumbnail',offline);
  const second=a.read(newer,'thumbnail',offline);
  const denied=a.read(item,'thumbnail',{mode:'authenticated',sessionConfirmed:true,catalogItem:{...item,accountId:'other'}});
  await tick();assert.equal(requests.length,2);assert.equal((await denied).status,'miss');
  for(const request of requests)request.resolve(new Response(photo()));
  assert.ok((await Promise.all([first,second])).every(x=>x.status==='hit'));
});

test('a missing thumbnail is not cached and a later read can succeed',async()=>{
  const {a,requests}=delayedFixture();
  const first=a.read(item,'thumbnail',offline);
  const second=a.read(item,'thumbnail',offline);
  await tick();assert.equal(requests.length,1);
  requests[0].resolve(undefined);
  assert.deepEqual((await Promise.all([first,second])).map(x=>x.status),['miss','miss']);
  assert.equal(a.hasWarmNativeThumbnail(item),false);
  const next=a.read(item,'thumbnail',offline);
  await tick();assert.equal(requests.length,2);
  requests[1].resolve(new Response(photo()));assert.equal((await next).status,'hit');
});
test('preview and thumbnail are not combined',async()=>{
  const {a,requests}=delayedFixture();
  const small=a.read(item,'thumbnail',offline);
  const preview=a.read(item,'preview',offline);
  await tick();assert.equal(requests.length,2);
  assert.deepEqual(requests.map(x=>x.kind).sort(),['preview','thumbnail']);
  for(const request of requests)request.resolve(new Response(photo()));
  assert.ok((await Promise.all([small,preview])).every(x=>x.status==='hit'));
});

test('confirmed publication retains exact unchanged bytes, but requires fresh native manifest authorization',async()=>{
 const records=[item];
 const {a,reads,catalogs}=fixture(records);
 const first=await a.read(item,'thumbnail',offline);
 assert.equal(first.status,'hit');
 const epoch=a.nativePhotoReadEpoch();
 a.refreshNativePhotoReader(records);
 assert.equal(a.nativePhotoReadEpoch(),epoch+1);
 assert.equal(a.hasWarmNativeThumbnail(item),true);
 const second=await a.read(item,'thumbnail',offline);
 assert.equal(second.status,'hit');assert.equal(first.blob,second.blob);
 assert.equal(reads(),1);assert.equal(catalogs(),2);
 assert.equal((await a.read(item,'thumbnail',{mode:'offline',offlineOptIn:false})).status,'miss');
 a.resetNativePhotoReader();assert.equal(a.hasWarmNativeThumbnail(item),false);
});
test('publication prunes deleted, changed, trashed, duplicate and different-account thumbnails',async()=>{
 for(const records of [[],[{...item,uploadedAt:'v2'}],[{...item,accountId:'another'}],[{...item,trashedAt:'gone'}],[{...item,driveTrashed:true}],[{...item,mimeType:'image/png'}],[item,item]]){
   const {a}=fixture();
   await a.read(item,'thumbnail',offline);
   a.refreshNativePhotoReader(records);
   assert.equal(a.hasWarmNativeThumbnail(item),false);
 }
});
test('publication invalidates old flights and stale catalog admissions',async()=>{
 const {a,requests}=delayedFixture();
 const first=a.read(item,'thumbnail',offline);
 await tick();assert.equal(requests.length,1);
 a.refreshNativePhotoReader([item]);
 assert.equal(requests[0].options.signal.aborted,true);
 assert.equal((await first).status,'invalidated');
 requests[0].resolve(new Response(photo()));await tick();
 assert.equal(a.hasWarmNativeThumbnail(item),false);
});
test('large catalog retains only bounded warmed exact photo and video keys',async()=>{
 const video={...item,key:'video',mimeType:'video/mp4'};
 const {a}=fixture([item,video]);
 await a.read(item,'thumbnail',offline);await a.read(video,'thumbnail',offline);
 const records=Array.from({length:20219},(_,i)=>({...item,key:'untouched-'+i}));
 a.refreshNativePhotoReader([...records,item,video]);
 assert.equal(a.hasWarmNativeThumbnail(item),true);
 assert.equal(a.hasWarmNativeThumbnail(video),true);
 a.refreshNativePhotoReader([...records,{...video,driveModifiedAt:'v2'}]);
 assert.equal(a.hasWarmNativeThumbnail(item),false);
 assert.equal(a.hasWarmNativeThumbnail(video),false);
});

test('retained RAM never authorizes an offline read after native proof is refused',async()=>{
 let authorized=true,reads=0;
 const a=lab({
   loadNativePhotoCatalog:async()=>authorized?{data:{items:[item]},etag:'"hn-catalog-lab"'}:null,
   readConfirmedNativePhoto:async()=>{reads++;return new Response(photo())}
 });
 assert.equal((await a.read(item,'thumbnail',offline)).status,'hit');
 a.refreshNativePhotoReader([item]);authorized=false;
 assert.equal(a.hasWarmNativeThumbnail(item),true);
 assert.equal((await a.read(item,'thumbnail',offline)).status,'miss');
 assert.equal(reads,1);
 a.resetNativePhotoReader();assert.equal(a.hasWarmNativeThumbnail(item),false);
});
test('only authoritative Android publication uses selective retention; explicit clear stays unconditional',()=>{
 const source=readFileSync(new URL('../src/features/offline/thumbnails.ts',import.meta.url),'utf8');
 const code=stripTypeScriptTypes(source.slice(source.indexOf('export function publishThumbnailManifest('),source.indexOf('// Explicit cleanup')), {mode:'strip'}).replaceAll('export ','');
 for(const native of [true,false]){
   const calls=[];
   const run=new Function('window','refreshNativePhotoReader','resetNativePhotoReader','let manifest=null;'+code+';return {publishThumbnailManifest,clearThumbnailManifest};')(
     {HavanaNativeUploads:{supportsNativeCatalogAuthority:()=>native}},
     records=>calls.push(['refresh',records]),()=>calls.push(['reset']));
   run.publishThumbnailManifest({data:{items:[item]}});
   assert.deepEqual(calls,native?[['refresh',[item]]]:[['reset']]);
   run.clearThumbnailManifest();assert.deepEqual(calls.at(-1),['reset']);
 }
});

test('verified warm thumbnail reuses one stable display URL across remounts',async()=>{
 const {a,reads}=fixture();
 await a.read(item,'thumbnail',offline);
 const first=a.acquireAuthorizedWarmNativeThumbnail(item,offline);
 assert.ok(first?.url.startsWith('blob:'));first.release();
 const next=a.acquireAuthorizedWarmNativeThumbnail(item,offline);
 assert.equal(next.url,first.url);assert.equal(reads(),1);
 assert.equal((await fetch(next.url)).status,200);
 next.release();a.resetNativePhotoReader();
 await assert.rejects(fetch(next.url));
});
test('synchronous display requires an already admitted exact catalog and permission',async()=>{
 const {a}=fixture();
 await a.read(item,'thumbnail',offline);
 for(const [record,access] of [[item,{mode:'offline',offlineOptIn:false}],[item,{mode:'authenticated',sessionConfirmed:false,catalogItem:item}],[item,{mode:'authenticated',sessionConfirmed:true,catalogItem:{...item,accountId:'other'}}],[{...item,uploadedAt:'new'},offline],[{...item,trashedAt:'gone'},offline]])
   assert.equal(a.acquireAuthorizedWarmNativeThumbnail(record,access),null);
 const first=a.acquireAuthorizedWarmNativeThumbnail(item,offline);
 assert.ok(first);first.release();
 a.refreshNativePhotoReader([item]);
 assert.equal(a.acquireAuthorizedWarmNativeThumbnail(item,offline),null);
 await a.read(item,'thumbnail',offline);
 const next=a.acquireAuthorizedWarmNativeThumbnail(item,offline);
 assert.equal(next.url,first.url);next.release();a.resetNativePhotoReader();
});
test('retiring a warm URL never blanks another mounted valid lease, and last release revokes it',async()=>{
 const {a}=fixture();await a.read(item,'thumbnail',offline);
 const x=a.acquireAuthorizedWarmNativeThumbnail(item,offline),y=a.acquireAuthorizedWarmNativeThumbnail(item,offline);
 assert.equal(x.url,y.url);
 a.discardWarmNativeThumbnail(item);
 assert.equal(a.acquireAuthorizedWarmNativeThumbnail(item,offline),null);
 x.release();assert.equal((await fetch(y.url)).status,200);
 y.release();y.release();await assert.rejects(fetch(y.url));
});
test('explicit reset cannot grant a new display lease; mounted lease is released by its owner',async()=>{
 const {a}=fixture();await a.read(item,'thumbnail',offline);
 const x=a.acquireAuthorizedWarmNativeThumbnail(item,offline);
 a.resetNativePhotoReader();assert.equal(a.acquireAuthorizedWarmNativeThumbnail(item,offline),null);
 x.release();await assert.rejects(fetch(x.url));
});

test('speculative offline hint cannot load or authorize an absent manifest',async()=>{
 const {a,reads,catalogs}=fixture();
 assert.equal((await a.read(item,'thumbnail',offline,{speculative:true})).status,'miss');
 assert.equal(reads(),0);assert.equal(catalogs(),0);
});
test('visible tile joins a small speculative hit without another body read',async()=>{
 const {a,requests}=delayedFixture();
 a.primeNativePhotoManifest(a.indexNativePhotoManifest([item]),a.nativePhotoReadEpoch());
 const hint=a.read(item,'thumbnail',offline,{speculative:true,priority:()=>0});
 await tick();assert.equal(requests.length,1);assert.equal(requests[0].options.speculative,true);
 const visible=a.read(item,'thumbnail',offline,{priority:()=>2});await tick();
 assert.equal(requests.length,1);assert.equal(requests[0].options.priority(),2);
 requests[0].resolve(new Response(photo()));
 const [h,v]=await Promise.all([hint,visible]);assert.equal(h.status,'hit');assert.equal(v.status,'hit');assert.equal(h.blob,v.blob);
});
test('visible tile retries normally after a speculative small-lane miss',async()=>{
 const {a,requests}=delayedFixture();
 a.primeNativePhotoManifest(a.indexNativePhotoManifest([item]),a.nativePhotoReadEpoch());
 const hint=a.read(item,'thumbnail',offline,{speculative:true,priority:()=>0});await tick();
 const visible=a.read(item,'thumbnail',offline,{priority:()=>2});await tick();assert.equal(requests.length,1);
 requests[0].resolve(undefined);assert.equal((await hint).status,'miss');await tick();
 assert.equal(requests.length,2);assert.equal(requests[1].options.speculative,false);
 requests[1].resolve(new Response(photo()));assert.equal((await visible).status,'hit');
});
