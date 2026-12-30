import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const code=stripTypeScriptTypes(read('src/features/offline/native-offline-preferences.ts').replace(/^import .*$/gm,''),{mode:'strip'}).replaceAll('export async function','async function');
const quotas=[32,64,128,512,2048,5120,10240].map(m=>m*1024**2);
const state={enabled:true,autoWifi:false,maxBytes:quotas[4],lastSyncedAt:null};
const lab=send=>new Function('nativePreferenceMessage','NATIVE_PHOTO_QUOTAS',code+';return {readOrMigrateNativePreferences,writeNativePreferences}')(send,quotas);
test('initialized Android state bypasses browser preferences even if deleted',async()=>{
  const p=lab(async op=>{assert.equal(op,'preferences-read');return {initialized:true,settings:state}});
  assert.deepEqual(await p.readOrMigrateNativePreferences(()=>assert.fail('legacy read')),state);
});
test('first migration preserves explicit opt-out, selected quota and timestamp',async()=>{
  const legacy={...state,enabled:false,autoWifi:false,maxBytes:quotas[5],lastSyncedAt:'2026-12-29T10:00:00.000Z'};
  const p=lab(async(op,settings)=>{if(op==='preferences-read')return {initialized:false};assert.equal(op,'preferences-init');assert.deepEqual(settings,legacy);return {initialized:true,settings};});
  assert.deepEqual(await p.readOrMigrateNativePreferences(async()=>legacy),legacy);
});
test('only confirmed absence may initiate migration, failed web read cannot imply consent',async()=>{
  for(const response of [{}, {initialized:true,settings:{...state,enabled:'true'}}]){
    const p=lab(async()=>response);
    await assert.rejects(p.readOrMigrateNativePreferences(()=>assert.fail('legacy read')));
  }
  const p=lab(async op=>{assert.equal(op,'preferences-read');return {initialized:false}});
  await assert.rejects(p.readOrMigrateNativePreferences(async()=>{throw Error('DB failed')}));
});
test('absent legacy state delegates to Android, does not fabricate preferences',async()=>{
  const p=lab(async(op,settings)=>{if(op==='preferences-read')return {initialized:false};assert.equal(settings,null);return {initialized:true,settings:state}});
  assert.deepEqual(await p.readOrMigrateNativePreferences(async()=>undefined),state);
});
test('native writes require exact acknowledged settings',async()=>{
  await lab(async(op,settings)=>{assert.equal(op,'preferences-write');return {initialized:true,settings}}).writeNativePreferences(state);
  await assert.rejects(lab(async()=>({initialized:true,settings:{...state,enabled:false}})).writeNativePreferences(state));
});
test('clear owns preference revocation natively before deleting copies, release remains explicit',()=>{
  const messages=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt');
  const clear=messages.slice(messages.indexOf('if (op == "clear")'));
  assert.ok(clear.indexOf('NativeOfflinePreferences.onClear(activity, release)')<clear.indexOf('store.originals.revokeAll()'));
  assert.match(clear,/cleared && originalsCleared && preferencesCleared/);
  const prefs=read('android/app/src/main/java/com/havananice/cloud/photos/NativeOfflinePreferences.kt');
  assert.match(prefs,/Context.MODE_PRIVATE/);assert.match(prefs,/\.commit\(\)/);
  assert.match(prefs,/if \(release\) copy\(lastSyncedAt = null\)/);
  assert.match(prefs,/State\(false, false, NativePhotoFiles.DEFAULT_QUOTA_BYTES, null\)/);
});
