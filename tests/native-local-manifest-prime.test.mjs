import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

function readerState() {
  const source=readFileSync(new URL('../src/features/offline/native-photo-reader-state.ts',import.meta.url),'utf8');
  const js=stripTypeScriptTypes(source,{mode:'strip'}).replace(/^import.*\n/gm,'').replace(/\bexport\s+/g,'');
  return new Function(js+';return {nativePhotoReadEpoch,primeNativePhotoManifest,readNativePhotoManifest,resetNativePhotoReader};')();
}
test('already admitted native snapshot avoids a second catalog bridge read',async()=>{
  const state=readerState();
  const record={key:'local-photo',accountId:'device-account',uploadedAt:'revision',mimeType:'image/jpeg'};
  const map=new Map([['exact',record]]);
  assert.equal(state.primeNativePhotoManifest(map,state.nativePhotoReadEpoch()),true);
  let loads=0;
  assert.equal(await state.readNativePhotoManifest(async()=>{loads++;return null}),map);
  assert.equal(loads,0);
});
test('stale proof epoch cannot populate manifest after revoke/reset',async()=>{
  const state=readerState();
  const old=state.nativePhotoReadEpoch();
  state.resetNativePhotoReader();
  assert.equal(state.primeNativePhotoManifest(new Map([['old',{}]]),old),false);
  let loads=0;
  const fresh=new Map([['new',{}]]);
  assert.equal(await state.readNativePhotoManifest(async()=>{loads++;return fresh}),fresh);
  assert.equal(loads,1);
});
test('priming never displaces a current reader in flight',async()=>{
  const state=readerState();
  let finish;
  const pending=state.readNativePhotoManifest(()=>new Promise(resolve=>{finish=resolve}));
  assert.equal(state.primeNativePhotoManifest(new Map(),state.nativePhotoReadEpoch()),false);
  const actual=new Map([['current',{}]]);
  finish(actual);
  assert.equal(await pending,actual);
  assert.equal(await state.readNativePhotoManifest(()=>{throw Error('unexpected second read')}),actual);
});
