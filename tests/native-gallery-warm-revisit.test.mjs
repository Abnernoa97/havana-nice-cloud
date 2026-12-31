import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const paths=['receipt-policy.ts','native-photo-identity.ts','native-photo-reader-state.ts','native-photo-reader.ts'];
function lab(port){
  const code=stripTypeScriptTypes(paths.map(path=>readFileSync(new URL('../src/features/offline/'+path,import.meta.url),'utf8').replace(/^import .*$/gm,'')).join('\n'),{mode:'strip'}).replace(/\bexport\s+/g,'');
  return new Function('port','window','readBoundedImageBlob',code+';return {read:(item,kind,access,options)=>readNativePhotoBlob(item,kind,access,port,options),resetNativePhotoReader,hasWarmNativeThumbnail,discardWarmNativeThumbnail,nativePhotoReadEpoch,putNativeWarmThumbnail,getNativeWarmThumbnail};')(port,{HavanaNativePhotos:{}},async response=>response.blob());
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
