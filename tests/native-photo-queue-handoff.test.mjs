import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const root='android/app/src/main/java/com/havananice/cloud/photos/';
const js=stripTypeScriptTypes(read('src/features/offline/native-photo-queue-port.ts')
 .replace(/^import .*$/m,'').replace('export async function','async function'),{mode:'strip'});
const run=new Function('nativePhotoQueueMessage',js+';return runNativePhotoQueue')(()=>{throw Error('unexpected default transport')});
const status=(req,state='complete')=>({ok:true,runId:req.runId,state,total:2,attempted:2,confirmed:2,missing:0,unverified:0});
test('lost start acknowledgement observes the same ticket, no second start',async()=>{
 const calls=[];
 const result=await run('rev',false,new AbortController().signal,()=>true,()=>{},async req=>{
  calls.push(req);
  if(req.op==='photo-queue-start')return null;
  assert.equal(req.runId,calls[0].runId);return status(req);
 },async()=>{});
 assert.equal(result.state,'complete');
 assert.deepEqual(calls.map(x=>x.op),['photo-queue-start','photo-queue-status']);
});
test('catalog change requests pause and waits for actual terminal status',async()=>{
 let current=true;
 const calls=[];
 const result=await run('rev',true,new AbortController().signal,()=>current,()=>{},async req=>{
  calls.push(req);
  if(req.op==='photo-queue-start'){current=false;return {ok:true,runId:req.runId}}
  if(req.op==='photo-queue-pause')return {ok:true};
  return status(req,'paused');
 },async()=>{});
 assert.equal(result.state,'paused');
 assert.deepEqual(calls.map(x=>x.op),['photo-queue-start','photo-queue-pause','photo-queue-status']);
});
test('invalid status and denied start fail closed and request pause',async()=>{
 for(const denied of [false,true]){
  const calls=[];
  await assert.rejects(run('rev',false,new AbortController().signal,()=>true,()=>{},async req=>{
   calls.push(req);
   if(req.op==='photo-queue-start')return {ok:!denied,runId:req.runId};
   if(req.op==='photo-queue-status')return {...status(req),confirmed:3};
   return {ok:true};
  },async()=>{}),/native_queue_/);
  assert.equal(calls.at(-1).op,'photo-queue-pause');
  assert.equal(calls.filter(x=>x.op==='photo-queue-start').length,1);
 }
});
test('feature interlock and destructive barrier protect old APK and active queue',()=>{
 const controller=read(root+'NativePhotoQueueController.kt');
 assert.match(controller,/const val ENABLED = false/);
 assert.match(controller,/if\(!NativePhotoQueueFeature.ENABLED/);
 assert.match(controller,/session.done.await\(45,TimeUnit.SECONDS\)/);
 assert.match(controller,/store.pauseRepairs\(\)/);
 assert.doesNotMatch(controller,/clearPilot\(|revokeAll\(/);
 const bridge=read(root+'NativePhotoMessages.kt');
 const clear=bridge.slice(bridge.indexOf('if (op == "clear")'),bridge.indexOf('if (busy || blocked || op !in'));
 assert.ok(clear.indexOf('cancelAndAwait()')<clear.indexOf('store.clearPilot()'));
 assert.match(bridge,/NativePhotoQueueFeature.ENABLED && op in setOf\("photo-start","photo-append","photo-commit",\s*"import","repair","sync-run-start","sync-run-finish"\)/);
 const flow=read('src/features/offline/runPhotoSync.ts');
 const branch=flow.slice(flow.indexOf('supportsNativePhotoQueue'),flow.indexOf('let verifiedPreflight'));
 assert.match(branch,/runNativePhotoQueue/);
 assert.match(branch,/return; \/\/ No fallback/);
 assert.doesNotMatch(branch,/await runOfflinePhotoSync|await pruneOfflineFiles/);
});
