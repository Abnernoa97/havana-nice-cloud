import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {parseNativePhotoCauses,nativePhotoActualErrors} from '../src/features/offline/native-photo-causes.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const root='android/app/src/main/java/com/havananice/cloud/photos/';
const js=stripTypeScriptTypes(read('src/features/offline/native-photo-queue-port.ts')
  .replace(/^import .*$/gm,'').replace('export async function','async function'),{mode:'strip'});
const run=new Function('nativePhotoQueueMessage','parseNativePhotoCauses',js+';return runNativePhotoQueue')(()=>{throw Error('unexpected default transport')},parseNativePhotoCauses);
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
test('quality progress is separate from verified copy counters and rejects invalid optional metadata',async()=>{
 const progress=[];
 for(const quality of [{qualityTotal:8,qualityAttempted:4,qualityConfirmed:3,qualityActive:true},
                       {qualityTotal:8,qualityAttempted:9,qualityConfirmed:3,qualityActive:true},{}]){
  const result=await run('rev',false,new AbortController().signal,()=>true,p=>progress.push(p),async req=>{
   if(req.op==='photo-queue-start')return {ok:true,runId:req.runId};
   return {...status(req),...quality};
  },async()=>{});
  assert.equal(result.confirmed,2);
 }
 assert.deepEqual(progress[0].quality,{total:8,attempted:4,confirmed:3,active:true});
 assert.equal(progress[1].quality,undefined);
 assert.equal(progress[2].quality,undefined);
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

// Exercise the actual coordinator with dependency boundaries substituted. A
// catalog hit after release does not stand in for an Android access grant.
const flowSource=read('src/features/offline/runPhotoSync.ts')
 .replace(/^import[\s\S]*?;\n/gm,'').replaceAll('export ','')
 .replace(/import\('(\.\/[^']+)'\)/g,(_,path)=>`loadModule('${path}')`);
const flowJs=stripTypeScriptTypes(flowSource,{mode:'strip'});
for(const scenario of ['grant-ok','grant-denied','catalog-changed','bridge-old']){
 test(`native queue after release: ${scenario}`,async()=>{
  const ref=current=>({current}),calls=[];
  const items=[{key:'p',mimeType:'image/jpeg'}];
  const version=ref(1);let note='';
  const context={authenticated:true,uploading:false,offlineMode:false,mediaItems:items,
   offlineSyncActiveRef:ref(false),offlineAbortRef:ref(null),privateDataReadVersionRef:version,
   offlineStats:null,liveCatalogRef:ref({data:{items,catalogIntegrity:{revision:'rev'}}}),
   setOfflineNote:value=>{note=value},setOfflineSyncDetail:()=>{},loadPrivateData:async()=>items,
   refreshOfflineOverview:async()=>calls.push('inventory')};
  const modules={
   './native-catalog-admission':{confirmNativeCatalog:async()=>{calls.push('catalog');return true}},
   './native-photo-port':{alignNativePhotoQuota:async bytes=>{assert.equal(bytes,2048*1024*1024);calls.push('quota')}},
   './native-offline-access':{authorizeNativeOfflineAccess:async(revision,current)=>{
    assert.equal(revision,'rev');assert.equal(current(),true);calls.push('grant');
    if(scenario==='catalog-changed')version.current++;
    return scenario!=='grant-denied';}},
   './native-photo-queue-port':{runNativePhotoQueue:async(revision,automatic,signal,current)=>{
    assert.equal(revision,'rev');assert.equal(current(),true);calls.push('queue');return {state:'complete'};}}
  };
  const host={HavanaNativePhotos:{},HavanaNativeUploads:{supportsNativePhotoQueue:()=>true,
   supportsNativeOfflineAccess:()=>scenario!=='bridge-old'}};
  const flow=new Function('window','loadModule','recordDiagnosticAction','offlineSettings','runOfflinePhotoSync','nativePhotoActualErrors',
   flowJs+';return runPhotoSync')(host,async key=>{assert.ok(modules[key],key);return modules[key]},()=>{},
    async()=>({enabled:true,maxBytes:2048*1024*1024}),()=>assert.fail('legacy writer called'),nativePhotoActualErrors);
  await flow(false,context);
  const expected=['catalog','quota'];if(scenario!=='bridge-old')expected.push('grant');
  if(scenario==='grant-ok')expected.push('queue');expected.push('inventory');
  assert.deepEqual(calls,expected);
  if(scenario==='grant-ok')assert.match(note,/Biblioteca local verificada/);
  if(['grant-denied','bridge-old'].includes(scenario))assert.match(note,/autorización local Android/);
  assert.equal(context.offlineSyncActiveRef.current,false);
 });
}

for(const [name,result,expectedVideo] of [
 ['complete',{state:'complete',total:2,attempted:2},true],
 ['legacy derivatives pending',{state:'partial',reason:'pending',total:2,attempted:2},true],
 ['video-only catalog',{state:'partial',reason:'empty_catalog',total:0,attempted:0},true],
 ['not exhausted',{state:'partial',reason:'pending',total:2,attempted:1},false],
 ['source hold',{state:'partial',reason:'source_hold',total:2,attempted:2},false],
 ['capacity',{state:'paused',reason:'capacity',total:2,attempted:2},false],
 ['authorization',{state:'paused',reason:'authorization',total:2,attempted:2},false],
 ['journal uncertain',{state:'partial',reason:'journal_unconfirmed',total:2,attempted:2},false],
 ['catalog changed',{state:'complete',total:2,attempted:2},false],
 ['paused by owner',{state:'paused',reason:'paused',total:2,attempted:2},false],
]){
 test('native photo/video independent verified handoff: '+name,async()=>{
  const ref=current=>({current});const calls=[];let note='';
  const items=[{key:'v',mimeType:'video/mp4'}];
  if(name!=='video-only catalog')items.push({key:'p',mimeType:'image/jpeg'});
  const version=ref(1);
  const context={authenticated:true,uploading:false,offlineMode:false,mediaItems:items,
   offlineSyncActiveRef:ref(false),offlineAbortRef:ref(null),privateDataReadVersionRef:version,
   offlineStats:null,liveCatalogRef:ref({data:{items,catalogIntegrity:{revision:'rev'}}}),
   setOfflineNote:value=>{note=value},setOfflineSyncDetail:()=>{},loadPrivateData:async()=>items,
   refreshOfflineOverview:async()=>calls.push('inventory'),
   syncVideoCopies:async(signal,prefix)=>{assert.equal(signal.aborted,false);assert.equal(prefix,note);calls.push('video');}};
  const modules={
   './native-catalog-admission':{confirmNativeCatalog:async()=>true},
   './native-photo-port':{alignNativePhotoQuota:async()=>{}},
   './native-offline-access':{authorizeNativeOfflineAccess:async()=>true},
   './native-photo-queue-port':{runNativePhotoQueue:async()=>{
    calls.push('photo');if(name==='catalog changed')version.current++;return result;}}
  };
  const host={HavanaNativePhotos:{},HavanaNativeUploads:{supportsNativePhotoQueue:()=>true,supportsNativeOfflineAccess:()=>true}};
  const flow=new Function('window','loadModule','recordDiagnosticAction','offlineSettings','runOfflinePhotoSync','nativePhotoActualErrors',
   flowJs+';return runPhotoSync')(host,async key=>modules[key],()=>{},async()=>({enabled:true,maxBytes:2*1024**3}),()=>assert.fail('legacy writer called'),nativePhotoActualErrors);
  await flow(false,context);
  assert.deepEqual(calls,expectedVideo?['photo','video','inventory']:['photo','inventory']);
  if(name==='legacy derivatives pending')assert.match(note,/pendientes de verificación/);
  if(name==='video-only catalog')assert.match(note,/No hay fotografías/);
 });
}


// Cumulative inventory is optional for older APKs and cannot be inferred
// from per-session tasks. Only a bounded, coherent native overview is shown.
test('native queue reports cumulative verified inventory independently of session counters',async()=>{
 const snapshots=[];
 const initial={photoCount:564,thumbnailsReady:348,previewsReady:0,storedBytes:9000000};
 const final={...initial,thumbnailsReady:564,storedBytes:13300000};
 const replies=[{state:'running',total:216,attempted:0,confirmed:0,missing:0,unverified:0,overview:initial},
   {state:'running',total:216,attempted:215,confirmed:215,missing:0,unverified:0,overview:{...final,thumbnailsReady:565}},
   {state:'partial',total:216,attempted:216,confirmed:216,missing:0,unverified:0,overview:final}];
 await run('rev',false,new AbortController().signal,()=>true,p=>snapshots.push(p),async req=>
  req.op==='photo-queue-start'?{ok:true,runId:req.runId}:{ok:true,runId:req.runId,...replies.shift()},async()=>{});
 assert.deepEqual(snapshots[0].overview,initial);
 assert.equal(snapshots[0].confirmed,0);
 assert.equal(snapshots[1].overview,undefined);
 assert.deepEqual(snapshots[2].overview,final);
 const result=await run('rev',false,new AbortController().signal,()=>true,()=>{},async req=>
  req.op==='photo-queue-start'?{ok:true,runId:req.runId}:status(req),async()=>{});
 assert.equal(result.overview,undefined);
});
