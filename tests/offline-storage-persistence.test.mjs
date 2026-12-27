import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

// Execute real dependency-free owner, not a rewritten copy of the policy.
const raw=readFileSync(new URL('../src/features/offline/storage-persistence.ts',import.meta.url),'utf8');
const js=stripTypeScriptTypes(raw,{mode:'strip'});
const {requestPersistentOfflineStorage}=await import(
  'data:text/javascript;base64,'+Buffer.from(js).toString('base64')
);
const app=readAppImplementation();
const hook=readFileSync(new URL('../src/features/offline/useOfflineStoragePersistence.ts',import.meta.url),'utf8');
const runtime=readFileSync(new URL('../src/features/offline/useOfflineRuntimeState.ts',import.meta.url),'utf8');

test('unsupported browser storage is a no-op, never an Offline failure',async()=>{
  assert.equal(await requestPersistentOfflineStorage(null),'unavailable');
  assert.equal(await requestPersistentOfflineStorage({}),'unavailable');
});
test('already-persistent device does not make an unnecessary second request',async()=>{
  let observed=0,asked=0;
  const result=await requestPersistentOfflineStorage({
    persisted:async()=>{observed++;return true;},
    persist:async()=>{asked++;return true;},
  });
  assert.equal(result,'already');
  assert.equal(observed,1);
  assert.equal(asked,0);
});
test('installed PWA can receive persistence on a later re-open',async()=>{
  let asked=0;
  const result=await requestPersistentOfflineStorage({
    persisted:async()=>false,
    persist:async()=>{asked++;return true;},
  });
  assert.equal(result,'granted');
  assert.equal(asked,1);
});
test('OS denial or unsupported WebView errors do not break offline library',async()=>{
  assert.equal(await requestPersistentOfflineStorage({
    persisted:async()=>false,persist:async()=>false,
  }),'denied');
  assert.equal(await requestPersistentOfflineStorage({
    persisted:async()=>{throw Error('unsupported');},
    persist:async()=>true,
  }),'granted');
  assert.equal(await requestPersistentOfflineStorage({
    persisted:async()=>false,
    persist:async()=>{throw Error('not-allowed');},
  }),'denied');
});
test('App and the Offline state owner preserve one persistence hook without duplicate direct flow',()=>{
  assert.match(app,/useOfflineRuntimeState<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>\(\s*auth\?\.authenticated === true/s);
  assert.match(runtime,/useOfflineStoragePersistence\(\s*authenticated && offlinePrefs\?\.enabled === true/s);
  assert.match(app,/requestOfflinePersistence\(\);/);
  assert.doesNotMatch(app,/navigator\.storage\?\.persist\?\.\(/);
  assert.match(hook,/const attempted = useRef\(false\)/);
  assert.match(hook,/if \(attempted\.current\) return/);
  assert.match(hook,/if \(enabled\) requestOnce\(\)/);
  assert.doesNotMatch(hook,/setInterval|addEventListener|caches\.delete|indexedDB\./);
  assert.doesNotMatch(runtime,/fetch\(|caches\.delete|indexedDB\.|localStorage/);
  assert.doesNotMatch(raw,/caches\.delete|indexedDB\.|fetch\(|localStorage/);
});
