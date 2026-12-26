import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/features/media/useNativeUploadStatus.ts', import.meta.url), 'utf8');
const nativeBlock = source.slice(
  source.indexOf('const readNativeStatus = () => {'),
  source.indexOf('    readNativeStatus();\n    const timer =', source.indexOf('const readNativeStatus = () => {')),
);
const expression = nativeBlock.match(/const batchJustCompleted = ([\s\S]*?);/)?.[1];
assert.ok(expression, 'native completion expression is present');
// Evaluate exactly the source expression, not a reimplementation.
const completed = new Function('status', 'previous', 'return ' + expression);

test('reopening with a previously completed native upload is NOT a new upload', () => {
  assert.equal(completed({ completed: true }, null), false);
});
test('an active upload completing during the current session IS reported', () => {
  assert.equal(completed({ completed: true }, { current: 3, completed: false }), true);
});
test('repeated completion status does not trigger another catalog load', () => {
  assert.equal(completed({ completed: true }, { current: 3, completed: true }), false);
  assert.equal(completed({ completed: false }, { current: 3, completed: false }), false);
});
test('incremental completed files keep live updates without one full catalog read per file', () => {
  assert.match(nativeBlock, /const advancedToNextFile = status\.active/);
  const block = nativeBlock.slice(nativeBlock.indexOf('const refresh = catalogRefresh.current;'), nativeBlock.indexOf('      } catch'));
  assert.ok(block.includes('void requestCatalogRefresh();'));
  const tick = new Function('catalogRefresh', 'advancedToNextFile', 'batchJustCompleted', 'status', 'Date', 'requestCatalogRefresh', block);
  const ref = { current: { pending: false, lastAt: 0 } };
  let calls = 0;
  const run = (now, advanced, completed, active = true) => tick(ref, advanced, completed, {active}, {now: () => now}, () => { calls++; });
  run(20_000, true, false);
  for (let i = 1; i < 15; i++) run(20_000 + i * 1000, true, false);
  assert.equal(calls, 1);
  assert.equal(ref.current.pending, true);
  run(35_000, false, false);
  assert.equal(calls, 2, 'pending registrations refresh even if no new file advances');
  run(36_000, true, false);
  run(36_100, false, true, false);
  assert.equal(calls, 3, 'batch completion bypasses throttle');
  assert.equal(ref.current.pending, false);
  run(37_000, false, false, false);
  assert.equal(calls, 3);
  run(38_000, true, false);
  run(38_100, false, false, false);
  assert.equal(calls, 4, 'pending registrations remain visible on interruption');
});
test('only a transition to fresh completion updates upload diagnostics', () => {
  assert.match(nativeBlock, /if \(batchJustCompleted\) \{\s*recordDiagnosticAction/);
});


// Execute the actual App notification scheduler against deterministic time.
// The fixture counts network starts, not billable SQL rows.
const app=readAppImplementation();
const schedulerStart=app.indexOf('    const notificationDelay=');
const schedulerEnd=app.indexOf('    const disconnect=()=>{',schedulerStart);
assert.ok(schedulerStart>=0&&schedulerEnd>schedulerStart);
const scheduler=app.slice(schedulerStart,schedulerEnd);
function harness(owner,clock,loads,visible=()=>true,blocked=()=>false) {
 let disposed=false;
 const timers=new Map();
 let id=0;
 const window={setTimeout(fn,ms){const key=++id;timers.set(key,{fn,at:clock.now+ms});return key;}};
 const Date={now:()=>clock.now};
 const loadPrivateData=()=>{loads.push(clock.now);return Promise.resolve([]);};
 const loadAutomaticPrivateData=()=>loadPrivateData();
 const liveCatalogRef={current:null};
 const loadTrashItems=()=>{throw Error('profile closed');};
 const queue=new Function('owner','window','Date','visible','blocked','loadPrivateData','loadAutomaticPrivateData','liveCatalogRef','loadTrashItems',
  'let refreshTimer=null,disposed=false; const showStorageInfo=false,showTrash=false,trashBusy=false;\n'+scheduler+
  '\nreturn {queueRefresh};');
 // Provide cleanup separately through a timer wrapper; tests use the queue
 // owner across effect replacement, mirroring the actual App cleanup.
 const api=queue(owner,window,Date,visible,blocked,loadPrivateData,loadAutomaticPrivateData,liveCatalogRef,loadTrashItems);
 const tick=async at=>{
  clock.now=at;
  for(const [key,t] of [...timers])if(t.at<=at){timers.delete(key);t.fn();}
  await Promise.resolve();await Promise.resolve();await Promise.resolve();
 };
 return {queue:api.queueRefresh,tick,timers};
}
test('native and WebSocket burst shares one automatic network start per 15s, including final signal',async()=>{
 const owner={request:null,pending:false,busy:false,lastAttempt:0},clock={now:100000},loads=[];
 const h=harness(owner,clock,loads);
 // Both native status callbacks and socket messages use the same owner.
 owner.pending=true;owner.request();
 for(let i=0;i<100;i++)h.queue();
 assert.equal(h.timers.size,1);
 await h.tick(100300);
 assert.deepEqual(loads,[100300]);
 for(let second=1;second<15;second++){
  owner.pending=true;owner.request();h.queue();
  await h.tick(100300+second*1000);
 }
 assert.deepEqual(loads,[100300]);
 assert.equal(owner.pending,true);
 await h.tick(115300);
 assert.deepEqual(loads,[100300,115300]);
 assert.equal(owner.pending,false);
 await h.tick(130300);
 assert.equal(loads.length,2,'no polling added after burst is drained');
});
test('notification pending during blocked upload-adjacent work is retained and drains once unblocked',async()=>{
 const owner={request:null,pending:true,busy:false,lastAttempt:0},clock={now:100000},loads=[];
 let blocked=true;
 const h=harness(owner,clock,loads,()=>true,()=>blocked);
 await h.tick(100300);
 assert.equal(loads.length,0);
 assert.equal(owner.pending,true);
 blocked=false;
 await h.tick(103300);
 assert.deepEqual(loads,[103300]);
 assert.equal(owner.pending,false);
});
test('App connects native progress and WebSocket to the same persistent notification owner',()=>{
 assert.match(app,/useNativeUploadStatus\(setNativeUploadStatus, nativeUploadProgressRef, requestUploadCatalogRefresh\)/);
 assert.match(app,/const requestUploadCatalogRefresh = useCallback\(async \(\) => \{\s*const owner = catalogNotificationRef\.current;\s*owner.pending = true;\s*owner.pendingFresh = true;\s*owner.request\?\.\(\)/);
 assert.match(app,/const owner=catalogNotificationRef\.current/);
 assert.match(app,/owner.request=queueRefresh/);
 assert.match(app,/if\(owner.request===queueRefresh\)owner.request=null/);
 assert.match(app,/if\(owner.pending\)owner.request\?\.\(\)/);
 assert.match(app,/event.data==='catalog-changed'\)\{owner.pendingFresh=true;queueRefresh\(\)/);
 assert.match(app,/void \(fresh \? loadPrivateData\(\) : loadAutomaticPrivateData\(\)\).then\(items=>/);
});


test('old successful completion is scoped to the foreground visit but failed and incomplete batches remain visible',()=>{
 const start=nativeBlock.indexOf("if (document.visibilityState === 'visible') {");
 const end=nativeBlock.indexOf('const snapshot = JSON.stringify(combined);',start);
 assert.ok(start>=0&&end>start);
 const project=nativeBlock.slice(start,end);
 const reset=source.match(/if \(document.visibilityState !== 'visible'\) \{\s*(gallerySeen = audioSeen = false;)\s*return;/)?.[1];
 assert.ok(reset);
 const session=new Function('let gallerySeen=false,audioSeen=false;return {reset(){'+reset+'},read(combined,visible=true){const status=combined.gallery??combined;const document={visibilityState:visible?"visible":"hidden"};'+project+';return combined;}}')();
 const done={active:false,completed:true,skipped:30,done:10,error:'old error',queueId:'q',completedRemoteIds:['id']};
 const success={...done,skipped:0,error:null};
 const skipped={...success,skipped:2};
 const active={active:true,completed:false,error:'pending registration'};
 const read=(gallery,audio,visible)=>session.read({gallery:{...gallery},audio:{...audio}},visible);
 let r=read(done,done);assert.equal(r.gallery.hideNotice,false);assert.equal(r.audio.hideNotice,false);assert.equal(r.gallery.error,'old error');assert.deepEqual(r.gallery.completedRemoteIds,['id']);
 r=read(success,success);assert.equal(r.gallery.hideNotice,true);assert.equal(r.audio.hideNotice,true);
 r=read(active,success);assert.equal(r.gallery.hideNotice,false);assert.equal(r.audio.hideNotice,true);
 r=read(success,success);assert.equal(r.gallery.hideNotice,false);assert.equal(r.audio.hideNotice,true);
 session.reset();r=read(success,success);assert.equal(r.gallery.hideNotice,true);assert.equal(r.audio.hideNotice,true);
 r=read(skipped,done);assert.equal(r.gallery.hideNotice,false);assert.equal(r.audio.hideNotice,false);
 r=read(success,active,false);assert.equal(r.audio.hideNotice,false);r=read(success,success,false);assert.equal(r.audio.hideNotice,true);
 r=read(success,active);assert.equal(r.audio.hideNotice,false);r=read(success,success);assert.equal(r.audio.hideNotice,false);assert.equal(r.gallery.hideNotice,true);
 session.reset();r=read(active,success);assert.equal(r.gallery.hideNotice,false);assert.equal(r.audio.hideNotice,true);
 const banner=readFileSync(new URL('../src/features/media/NativeUploadBanner.tsx',import.meta.url),'utf8');
 assert.match(banner,/status\?\.completed && !status.active && !status.hideNotice/);
 assert.match(banner,/status\?\.error && !status.hideNotice/);
 assert.match(banner,/status\?\.active && \(/);
});


test('native progress updates banners without waking App, while registration and busy transitions remain intact',()=>{
 const start=nativeBlock.indexOf('const snapshot = JSON.stringify(combined);');
 const end=nativeBlock.indexOf('// The native worker registers',start);
 assert.ok(start>=0&&end>start);
 const appUpdates=[],bannerUpdates=[];
 const publish=new Function('setNativeUploadStatus','onBanner','let lastSnapshot="",lastAppSnapshot="",bannerStatus=null;const bannerListeners=[()=>onBanner(bannerStatus)];return combined=>{'+nativeBlock.slice(start,end)+'}')(value=>appUpdates.push(value),value=>bannerUpdates.push(value));
 const a={active:true,current:10,total:37,percent:24,sentBytes:825600000,gallery:{active:true,completed:false},audio:{active:false,completed:true,hideNotice:true,done:1,queueId:'audio1',completedRemoteIds:['a']}};
 for(let i=0;i<100;i++)publish(structuredClone(a));
 assert.equal(appUpdates.length,1);assert.equal(bannerUpdates.length,1);
 for(let i=1;i<=100;i++)publish({...a,sentBytes:a.sentBytes+262144*i});
 assert.equal(appUpdates.length,1);assert.equal(bannerUpdates.length,101);
 const b={...a,active:false,gallery:{active:false,completed:true,hideNotice:false},audio:{...a.audio,done:2,completedRemoteIds:['a','b']}};
 publish(b);publish(structuredClone(b));assert.equal(appUpdates.length,2);assert.equal(bannerUpdates.length,102);
 publish({...b,gallery:{...b.gallery,hideNotice:true}});assert.equal(appUpdates.length,2);assert.equal(bannerUpdates.length,103);
 publish({...b,audio:{...b.audio,completedRemoteIds:['a','c']}});assert.equal(appUpdates.length,3);
 assert.match(nativeBlock,/const shouldRefresh = batchJustCompleted \|\| \(refresh.pending/);
 assert.match(app,/<NativeUploadBanner\s*\/>/);
 assert.match(app,/<NativeUploadBanner audio\s*\/>/);
 assert.match(app,/nativeAudioRemoteIds=\{nativeUploadStatus\?\.audio\?\.completedRemoteIds\}/);
});

test('G5 concurrent automatic catalog requests share only the current in-flight version',async()=>{
 const begin=app.indexOf('  const loadAutomaticPrivateData = useCallback(() => {');
 const end=app.indexOf('  }, [loadPrivateData]);',begin);
 assert.ok(begin>=0&&end>begin);
 // Remove only the React hook wrapper, execute the actual coordinator.
 const body=app.slice(app.indexOf('    const pending=',begin),end);
 const version={current:0},pending={current:null},resolvers=[];
 const load=()=>{version.current++;return new Promise(resolve=>resolvers.push(resolve));};
 const run=new Function('automaticCatalogReadRef','privateDataReadVersionRef','loadPrivateData','return ()=>{'+body+'}')(pending,version,load);
 const first=run(),second=run();
 assert.strictEqual(first,second);
 assert.equal(resolvers.length,1);
 version.current++; // Explicit mutation or new authoritative read.
 const third=run();
 assert.notStrictEqual(third,first);assert.equal(resolvers.length,2);
 resolvers[0](['old']);await first;await Promise.resolve();
 assert.strictEqual(run(),third,'an older completion must not remove its successor');
 resolvers[1](['new']);await third;await Promise.resolve();
 const fourth=run();assert.notStrictEqual(fourth,third);assert.equal(resolvers.length,3);
 resolvers[2]([]);await fourth;
});

test('remote catalog changes reconcile an outdated Trash revision even after a busy operation',()=>{
 const start=app.indexOf('const after=liveCatalogRef.current?.etag;');
 const end=app.indexOf('}).catch(()=>{owner.pendingFresh ||= fresh;}).finally(()=>{',start);
 assert.ok(start>=0&&end>start,'extract only the successful catalog reconciliation callback');
 const branch=app.slice(start,end);
 const decide=new Function('showStorageInfo','showTrash','trashBusy','trashCatalogRevisionRef','liveCatalogRef','before','loadTrashItems','window','Event',branch);
 let trash=0,quota=0;
 const run=(open,bin,busy,last,current,before)=>decide(open,bin,busy,{current:last},{current:{etag:current}},before,()=>trash++,{dispatchEvent:()=>quota++},class {});
 run(true,true,true,'old','new','old');assert.equal(trash,0);
 run(true,true,false,'old','new','new');assert.equal(trash,1);
 run(true,true,false,'new','new','new');assert.equal(trash,1);
 run(true,false,false,null,'new','old');assert.equal(quota,1);
 run(false,false,false,null,'new','old');assert.equal(quota,1);
});
test('manual native retry uses the existing trusted scheduler, without cancelling files',()=>{
 const bridge=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/bridges/NativeUploadBridge.kt',import.meta.url),'utf8');
 const method=bridge.slice(bridge.indexOf('fun retryPending()'),bridge.indexOf('fun cancelAll()'));
 assert.match(method,/runForTrustedNativePage/);
 assert.match(method,/UploadScheduler\.resumeVisible\(activity\)/);
 const scheduler=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/uploads/UploadScheduler.kt',import.meta.url),'utf8');
 const resume=scheduler.slice(scheduler.indexOf('fun resumeVisible('),scheduler.indexOf('fun ensureRunning('));
 assert.doesNotMatch(resume,/NativeUploadJobService\.(schedule|scheduled)/);
 assert.match(resume,/ensureRunning\(context\)/);
 assert.doesNotMatch(resume,/cancel|delete|reset|clearCompletedBatches/);
 assert.doesNotMatch(method,/cancelNativeUploads|clear|delete|reset/);
 const banner=readFileSync(new URL('../src/features/media/NativeUploadBanner.tsx',import.meta.url),'utf8');
 assert.match(banner,/typeof window.HavanaNativeUploads\?\.retryPending==='function'/);
 assert.match(banner,/REINTENTAR SUBIDA/);
 assert.match(banner,/window.HavanaNativeUploads\?\.retryPending\?\.\(\)/);
});
