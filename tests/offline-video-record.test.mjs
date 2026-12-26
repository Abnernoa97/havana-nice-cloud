import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('tests/fixtures/opfs/video-record.ts');
const {opaqueVideoPaths,beginVideoReceipt,transitionVideoReceipt}=
  await import('data:text/javascript;base64,'+
    Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));
const identity={accountId:'user@example.com',mediaKey:'folder/My video.mov',sourceVersion:'v1'};
test('opaque paths unique to Drive account, media and version without exposing names',async()=>{
  const one=await opaqueVideoPaths(identity);
  assert.deepEqual(one,await opaqueVideoPaths({...identity}));
  assert.match(one.ready,/^v_[0-9a-f]{64}\.ready$/);
  assert.match(one.partial,/^v_[0-9a-f]{64}\.part$/);
  assert.equal(one.directory,'hn-video-private-v1');
  assert.doesNotMatch(one.ready,/user|@|folder|video|mov|v1/);
  for(const x of [{accountId:'other'}, {mediaKey:'another'}, {sourceVersion:'v2'}]){
    assert.notEqual(one.ready,(await opaqueVideoPaths({...identity,...x})).ready);
  }
});
test('partial and verified states require actual version/bytes/readback',async()=>{
  const first=await beginVideoReceipt(identity,1024);
  assert.equal(first.phase,'pending');
  assert.equal(first.confirmedBytes,0);
  assert.throws(()=>transitionVideoReceipt(first,'verified'),/invalid-video-transition/);
  const partial=transitionVideoReceipt(first,'partial',{sourceVersion:'v1',confirmedBytes:500});
  assert.equal(partial.confirmedBytes,500);
  assert.equal(first.confirmedBytes,0);
  assert.throws(()=>transitionVideoReceipt(partial,'partial',{sourceVersion:'v1',confirmedBytes:400}),/invalid-partial-video/);
  assert.throws(()=>transitionVideoReceipt(partial,'verified',{sourceVersion:'v1',confirmedBytes:1024}),/unverified-video-completion/);
  assert.throws(()=>transitionVideoReceipt(partial,'verified',{sourceVersion:'v2',confirmedBytes:1024,fullReadbackVerified:true}),/unverified-video-bytes/);
  const done=transitionVideoReceipt(partial,'verified',{sourceVersion:'v1',confirmedBytes:1024,fullReadbackVerified:true});
  assert.equal(done.phase,'verified');
  assert.throws(()=>transitionVideoReceipt(done,'partial',{sourceVersion:'v1',confirmedBytes:10}),/invalid-video-transition/);
  const evicted=transitionVideoReceipt(done,'evicted');
  assert.equal(evicted.confirmedBytes,0);
  assert.equal(transitionVideoReceipt(evicted,'pending').phase,'pending');
});
test('invalid identity/byte lengths rejected without touching live app',async()=>{
  await assert.rejects(()=>beginVideoReceipt({...identity,accountId:''},10),/invalid-video-identity/);
  for(const n of [0,-1,NaN,Infinity,2**54])
    await assert.rejects(()=>beginVideoReceipt(identity,n),/invalid-video-length/);
  assert.doesNotMatch(source,/fetch\(|getDirectory\(|localStorage|indexedDB|caches\.|\/api\/media/);
  for(const p of ['src/app/App.tsx','src/features/offline/engine.ts','public/sw.js'])
    assert.doesNotMatch(p==='src/app/App.tsx'?readAppImplementation():read(p),/video-record/);
});
