import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const js=stripTypeScriptTypes(read('src/features/offline/native-photo-sync-journal.ts').replace(/^import .*$/gm,''),{mode:'strip'}).replaceAll('export async function','async function');
const lab=send=>new Function('nativeSyncRunMessage',js+';return {startNativePhotoSyncRun,finishNativePhotoSyncRun}')(send);
const id='00000000-0000-4000-8000-000000000001',etag='"hn-catalog-abc"',sha='a'.repeat(64);
test('native run requires acknowledged identity, revision, digest and explicit resume state',async()=>{
 const p=lab(async request=>{assert.deepEqual(request,{op:'sync-run-start',etag});return {runId:id,etag,sha,state:'running',resumed:true}});
 assert.deepEqual(await p.startNativePhotoSyncRun('abc'),{id,resumed:true});
 await assert.rejects(p.startNativePhotoSyncRun('bad revision'));
 for(const invalid of [{etag:'wrong'},{runId:'foo'},{sha:'bad'},{state:'paused'},{resumed:undefined}]){
  const bad=lab(async()=>({runId:id,etag,sha,state:'running',resumed:false,...invalid}));
  await assert.rejects(bad.startNativePhotoSyncRun('abc'));
 }
});
test('completion requires exact native run and cannot accept superseded catalog as complete',async()=>{
 const p=lab(async req=>({runId:req.runId,state:req.state}));
 await p.finishNativePhotoSyncRun(id,'paused');await p.finishNativePhotoSyncRun(id,'complete');
 await assert.rejects(lab(async()=>({runId:'old',state:'complete'})).finishNativePhotoSyncRun(id,'complete'));
 await assert.rejects(lab(async()=>({runId:id,state:'superseded'})).finishNativePhotoSyncRun(id,'complete'));
 await lab(async()=>({runId:id,state:'superseded'})).finishNativePhotoSyncRun(id,'partial');
});
test('durable native run bound to exact catalog bytes, clears on explicit actions and preserves admission',()=>{
 const kotlin=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoSyncJournal.kt');
 assert.match(kotlin,/MODE_PRIVATE/);assert.match(kotlin,/\.commit\(\)/);assert.match(kotlin,/catalog\.etag != etag \|\| catalog\.sha != sha/);
 assert.match(kotlin,/prior\.id == id && prior\.owner == owner && prior\.state == "running"/);
 assert.match(kotlin,/state == "running" && owner != currentOwner/);
 const messages=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt');
 assert.match(messages,/NativeOfflinePreferences\.read\(activity\)\?\.enabled == true/);
 assert.match(messages,/NativePhotoSyncJournal\.clear\(activity\)/);
 const flow=read('src/features/offline/runPhotoSync.ts');
 assert.ok(flow.indexOf('confirmNativeCatalog(context,liveItems')<flow.indexOf('startNativePhotoSyncRun('));
 assert.ok(flow.indexOf('pruneOfflineFiles(liveItems, isCurrentSyncCatalog)')<flow.indexOf('finishNativePhotoSyncRun('));
 const engine=read('src/features/offline/engine.ts');
 assert.match(engine,/nativeCopies\.has\(nativeKey\?\?''\)/);
 assert.doesNotMatch(kotlin,/WorkManager|fetch\(|\.delete\(/);
});
