import { readAppImplementation } from './helpers/app-source.mjs';
import { readWorkerImplementation } from './helpers/worker-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import {
  readLocalPhotoObjectUrl,
} from '../src/local-first-thumbnails-test-build.mjs';

/** Strictly synthetic: no uploads, network, Google Drive, real photo cache or Android activity. */
const photo={key:'fixture-photo-1',accountId:'fixture-account',mimeType:'image/jpeg',uploadedAt:'2026-10-12T00:00:00Z',driveModifiedAt:'2026-10-12T01:00:00Z'};
const previewUrl='/api/media/fixture-photo-1/preview?v=2026-10-12T01%3A00%3A00Z';
const thumbnailUrl='/api/media/fixture-photo-1/thumbnail';
const fakeReceipts={
  'preview:fixture-photo-1':{id:'preview:fixture-photo-1',url:previewUrl,version:photo.driveModifiedAt,bytes:7},
  'thumbnail:fixture-photo-1':{id:'thumbnail:fixture-photo-1',url:thumbnailUrl,version:photo.driveModifiedAt,bytes:5},
};
const seen={photoReads:[],net:0,writes:0};
const ports={
 readSettings:async()=>({enabled:true}),
 readSnapshot:async()=>({data:{items:[photo]}}),
 readReceipt:async id=>fakeReceipts[id],
 matchPhoto:async url=>{
    seen.photoReads.push(url);
    return new Response(url===previewUrl?'PREVIEW':'THUMB',{status:200,headers:{'content-type':'image/jpeg'}});
 },
};
const access={mode:'authenticated',sessionConfirmed:true,catalogItem:photo};
const creator=blob=>'blob:fixture-'+blob.size;
const [thumb,preview]=await Promise.all([
 readLocalPhotoObjectUrl(photo,'thumbnail',access,{ports,createObjectUrl:creator}),
 readLocalPhotoObjectUrl(photo,'preview',access,{ports,createObjectUrl:creator}),
]);
assert.deepEqual(thumb,{status:'hit',url:'blob:fixture-5'});
assert.deepEqual(preview,{status:'hit',url:'blob:fixture-7'});
assert.deepEqual(seen.photoReads.sort(),[previewUrl,thumbnailUrl].sort());
assert.equal(seen.net,0);
assert.equal(seen.writes,0);
assert.equal((await readLocalPhotoObjectUrl({...photo,accountId:'wrong'},'preview',{...access,catalogItem:{...photo,accountId:'wrong'}},{ports,createObjectUrl:creator})).status,'miss');
assert.equal((await readLocalPhotoObjectUrl({...photo,driveModifiedAt:'new-version'},'thumbnail',{...access,catalogItem:{...photo,driveModifiedAt:'new-version'}},{ports,createObjectUrl:creator})).status,'miss');
const code=readAppImplementation();
const viewer=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
const gestures=readFileSync('src/features/viewer/usePhotoGestures.ts','utf8');
const carousel=readFileSync('src/features/viewer/ViewerMediaCarousel.tsx','utf8');
assert(viewer.includes('prepareLocal'),'viewer must distinguish allowed local neighbors');
assert(viewer.includes('Math.abs')===false,'only owner chooses exact neighbor radius');
assert(viewer.includes("readLocalPhoto('preview')"));
assert(viewer.includes("readLocalPhoto('thumbnail')"));
assert(viewer.includes("if (!prepareLocal || !canReadLocal || (isDrime && sessionUrl)) return;"));
assert(viewer.includes("const placeholderSrc ="));
assert(viewer.includes("src={placeholderSrc}"));
assert(viewer.includes("src={previewSrc}"));
assert(viewer.includes("(prepareLocal && (previewSrc?.startsWith('blob:') || (canPrepareDrime && !!previewSrc)))"),'only prepared local or directly authorized Drime images predecode on inactive neighbor');
assert(viewer.includes('isActive ? displayUrl : canPrepareDrime ? displayUrl : undefined'),'only verified bounded Drime neighbors may request a derivative');
assert(viewer.includes('isDrime&&prepareLocal&&navigator.onLine!==false&&!item.trashedAt&&!item.driveTrashed'));
assert(viewer.includes('useDrimeSessionImage(verifiedDerivative,isDrime&&prepareLocal&&!offlineMode)'));
assert(viewer.includes('decodedPreview===previewSrc'));
assert(viewer.includes('(isDrime || !originalReady)'));
const queue=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
assert(queue.includes('jobRef.current.priority=priority'));
assert(queue.includes('[identity,src,maxBytes,memoryKey,memorySize,networkOnly,snapshotHint]'),'activation must not revoke an already decoded neighbor URL');
assert(viewer.includes("!isDrime && isActive && displayFailed ?"),'do not repeat the failed Drime derivative');
assert(viewer.includes("if (!isDrime || !isActive || (!displayFailed&&!recoveringCatalog&&drimeRemote.status!=='limited'&&drimeRemote.status!=='error') || remoteAccessDenied || visibleHd ||"),'only active failed preview or explicit recovery visit can request original');
assert(viewer.includes('!canRequestOriginal || navigator.onLine === false ||'),'no original request without connectivity or during pending session');
const grid=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
assert(grid.includes('if (!isVideo && !isDrime) {'),'Drime grid must never fan out full originals');
assert(grid.includes('useDrimeRemoteImage(candidateSrc'),'Drime derivatives use one bounded queue');
assert(viewer.includes("URL.revokeObjectURL(previewObjectUrl)"));
assert(viewer.includes("URL.revokeObjectURL(thumbnailObjectUrl)"));
assert(viewer.includes("if (prepareLocal) return;"),'evict released neighbor UI layers');
assert(gestures.includes("Keep the neighboring cached preview decoded and visible"),'deactivating a preloaded neighbor must not blank the image');
assert(!(viewer+gestures).includes('setTimeout(() => setLoadOriginal(true)'), 'old unconditional original prefetch prohibited');
assert(!viewer.includes('neighbor.src ='), 'old neighbor network prefetch prohibited');
assert(gestures.includes("scale >= 2.25 && !originalRequestedRef.current"),'normal zoom still requests the original');
assert(carousel.includes("prepareLocal={Math.abs(slideIndex - index) <= 1}"),'bounded neighboring photo reads');
assert(code.includes('index={viewerIndex}'),'single viewer index stays in App state');
console.log('PASS: verified neighbor preview and thumbnail read from existing phone cache, no network, no originals, decoded image retained across swipe; version/auth checks intact.');


// Execute the actual gallery effect and late-hit predicate with deterministic
// time and local receipt results. No browser storage or provider requests.
{
 const source=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
 const start=source.indexOf('    if (!canReadLocal || sessionCandidateUrl) return;');
 const end=source.indexOf('  }, [identity, canReadLocal, readLocalPhoto, isDrime, localMode, sessionCandidateUrl,canRecoverDirect,fileSessionConfirmed]);',start);
 assert.ok(start>=0&&end>start);
 const code=source.slice(start,end).replace('let objectUrl: string | null','let objectUrl').replace('let observer: IntersectionObserver | null','let observer').replace('let deadline: number | undefined','let deadline').replace('let visibleObserver:IntersectionObserver|null','let visibleObserver');
 const memory=readFileSync('src/services/drime-thumbnail-memory.ts','utf8');
 const boundary=memory.indexOf('export function acceptLateDrimeThumbnail(');
 assert.ok(boundary>=0);
 const acceptLateDrimeThumbnail=new Function(stripTypeScriptTypes(memory.slice(boundary).replace('export function','function'),{mode:'strip'})+';return acceptLateDrimeThumbnail;')();
 const run=new Function('canReadLocal','sessionCandidateUrl','isDrime','localMode','identity','readLocalPhoto','setLocalResult','recordCloudActivity','imageRef','window','IntersectionObserver','URL','DRIME_LOCAL_READ_GRACE_MS','canRecoverDirect','fileSessionConfirmed','navigator','performance','recordParity','acceptLateDrimeThumbnail',code);
 function fixture(mode='online',drime=true,allowed=true,sessionUrl=undefined,canRecoverDirect=false,session=true){
  const timers=new Map(),updates=[],revoked=[],metrics=[];let n=0,resolve,reject,reads=0,now=0;
  const pending=new Promise((a,b)=>{resolve=a;reject=b;});
  const kinds=[],imageRef={current:{naturalWidth:0}},network={onLine:true};
  const win={setTimeout(fn,ms){assert.equal(ms,250);timers.set(++n,fn);return n;},clearTimeout(id){timers.delete(id);}};
  const cleanup=run(allowed,sessionUrl,drime,mode,'v1',kind=>{reads++;kinds.push(kind);return kind==='preview'?Promise.resolve({status:'hit',url:'blob:preview'}):pending;},v=>updates.push(v),()=>{},imageRef,win,undefined,{revokeObjectURL:v=>revoked.push(v)},250,canRecoverDirect,session,network,{now:()=>now},(...args)=>metrics.push(args),acceptLateDrimeThumbnail);
  return {timers,updates,revoked,metrics,resolve,reject,cleanup,reads,kinds,imageRef,network,tick(){now=250;for(const [id,fn] of [...timers]){timers.delete(id);fn();}}};
 }
 const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
 let f=fixture('online',true,true,'blob:verified-session');assert.equal(f.reads,0);assert.equal(f.timers.size,0);assert.equal(f.updates.length,0);
 f=fixture();assert.equal(f.reads,1);assert.equal(f.timers.size,1);
 f.tick();assert.deepEqual(f.updates,[null,{identity:'v1',url:null}]);f.resolve({status:'hit',url:'blob:late'});await settle();
 assert.deepEqual(f.revoked,[]);assert.deepEqual(f.updates,[null,{identity:'v1',url:null},{identity:'v1',url:'blob:late'}]);
 assert.deepEqual(f.metrics,[['drime','thumbnail-local-wait','unknown',250]]);
 f.cleanup();assert.deepEqual(f.revoked,['blob:late']);
 for(const reason of ['painted','disconnected','unconfirmed','offline-recovery','cancelled']){
  f=reason==='unconfirmed'?fixture('online',true,true,undefined,false,false):reason==='offline-recovery'?fixture('offline',true,true,undefined,true):fixture();
  f.tick();
  if(reason==='painted')f.imageRef.current.naturalWidth=200;
  if(reason==='disconnected')f.network.onLine=false;
  if(reason==='cancelled')f.cleanup();
  f.resolve({status:'hit',url:'blob:late'});await settle();
  assert.deepEqual(f.updates,[null,{identity:'v1',url:null}],reason);
  assert.deepEqual(f.revoked,['blob:late'],reason);
  f.cleanup();
 }
 f=fixture();f.resolve({status:'hit',url:'blob:fast'});await settle();assert.equal(f.timers.size,0);assert.deepEqual(f.updates,[null,{identity:'v1',url:'blob:fast'}]);f.cleanup();assert.deepEqual(f.revoked,['blob:fast']);
 assert.deepEqual(f.metrics,[['drime','thumbnail-local-wait','local',0]]);
 f=fixture();f.cleanup();assert.equal(f.timers.size,0);f.resolve({status:'hit',url:'blob:old'});await settle();assert.deepEqual(f.revoked,['blob:old']);assert.deepEqual(f.updates,[null]);
 for(const [mode,drime,allowed] of [['offline',true,true],['pending',true,false]]){
  f=fixture(mode,drime,allowed);assert.equal(f.timers.size,0);f.tick();assert.deepEqual(f.updates,drime&&allowed?[null]:[]);
  assert.equal(f.reads,allowed?1:0);f.cleanup?.();
 }
 f=fixture('online',false,true);assert.equal(f.timers.size,1);f.tick();f.resolve({status:'hit',url:'blob:google'});await settle();assert.deepEqual(f.updates,[{identity:'v1',url:null},{identity:'v1',url:'blob:google'}]);f.cleanup();
 f=fixture('offline',true,true,undefined,true);assert.equal(f.timers.size,1);f.tick();assert.deepEqual(f.updates,[null,{identity:'v1',url:null}]);f.cleanup();
 f=fixture('offline');f.resolve({status:'miss'});await settle();assert.deepEqual(f.kinds,['thumbnail','preview']);assert.deepEqual(f.updates,[null,{identity:'v1',url:'blob:preview'}]);f.cleanup();assert.deepEqual(f.revoked,['blob:preview']);
 f=fixture();f.reject(Error('read failed'));await settle();assert.equal(f.timers.size,0);assert.deepEqual(f.updates,[null,{identity:'v1',url:null}]);f.cleanup();
 assert.match(source,/localMode === 'pending' \? \(canReadDirect \? remoteSrc : undefined\)/);
 assert.match(source,/const canReadDirect = isDrime && fileSessionConfirmed && navigator.onLine !== false && thumbnailBase.includes\('\?drimeId='\)/);
 assert.match(source,/!recoveringCatalog \|\| navigator.onLine !== false/);
 console.log('PASS bounded authenticated Drime local thumbnail wait, late verified hit and cleanup');
}


// Exercise the actual per-attempt scope with a deterministic clock. No live
// provider calls; originals/previews are not subject to the gallery timeout.
{
 const source=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 const start=source.indexOf('function thumbnailAttempt(job:Job)');
 const end=source.indexOf('// A verified derivative can probe',start);
 assert.ok(start>=0&&end>start);
 const timers=new Map();let now=100000,id=0;
 const make=new Function('Date','setTimeout','clearTimeout',source.slice(start,end).replace('job:Job','job')+';return thumbnailAttempt;')({now:()=>now},(fn,ms)=>{timers.set(++id,{fn,ms});return id;},key=>timers.delete(key));
 const parent=new AbortController();
 const thumb={src:'/api/media/fixture/thumbnail?v=1',signal:parent.signal,deadline:now+180000};
 let a=make(thumb);assert.notEqual(a.signal,parent.signal);assert.equal([...timers.values()][0].ms,45000);
 [...timers.values()][0].fn();assert.equal(a.signal.aborted,true);assert.equal(parent.signal.aborted,false);a.dispose();assert.equal(timers.size,0);
 a=make({...thumb,deadline:now+500});assert.equal([...timers.values()][0].ms,500);a.dispose();assert.equal(timers.size,0);
 a=make(thumb);parent.abort();assert.equal(a.signal.aborted,true);a.dispose();
 a=make(thumb);assert.equal(a.signal.aborted,true);a.dispose();
 for(const src of ['/api/media/fixture/preview?v=1','/api/media/fixture/display']){
  a=make({...thumb,src});assert.notEqual(a.signal,parent.signal);assert.equal(a.signal.aborted,true);assert.equal([...timers.values()][0].ms,45000);a.dispose();assert.equal(timers.size,0);
 }
 for(const src of ['/api/media/fixture/content','/api/media/fixture/display-preview']){
  a=make({...thumb,src});assert.equal(a.signal,parent.signal);assert.equal(timers.size,0);a.dispose();
 }
 assert.match(source,/fetch\(job.src,\{credentials:'same-origin',signal:attempt.signal/);
 assert.match(source,/if\(attempt.signal.aborted\|\|!blob.size/);
 assert.match(source,/finally\{attempt.dispose\(\);if\(derivativeKey!==null\)inFlightDerivatives.delete\(derivativeKey\);active--;if\(job.priority>=3\)activeOriginals--;schedule\(\);\}/);
 assert.match(source,/job.attempts<6&&job.readyAt<job.deadline&&!job.signal.aborted/);
 console.log('PASS bounded Drime thumbnail attempt and original isolation');
}

// The recovery mode may ask only the existing authenticated derivative route;
// no cache bypass of 401/403, no original or inactive-neighbor escalation.
assert.match(grid,/const recoveringCatalog = localMode === 'offline'/);
assert.match(grid,/const proof=drimeThumbnailProof\(item,authenticatedItem,localMode\)/);
assert.match(grid,/useHd\?hdProof:proof, recoveringCatalog, useHd\?undefined:authenticatedItem, item/);
assert.match(viewer,/recoveringCatalog && isActive && navigator.onLine !== false/);
assert.match(queue,/headers:\{\.\.\.\(job.networkOnly\?\{'x-hn-offline-sync':'1'\}:revalidate\?\{'x-hn-drime-revalidate':'1'\}:\{\}\),\.\.\.\(job.snapshotHint\?\{'x-hn-drime-snapshot':job.snapshotHint\}:\{\}\)\}/);
assert.match(grid,/const candidateSrc=repairKey\?undefined:normalCandidateSrc/);
assert.match(grid,/const repairKey=canReadDirect && normalCandidateSrc===remoteSrc/);
assert.match(grid,/const srcBase = repairKey \? \(repaired\?\.id===identity\?repaired.url:undefined\)/);
const repair=readFileSync('src/services/drime-grid-recovery.ts','utf8');
assert.match(repair,/if \(hint && result.missing\) result=await checkThumbnail\(url\+'&retry=vendor',signal,progress\)/);
assert.match(repair,/if \(!result.missing\) return result;/);
assert.doesNotMatch(repair,/retainDecodedDrimeThumbnail|offerVerifiedDrimeThumbnail|readLocalPhoto/);
assert.match(repair,/key:'grid:'\+key/);
assert.match(viewer,/recoveringCatalog, authenticatedItem, item\)/);
assert.match(queue,/const authorized=memoryKey&&!networkOnly\?/);
assert.match(queue,/job.networkOnly&&!isDirectSource\(job.src\)&&response.status===503/);
assert.match(queue,/j.networkOnly&&!isDirectSource\(j.src\)&&Date.now\(\)<recoveryPauseUntil/);
assert.match(viewer,/queueOriginal && isActive && loadOriginal && canRequestOriginal/);
assert.match(viewer,/const canRequestOriginal=canOpenDirect\|\|\(localMode!=='pending'&&\(isDrime\?navigator.onLine!==false:localMode!=='offline'&&!offlineMode\)\)/);
assert.match(viewer,/\{\(\(isActive && requestOriginalNow && canRequestOriginal\) \|\| retainDecodedOriginal\) && \(/);
assert.match(viewer,/retainDecodedOriginal=!!continuity&&retainedOriginal\?\.proof===continuity&&retainedOriginal.src===originalUrl&&decodedOriginal===originalUrl/);
 assert.match(viewer,/const requestOriginalNow=loadOriginal\|\|directPrimary/);
 const immediate=new Function('isDrime','isActive','canRequestOriginal','originalUrl','item','return '+viewer.match(/const directPrimary=(.*);/)[1]);
 assert.equal(immediate(true,true,true,'/content?drimeId=1',{}),true);
 assert.equal(immediate(false,true,true,'/content?drimeId=1',{}),false);
 assert.equal(immediate(true,false,true,'/content?drimeId=1',{}),false);
 assert.equal(immediate(true,true,false,'/content?drimeId=1',{}),false);
 assert.equal(immediate(true,true,true,'/content?drimeId=1',{drimeThumbnail:{}}),false);
console.log('PASS local preview recovery and bounded authenticated Drime fallback contract');

// Exercise the actual selection predicate independently of the browser clock.
{
 const source=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 const start=source.indexOf('function mayProbeCachedDerivative('),end=source.indexOf('// Another tile/slide',start);
 assert.ok(start>=0&&end>start);
 const predicate=new Function(source.slice(start,end).replace("job:Pick<Job,'memoryProof'|'attempts'|'priority'|'networkOnly'|'localDeferred'>):boolean",'job)')+';return mayProbeCachedDerivative;')();
 const job={memoryProof:{key:'verified',size:4},attempts:0,priority:2,networkOnly:false};
 assert.equal(predicate(job),true);
 for(const change of [{memoryProof:null},{attempts:1},{priority:3},{networkOnly:true}])assert.equal(predicate({...job,...change}),false);
 assert.equal(predicate({...job,attempts:1,localDeferred:true}),true);
 assert.equal(predicate({...job,attempts:1,localDeferred:true,networkOnly:true}),false);
 assert.equal(predicate({...job,attempts:1,localDeferred:true,priority:3}),false);
 assert.match(source,/const fastJob=mayProbeCachedDerivative\(job\)/);
 assert.doesNotMatch(source,/fastPauseUntil/);
 assert.match(source,/return active<\(interval<=500\?3:2\)\?Math.max\(catalogReadyAt\(j\),due\):Infinity/);
 assert.match(source,/if\(mayProbeCachedDerivative\(j\)\)return Math.max\(catalogReadyAt\(j\),j.attempts>0\?cooldownUntil:0\)/);
 assert.match(source,/job.readyAt=\(local\?Date.now\(\)\+wait:Math.max\(cooldownUntil,Date.now\(\)\+wait\)\)/);
 assert.match(source,/if\(active>=6\|\|!queue.length\)return/);
 console.log('PASS cached derivative first probe independent of provider cooldown, ordinary pacing retained');
}


// Run the actual opportunistic retention scheduler with a fake clock and
// controlled existing writer. No IndexedDB, provider, or real cache activity.
{
 const source=readFileSync('src/features/offline/thumbnail-retention-queue.ts','utf8');
 const js=stripTypeScriptTypes(source.replace(/export (async function|function|const|type) /g,'$1 '),{mode:'strip'});
 const factory=new Function('setTimeout','clearTimeout','performance',js+';return createThumbnailRetentionQueue;');
 const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
 function fixture(fails,gate=Promise.resolve()){
  const timers=[],calls=[];let epoch=0,now=0,nextId=0;
  const api=factory((fn,ms)=>{assert.ok(ms>=0&&ms<=30000);const id=++nextId;timers.push({fn,id,due:now+ms});return id;},id=>{const index=timers.findIndex(t=>t.id===id);if(index>=0)timers.splice(index,1);},{now:()=>now})(()=>epoch,async(batch,retry)=>{
    await gate;
    const live=batch.filter(x=>x.epoch===epoch&&x.current());
    if(live.length)calls.push(live.map(x=>x.item.key));
    if(fails(calls.length))for(const x of live)retry(x);
    return 0;
  });
  const blob=new Blob(['JPEG'],{type:'image/jpeg'});
  return {timers,calls,add:(key,current=()=>true,google=false)=>api.offer(key,{item:{key},blob,current,epoch,...(google?{googleProof:key}:{})}),revoke:()=>epoch++,async tick(){const timer=timers.shift();if(timer){now=timer.due;timer.fn();}await settle();}};
 }
 let f=fixture(n=>n<5);f.add('a');f.add('a');assert.equal(f.timers.length,1);
 for(let i=0;i<5;i++)await f.tick();assert.deepEqual(f.calls,Array(5).fill(['a']));assert.equal(f.timers.length,0);
 f=fixture(n=>n===1);f.add('a');await f.tick();f.add('new');await f.tick();assert.deepEqual(f.calls,[['a'],['new']],'fresh thumbnails must not wait behind backoff');await f.tick();assert.deepEqual(f.calls,[['a'],['new'],['a']]);assert.equal(f.timers.length,0);
 f=fixture(()=>false);f.add('a');await f.tick();assert.equal(f.calls.length,1);assert.equal(f.timers.length,0);
 f=fixture(()=>true);let authorized=true;f.add('a',()=>authorized);authorized=false;await f.tick();assert.equal(f.calls.length,0);
 f=fixture(()=>true);f.add('a');f.revoke();await f.tick();assert.equal(f.calls.length,0);
 f=fixture(()=>false);for(let i=0;i<30;i++)f.add(String(i));await f.tick();await f.tick();assert.deepEqual(f.calls.map(x=>x.length),[16,14]);assert.equal(f.timers.length,0);
 f=fixture(()=>false);for(let i=0;i<750;i++){f.add('d'+i);f.add('g'+i,()=>true,true);}
 while(f.timers.length)await f.tick();assert.equal(f.calls.flat().length,1500);assert.equal(new Set(f.calls.flat()).size,1500);assert.ok(f.calls.every(batch=>batch.length<=16));
 let release;let writer=new Promise(resolve=>{release=resolve;});
 f=fixture(()=>false,writer);f.add('a');await f.tick();assert.equal(f.calls.length,0);assert.equal(f.timers.length,0);
 f.add('b');assert.equal(f.timers.length,0,'one wait while local writer is busy');
 release();await settle();assert.equal(f.timers.length,1);await f.tick();assert.deepEqual(f.calls,[['a'],['b']]);
 writer=new Promise(resolve=>{release=resolve;});f=fixture(()=>false,writer);f.add('revoked');await f.tick();f.revoke();release();await settle();assert.equal(f.calls.length,0);assert.equal(f.timers.length,0);
 const engine=readFileSync('src/features/offline/engine.ts','utf8');
 assert.match(engine,/if \(writes && !onRetry\) \{ onBusy\?\.\(\); return 0; \}/);
 assert.match(engine,/if\(onRetry\)return serializeOfflineWrite\(retain\)/);
 assert.match(engine,/if\(lock\)return retain\(\);onBusy\?\.\(\);return 0;/);
 assert.match(engine,/if \(!settings.enabled\) return 0;/);
 console.log('PASS bounded Drime local retention retries, deduplication, revocation and queue capacity');
}


// The actual queued lookup must reuse only a matching, current derivative.
// This test uses no browser or network and the same function as runtime.
{
 const source=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 const start=source.indexOf('function queuedDerivativeBlob('),end=source.indexOf('function schedule()',start);
 assert.ok(start>=0&&end>start);
 const blob=new Blob(['JPEG'],{type:'image/jpeg'});
 let reads=0;
 const memory={generation:7,get:proof=>{reads++;return proof.key==='verified'?blob:null;}};
 const reuse=new Function('memory',stripTypeScriptTypes(source.slice(start,end),{mode:'strip'})+';return queuedDerivativeBlob;')(memory);
 const controller=new AbortController();
 const job={networkOnly:false,priority:2,memoryProof:{key:'verified',size:4},signal:controller.signal,generation:7,maxBytes:128};
 assert.equal(reuse(job),blob);assert.equal(reads,1);
 for(const change of [{networkOnly:true},{priority:3},{memoryProof:null},{generation:6},{signal:AbortSignal.abort()}])assert.equal(reuse({...job,...change}),null);
 assert.equal(reads,1);
 assert.equal(reuse({...job,memoryProof:{key:'other',size:4}}),null);
 assert.equal(reuse({...job,maxBytes:3}),null);
 memory.generation++;assert.equal(reuse(job),null);assert.equal(reads,3);
 const drain=source.slice(source.indexOf('function schedule()'),source.indexOf('const now=Date.now();',source.indexOf('function schedule()')));
 assert.match(drain,/queue\.splice\(i,1\);\s*if\(job.retainItem\)offerVerifiedDrimeThumbnail/);
 assert.match(drain,/recordParity\('drime','drime-body','local',0\)/);
 assert.ok(drain.indexOf('queuedDerivativeBlob(job)')<drain.indexOf('if(active>=6||!queue.length)return;'));
 console.log('PASS queued verified derivative reuse before network admission and revocation isolation');
}


// Marked catalog 503 recovery shares a pause and preserves the existing
// provider admission, hard deadline, authorization and original isolation.
{
 const source=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 const start=source.indexOf('function isDirectSource('),end=source.indexOf('function schedule()',start);
 assert.ok(start>=0&&end>start);
 const js=stripTypeScriptTypes(source.slice(start,end),{mode:'strip'});
 const fixture=new Function('let catalogPauseUntil=0;'+js+';return {retry:catalogRetryAt,ready:catalogReadyAt,setPause:v=>catalogPauseUntil=v};')();
 const now=100000;
 const job={src:'/api/media/drime%3Afixture/thumbnail?v=1',priority:0,networkOnly:false,signal:new AbortController().signal,generation:7,catalogRetries:0,attempts:0,deadline:now+180000,readyAt:now};
 assert.equal(fixture.retry(job,now,0,7),now+60000);
 assert.equal(fixture.retry(job,now,0,7,2000),now+2000);
 assert.equal(fixture.retry(job,now,now+65000,7),now+65000);
 assert.equal(fixture.retry({...job,src:'/api/media/drime%3Afixture/preview?v=1',priority:2},now,0,7),now+60000);
 assert.equal(fixture.retry({...job,src:'/api/media/drime%3Afixture/display',priority:2},now,0,7),now+60000);
 for(const change of [{networkOnly:true},{priority:3},{src:'/api/media/drime%3Afixture/content'},{catalogRetries:1},{attempts:5},{generation:6},{deadline:now+60000},{signal:AbortSignal.abort()}])
   assert.equal(fixture.retry({...job,...change},now,0,7),null);
 fixture.setPause(now+60000);
 assert.equal(fixture.ready(job),now+60000);
 assert.equal(fixture.ready({...job,readyAt:now+65000}),now+65000);
 assert.equal(fixture.ready({...job,priority:3}),now);
 assert.equal(fixture.ready({...job,networkOnly:true}),now);
 assert.equal(fixture.ready({...job,src:job.src+'&drimeId=9'}),now);
 assert.equal(fixture.retry({...job,src:job.src+'&drimeId=9'},now,0,7),null);
 assert.match(source,/response.status===503&&response.headers.get\('x-hn-drime-recovery-miss'\)==='1'&&isOnlineCatalogDerivative\(job\)/);
 assert.match(source,/catalogPauseUntil=Math.max\(catalogPauseUntil,now\+60000\)/);
 assert.match(source,/job.catalogRetries\+\+;job.attempts\+\+;job.readyAt=retryAt/);
 assert.match(source,/else job.finish\(\{url:null,status:'limited',httpStatus:503,catalogUnavailable:true\}\)/);
 assert.match(source,/j.signal.aborted\|\|j.generation!==memory.generation\|\|Date.now\(\)>=j.deadline/);
 assert.match(source,/queue.filter\(j=>eligibleAt\(j\)<=now\)/);
 assert.ok(source.indexOf('queuedDerivativeBlob(job)')<source.indexOf('const available=queue.filter'));
 console.log('PASS shared marked 503 recovery, one retry, no original or offline recovery escalation');
}


// An undecodable warm thumbnail must not poison the entire session. Evict
// only the precise blob that failed, never a replacement or other identity.
{
 const source=readFileSync('src/services/drime-thumbnail-memory.ts','utf8');
 const start=source.indexOf('export class DrimeSessionThumbnailMemory'),end=source.indexOf('export const drimeSessionThumbnailMemory',start);
 assert.ok(start>=0&&end>start);
 const js=stripTypeScriptTypes(source.slice(start,end).replace('export class','class'),{mode:'transform'});
 const Memory=new Function(js+';return DrimeSessionThumbnailMemory;')();
 const memory=new Memory(8,2,180000);
 const a={key:'a',size:4},b={key:'b',size:4},c={key:'c',size:4};
 const first=new Blob(['JPEG'],{type:'image/jpeg'}),replacement=new Blob(['NEXT'],{type:'image/jpeg'});
 memory.put(a,first,0,1);memory.put(b,first,0,1);
 memory.discard(a,first,0);assert.equal(memory.get(a,2),null);assert.equal(memory.get(b,2),first);
 memory.put(a,replacement,0,2);memory.discard(a,first,0);assert.equal(memory.get(a,3),replacement);
 memory.discard(a,replacement,1);assert.equal(memory.get(a,3),replacement);
 memory.discard(a,replacement,0);memory.put(c,first,0,3);assert.equal(memory.get(b,4),first);assert.equal(memory.get(c,4),first);
 memory.clear();memory.put(a,first,1,5);memory.discard(a,first,0);assert.equal(memory.get(a,6),first);
 const grid=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
 const startError=grid.indexOf('if (isDrime && proof && sessionThumb && src === sessionUrl)');
 assert.ok(startError>=0);
 const endError=grid.indexOf("if (src?.startsWith('blob:') && src === localUrl)",startError);
 assert.ok(endError>startError);
 const branch=grid.slice(startError,endError);
 const calls=[];const run=new Function('isDrime','proof','sessionThumb','src','sessionUrl','discardSessionThumb',branch);
 run(true,a,{blob:first,generation:1},'blob:failed','blob:failed',()=>calls.push('discard'));
 assert.deepEqual(calls,['discard']);
 run(true,a,{blob:first,generation:1},'blob:other','blob:failed',()=>assert.fail('wrong source'));
 assert.ok(!branch.includes('setUseOriginal'));
 console.log('PASS exact failed session thumbnail discard and existing gallery fallback');
}


{
 const queueSource=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 const viewerSource=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 assert.match(queueSource,/\[408,500,502,503,504\].includes\(response.status\)&&\(isOnlineCatalogDerivative\(job\)\|\|isDirectSource\(job.src\)&&job.priority<3\)/);
 assert.match(queueSource,/job.catalogRetries===1&&job.attempts<6&&job.readyAt<job.deadline/);
 assert.match(queueSource,/httpStatus:j.lastHttpStatus/);
 assert.match(viewerSource,/const remoteAccessDenied=drimeRemote.httpStatus===401\|\|drimeRemote.httpStatus===403/);
 assert.match(viewerSource,/\(!displayFailed&&!recoveringCatalog&&drimeRemote.status!=='limited'&&drimeRemote.status!=='error'\) \|\| remoteAccessDenied/);
 assert.match(viewerSource,/const readMessage=readFailure.upstreamStatus/);
 assert.match(viewerSource,/<CloudExplanation message=\{readMessage\}/);
}


// Identical Drime preview can be prepared with existing verified JPEG bytes.
// No network and no bypass of receipt, original identity or SHA.
{
 const source=readFileSync('src/features/offline/engine.ts','utf8');
 const start=source.indexOf('function drimeCopyIdentity('),end=source.indexOf('/** Google retention proof',start);
 assert.ok(start>=0&&end>start);
 const js=stripTypeScriptTypes(source.slice(start,end).replace('export async function reusableDrimeOfflinePreview','async function reusableDrimeOfflinePreview'),{mode:'strip'});
 const validation=stripTypeScriptTypes(readFileSync('src/features/offline/photo-source-validation.ts','utf8').replaceAll('export async function','async function'),{mode:'strip'});
 const verify=new Function(validation+';return verifiedPreparedPhotoResponse;')();
 const reuse=new Function('versionFor','isPreparedOfflineReceipt','verifiedPreparedPhotoResponse',js+';return reusableDrimeOfflinePreview;')(item=>item.uploadedAt,(_item,kind,receipt,urls)=>kind==='thumbnail'&&receipt.version===_item.uploadedAt&&urls.has(receipt.url),verify);
 const bytes=new Uint8Array([255,216,1,2,255,217]);
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 const item={key:'drime:fixture',accountId:'drime:primary',storageProvider:'drime',mimeType:'image/jpeg',remoteId:'9',remoteHash:'hash',size:100,uploadedAt:'1',drimeThumbnail:{remoteId:'10',remoteHash:'thumb',size:bytes.length,sha256:sha}};
 const receipt={url:'/thumbnail',version:'1',bytes:bytes.length};
 const urls=new Set([receipt.url]);
 let reads=0;
 const cache={match:async()=>{reads++;return new Response(bytes,{headers:{'content-type':'image/jpeg'}});}};
 assert.deepEqual(new Uint8Array(await (await reuse(item,receipt,urls,cache,'https://example.test')).arrayBuffer()),bytes);
 for(const change of [{accountId:'drive:other'},{storageProvider:'google'},{trashedAt:'now'},{driveTrashed:true},{drimeThumbnail:undefined}]){
  assert.equal(await reuse({...item,...change},receipt,urls,cache,'https://example.test'),null);
 }
 assert.equal(await reuse(item,{...receipt,version:'old'},urls,cache,'https://example.test'),null);
 assert.equal(await reuse(item,receipt,new Set(),cache,'https://example.test'),null);
 assert.equal(reads,1);
 assert.equal(await reuse({...item,drimeThumbnail:{...item.drimeThumbnail,sha256:'b'.repeat(64)}},receipt,urls,cache,'https://example.test'),null);
 assert.equal(await reuse(item,receipt,urls,{match:async()=>new Response('bad')},'https://example.test'),null);
 assert.match(source,/const reused=prepared \|\| \(source.preferDisplay\?null:await reuseSmall\(\)\)/);
 assert.match(source,/let response=reused\|\|native\|\|await fetchSource\(source\)/);
 assert.match(source,/const fetchSource=\(input:OfflinePhotoSource\)=>fetch\(input.url,/);
 assert.match(source,/response.status===404&&source.preferDisplay&&source.fallback/);
 assert.match(source,/source=source.fallback;\s*response=await reuseSmall\(\)\|\|await fetchSource\(source\)/);
 assert.match(source,/if\(!await verifyOfflinePhotoSource\(blob,source.expected\)\)throw Error\('offline_drime_digest_mismatch'\)/);
 console.log('PASS existing Drime offline JPEG reuse avoids identical preview download; corrupt or stale receipt falls back');
}


{
 const grid=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
 assert.match(grid,/const hdProof=isDrime&&!isVideo\?drimeDisplayProof\(item,authenticatedItem,localMode\):null/);
 assert.match(grid,/if\(drimeRemote.httpStatus!==404\|\|!fallbackKey\)return/);
 assert.match(grid,/if\(useHd\)setUnavailableHd\(fallbackKey\)/);
 assert.match(grid,/else if\(unavailableHd!==fallbackKey\)setHdFallback\(fallbackKey\)/);
 assert.match(grid,/const displayBase=mediaSourceUrl\(item,'display',navigator.onLine!==false\)/);
 assert.match(grid,/const remoteSrc = useHd\s*\? \x60\$\{displayBase\}/);
 assert.match(grid,/useHd\?hdProof:proof, recoveringCatalog, useHd\?undefined:authenticatedItem, item/);
 assert.match(grid,/retainDecodedDrimeThumbnail\(authenticatedItem,sessionThumb.blob,generation\)/);
 const source=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 assert.match(source,/\(thumbnail\|preview\|display\)/);
}


// Failed catalog refresh must not discard an already authenticated view.
// Cold startup and real offline retain their existing protected fallback.
{
 const app=readAppImplementation();
 const start=app.indexOf('    const restoreOfflineView = async'),end=app.indexOf('    // Pause expensive reads',start);
 const source=app.slice(start,end);
 assert.ok(start>=0&&end>start);
 assert.match(source,/if \(!isLatestRead\(\)\) return;/);
 assert.match(source,/if \(navigator.onLine && confirmedOnlineCatalogRef.current\) return;/);
 assert.ok(source.indexOf('confirmedOnlineCatalogRef.current) return;')<source.indexOf('loadOfflineCatalog<'));
 assert.match(source,/confirmedOnlineCatalogRef.current=false;\s*setOnlineCatalogVerified\(null\);/);
 const refusal=app.slice(app.indexOf('if (bootstrapResponse?.status === 401'),app.indexOf('if (bootstrapResponse && !bootstrapResponse.ok'));
 assert.match(refusal,/confirmedOnlineCatalogRef.current=false;\s*setOnlineCatalogVerified\(null\)/);
 const unchanged=app.slice(app.indexOf('if (bootstrapResponse?.status === 304 && verifiedLocalCatalog)'),app.indexOf('if (bootstrapResponse?.status === 401'));
 assert.match(unchanged,/confirmedOnlineCatalogRef.current=true/);
 assert.doesNotMatch(unchanged,/clearThumbnailManifest/);
 assert.match(app,/if \(!response.ok\) throw Error\('logout_failed'\);\s*confirmedOnlineCatalogRef.current=false/);
 console.log('PASS transient catalog error preserves live view; explicit denial and logout revoke access');
}

// A visible gallery tile and viewer share an in-flight immutable derivative.
{
 const source=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 const start=source.indexOf('function inFlightDerivativeKey('),end=source.indexOf('function schedule()',start);
 assert.ok(start>=0&&end>start);
 const memory={generation:7},inFlightDerivatives=new Set();
 const api=new Function('memory','inFlightDerivatives',stripTypeScriptTypes(source.slice(start,end),{mode:'strip'})+';return {key:inFlightDerivativeKey,has:hasInFlightDerivative};')(memory,inFlightDerivatives);
 const job={priority:0,networkOnly:false,generation:7,memoryProof:{key:'verified',size:4}};
 inFlightDerivatives.add(api.key(job));
 assert.equal(api.has({...job,priority:2}),true);
 for(const change of [{priority:3},{networkOnly:true},{generation:6},{memoryProof:null},{memoryProof:{key:'other',size:4}},{memoryProof:{key:'verified',size:5}}])assert.equal(api.has({...job,...change}),false);
 assert.match(source,/if\(hasInFlightDerivative\(j\)\|\|active>=5\)return Infinity/);
 assert.match(source,/Math.min\(eligibleAt\(j\),j.deadline\)/);
 assert.match(source,/const job=available\[0\]/);
 assert.match(source,/inFlightDerivatives.delete\(derivativeKey\)/);
 const temporary=source.slice(source.indexOf('if([408,500,502,503,504]'),source.indexOf('if(response.status===429)'));
 assert.ok(temporary.length>0);assert.doesNotMatch(temporary,/cooldownUntil\s*=/);
 assert.match(temporary,/job.readyAt=Date.now\(\)\+wait/);
 console.log('PASS Drime in-flight derivative sharing and per-image temporary failure isolation');
}

// The warm Drime viewer uses its live verified JPEG instead of duplicate local reads.
{
 const source=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 assert.match(source,/if \(!prepareLocal \|\| !canReadLocal \|\| \(isDrime && sessionUrl\)\) return;/);
 const mem=readFileSync('src/services/drime-thumbnail-memory.ts','utf8');
 assert.match(mem,/maxBytes=32\*1024\*1024,private readonly maxEntries=1024,private readonly displayTtl=60\*60_000/);
 assert.match(mem,/proof\.key\.startsWith\('display:'\)\?\{expires:now\+this\.displayTtl\}:\{\}/,'only HD retains age expiry; thumbnail entries do not expire');
 assert.match(mem,/e\.expires!==undefined&&e\.expires<=now/);
 assert.match(mem,/while\(this\.bytes>this\.maxBytes\|\|this\.entries\.size>this\.maxEntries\)/);
 console.log('PASS Drime warm viewer avoids redundant local reads and retains bounded session bytes');
}

// Reuse the verified local thumbnail in the Drime viewer and release only
// the exact failed session blob. Google retains the existing preview path.
{
 const source=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 assert.match(source,/const drimeLocalThumb=isDrime&&canReadLocal&&localThumbnail\?\.identity===previewIdentity/);
 assert.match(source,/localUrl \|\| drimeLocalThumb \|\| \(localUrl === undefined \? undefined : remotePreview\)/);
 assert.match(source,/useDrimeSessionImage\(verifiedDerivative,isDrime&&prepareLocal&&!offlineMode\)/);
 assert.match(readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8'),/memory.discard\(proof,session.blob,session.generation\)/);
 assert.match(source,/if\(isDrime&&previewSrc&&previewSrc===sessionUrl\)/);
 assert.match(source,/else if\(isDrime&&previewSrc&&previewSrc===drimeLocalThumb\)/);
 console.log('PASS Drime exact local preview reuse and failed-session decode recovery');
}

{
 const q=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 const worker=readWorkerImplementation();
 assert.match(q,/if\(!scoped\)catalogPauseUntil=Math.max\(catalogPauseUntil,now\+60000\)/);
 assert.match(q,/catalogRetryAt\(job,now,catalogPauseUntil,memory.generation,scoped\?2000:60000\)/);
 assert.equal((worker.match(/return drimeCatalogUnavailableResponse\(result\)/g)||[]).length,3);
 console.log('PASS item-only catalog retry keeps unrelated thumbnails moving; quota guard unchanged');
}

{
 const owner=readWorkerImplementation();
 const start=owner.indexOf('private async readDrimeDerivative('),end=owner.indexOf('async admitDrimeRead(',start);
 const block=owner.slice(start,end);
 assert.equal((block.match(/this.drimeReadAdmission.admit\('thumbnail'\)/g)||[]).length,1);
 assert.equal((block.match(/this.drimeThumbnailMemory.read\(/g)||[]).length,1);
 assert.match(block,/return this.readDrimeDerivative\(media,false\)/);
 assert.match(block,/return this.readDrimeDerivative\(media,true\)/);
 console.log('PASS one Drime derivative admission owner, one catalog failure response');
}

// Execute the actual online viewer receipt branch. A verified Drime image
// needs one local receipt on a hit, two only on a miss. Google/offline keep
// both independent layers.
{
 const source=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const start=source.indexOf('    if (!prepareLocal || !canReadLocal || (isDrime && sessionUrl)) return;');
 const end=source.indexOf('  }, [previewIdentity, canReadLocal, prepareLocal, readLocalPhoto,isDrime,localMode,sessionUrl,canRecoverDirect]);',start);
 assert.ok(start>=0&&end>start);
 const js=stripTypeScriptTypes('function effect(){\n'+source.slice(start,end)+'\n}',{mode:'strip'});
 const execute=new Function('prepareLocal','canReadLocal','isDrime','sessionUrl','localMode','verifiedDerivative','window','DRIME_LOCAL_READ_GRACE_MS','readLocalPhoto','setLocalPreview','setLocalThumbnail','previewIdentity','isActive','recordCloudActivity','URL','canRecoverDirect',js+';return effect();');
 const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
 const run=async(drime,mode,proof,thumb,canRecoverDirect=false)=>{
  const calls=[],preview=[],thumbnail=[],revoked=[];
  const cleanup=execute(true,true,drime,undefined,mode,proof,{setTimeout(fn,ms){assert.equal(ms,250);return 1;},clearTimeout(){}},250,kind=>{calls.push(kind);return Promise.resolve(kind==='thumbnail'?thumb:{status:'hit',url:'blob:preview'});},x=>preview.push(x),x=>thumbnail.push(x),'identity',true,()=>{},{revokeObjectURL:x=>revoked.push(x)},canRecoverDirect);
  await settle();cleanup();return {calls,preview,thumbnail,revoked};
 };
 const hit={status:'hit',url:'blob:thumb'};
 let r=await run(true,'online',{key:'verified',size:4},hit);
 assert.deepEqual(r.calls,['thumbnail']);assert.deepEqual(r.preview,[{identity:'identity',url:'blob:thumb'}]);assert.deepEqual(r.thumbnail,[]);assert.deepEqual(r.revoked,['blob:thumb']);
 r=await run(true,'online',{key:'verified',size:4},{status:'miss'});assert.deepEqual(r.calls,['thumbnail','preview']);assert.equal(r.preview[0].url,'blob:preview');
 for(const [drime,mode,proof] of [[false,'online',null],[true,'offline',null],[true,'online',null]]){
  r=await run(drime,mode,proof,hit);assert.deepEqual(r.calls,['preview','thumbnail']);assert.equal(r.preview[0].url,'blob:preview');assert.equal(r.thumbnail[0].url,'blob:thumb');
 }
 const memory=readFileSync('src/services/drime-thumbnail-memory.ts','utf8');assert.match(memory,/DRIME_LOCAL_READ_GRACE_MS=250/);
 assert.match(grid,/\}, DRIME_LOCAL_READ_GRACE_MS\);/);assert.match(source,/\},DRIME_LOCAL_READ_GRACE_MS\):undefined/);
 console.log('PASS one verified Drime viewer receipt, bounded shared online grace, Google/offline unchanged');
}

{
 const source=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 const start=source.indexOf('const eligibleAt=(j:Job):number=>{'),end=source.indexOf('  const available=',start);
 assert.ok(start>=0&&end>start);
 const js=stripTypeScriptTypes(source.slice(start,end),{mode:'strip'});
 const eligibility=new Function('hasInFlightDerivative','active','activeOriginals','mayProbeCachedDerivative','catalogReadyAt','cooldownUntil','interval','due',js+';return eligibleAt;');
 const probe=j=>!!j.memoryProof&&!j.networkOnly&&(j.attempts===0||j.localDeferred===true)&&j.priority<3;
 const make=(active,cooldown,due,originals=0)=>eligibility(j=>!!j.inFlight,active,originals,probe,j=>j.readyAt,cooldown,750,due);
 const base={memoryProof:{key:'verified',size:4},priority:2,attempts:0,readyAt:1000,networkOnly:false};
 assert.equal(make(0,5000,6000)(base),1000);
 assert.equal(make(0,5000,6000)({...base,attempts:1,localDeferred:true}),5000);
 assert.equal(make(0,0,6000)({...base,attempts:1,localDeferred:true}),1000);
 assert.equal(make(0,5000,6000)({...base,attempts:1,localDeferred:false}),6000);
 assert.equal(make(5,0,0)({...base,priority:0}),Infinity);
 assert.equal(make(5,0,0)({...base,priority:2}),Infinity);
 assert.equal(make(0,0,0)({...base,inFlight:true}),Infinity);
 assert.equal(make(2,0,9000)({...base,priority:3}),1000);
 assert.equal(make(5,0,9000)({...base,priority:3}),1000);
 assert.equal(make(2,0,0,1)({...base,priority:3}),Infinity);
 assert.equal(make(2,5000,0)({...base,priority:3}),5000);
 console.log('PASS shared scheduling eligibility, local-only retry fast edge, real cooldown and original guard');
}

{
 const source=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 const start=source.indexOf('export function useDrimeSessionImage('),end=source.indexOf('type Result =',start);
 assert.ok(start>=0&&end>start);
 const js=stripTypeScriptTypes(source.slice(start,end).replace('export function','function'),{mode:'strip'});
 const blob=new Blob(['JPEG'],{type:'image/jpeg'});let entry=null,cleanup,reads=0,discards=0,revokes=0;
 const memory={generation:7,get(p){reads++;assert.equal(p.key,'id');return blob;},discard(p,b,g){assert.equal(p.key,'id');assert.equal(b,blob);assert.equal(g,7);discards++;}};
 const get=new Function('useState','useLayoutEffect','memory','URL',js+';return useDrimeSessionImage;')(()=>[entry,v=>entry=v],fn=>{cleanup=fn();},memory,{createObjectURL:()=> 'blob:test',revokeObjectURL:url=>{assert.equal(url,'blob:test');revokes++;}});
 const proof={key:'id',size:4};
 get(proof,true);assert.equal(reads,1);const release=cleanup;
 const session=get(proof,true);assert.equal(session.url,'blob:test');session.discard();assert.equal(discards,1);assert.equal(entry,null);
 release();assert.equal(revokes,1);
 get(proof,false);assert.equal(reads,2);assert.equal(entry,null);
 console.log('PASS shared cache-first object URL ownership and exact discard');
}

{
 const q=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 assert.match(q,/const revalidate=!!job.memoryProof&&!job.networkOnly&&job.priority<3/);
 assert.match(q,/cache:revalidate\?'no-cache':'no-store'/);
 assert.match(q,/const requestSrc=authorized\?src.replace/);
 assert.match(q,/A transient network\/timeout failure is not a missing derivative/);
 assert.match(q,/navigator.onLine!==false\)\{job.enqueuedAt=performance.now\(\);queue.push\(job\);\}/);
 console.log('PASS verified HTTP cache request isolation, canonical small derivative route and bounded network retry');
}

{
 const source=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 const start=source.indexOf('      if(job.signal.aborted||job.generation!==memory.generation){');
 const end=source.indexOf('      if(job.networkOnly&&!isDirectSource(job.src)&&response.status===503)',start);
 assert.ok(start>=0&&end>start);
 const run=new Function('job','memory','response','return (async()=>{'+source.slice(start,end)+';return true;})()');
 let cancelled=0;const results=[];
 const job={signal:{aborted:false},generation:1,finish:r=>results.push(r)};
 const response={body:{cancel:async()=>{cancelled++;}}};
 assert.equal(await run(job,{generation:2},response),undefined);assert.equal(cancelled,1);assert.deepEqual(results,[{url:null,status:'idle'}]);
 assert.equal(await run(job,{generation:1},response),true);assert.equal(cancelled,1);
 assert.match(source,/if\(job.generation!==memory.generation\)\{job.finish\(\{url:null,status:'idle'\}\);return;\}/);
 assert.match(source,/if\(controller.signal.aborted\|\|generation!==memory.generation\)\{if\(value.url\)URL.revokeObjectURL\(value.url\);return;\}/);
 console.log('PASS stale session queued and in-flight Drime reads never publish after invalidation');
}

{
 const source=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
 const start=source.indexOf('    if (isDrime) {\n      // Network JPEG decoding');
 const end=source.indexOf("    if (localMode === 'pending' || localMode === 'offline' || navigator.onLine === false) return;",start);
 assert.ok(start>=0&&end>start);
 const run=new Function('isDrime','src','drimeRemote','localMode','navigator','useHd','fallbackKey','identity','decodeRetry','unavailableHd','canRecoverDirect','canReadDirect','setHdFallback','setDecodeRetry','setUnavailableHd',source.slice(start,end));
 const fixture=(mode='online',hd=false,key='',prior='',online=true,unavailable='',direct=false,confirmed=false)=>{const events=[];run(true,'blob:failed',{url:'blob:failed',discardDecoded:()=>events.push('discard')},mode,{onLine:online},hd,key,'photo',prior,unavailable,direct,confirmed,v=>events.push('hd:'+v),v=>events.push('retry:'+v),v=>events.push('fallback:'+v));return events;};
 assert.deepEqual(fixture('online',false,'hd'),['discard','hd:hd']);
 assert.deepEqual(fixture(),['discard','retry:photo']);
 assert.deepEqual(fixture('online',false,'hd','',true,'hd'),['discard','retry:photo']);
 assert.deepEqual(fixture('online',false,'','photo'),['discard']);
 assert.deepEqual(fixture('online',true,'hd'),['discard','retry:hd']);
 assert.deepEqual(fixture('online',true,'hd','hd'),['discard','fallback:hd']);
 assert.deepEqual(fixture('pending',false,'','',true,'',false,true),['discard','retry:photo']);
 assert.deepEqual(fixture('pending',false,'','',true,'',false,false),['discard']);
 assert.deepEqual(fixture('pending',false,'','',false,'',false,true),['discard']);
 assert.deepEqual(fixture('offline',false,'hd'),['discard']);
 assert.deepEqual(fixture('offline',false,'','',true,'',true),['discard','retry:photo']);
 assert.deepEqual(fixture('offline',false,'hd','',true,'',true),['discard','hd:hd']);
 assert.deepEqual(fixture('offline',false,'','',false,'',true),['discard']);
 assert.deepEqual(fixture('online',false,'hd','',false),['discard']);
 assert.doesNotMatch(source.slice(start,end),/setUseOriginal/);
 assert.match(source,/isDrime && \(priority \|\| nearby \|\| ready\)/);
 const hook=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 assert.match(hook,/if\(proof\)memory.discard\(proof,blob,generation\)/);
 console.log('PASS Drime remote decode recovery: exact discard, verified HD, one retry, no original fanout');
}


// Exercise the actual viewer gate, including Google behavior unchanged.
{
 const expression=viewer.match(/const canRequestOriginal=(.*);/)[1];
 const decide=new Function('localMode','isDrime','navigator','offlineMode','canOpenDirect','return '+expression);
 for(const [mode,drime,online,offline,expected] of [['pending',true,true,true,false],['offline',true,true,true,true],['offline',true,false,true,false],['online',true,true,false,true],['offline',false,true,true,false],['online',false,true,false,true],['online',false,true,true,false]])assert.equal(decide(mode,drime,{onLine:online},offline,false),expected);
 assert.equal(decide('pending',true,{onLine:true},true,true),true);
 console.log('PASS original request gate distinguishes catalog recovery from lack of Internet');
}


// Execute the slow-active-photo effect itself: one bounded independent
// original request, no original for prepared neighbors or visible previews.
{
 const start=viewer.indexOf('  const hasVisiblePixels='),end=viewer.indexOf('  // A neighboring preview',start);
 assert.ok(start>=0&&end>start);
 const source=viewer.slice(start,end);
 const run=new Function('useEffect','window','navigator','isDrime','isActive','canRequestOriginal','remoteAccessDenied','visibleDisplay','visibleHd','originalReady','placeholderSrc','placeholderReady','originalRequestedRef','originalUrl','previewIdentity','recordCloudActivity','setLoadOriginal',source);
 function fixture(changes={}){
  const timer=new Map(),events=[],ref={current:false},network={onLine:true};
  const defaults={isDrime:true,isActive:true,canRequestOriginal:true,remoteAccessDenied:false,visibleDisplay:false,visibleHd:false,originalReady:false,placeholderSrc:undefined,placeholderReady:null,originalUrl:'/api/media/drime%3A1/content?drimeId=1&drimeHash=hash&drimeSize=10'};
  const v={...defaults,...changes};let cleanup;
  run(fn=>{cleanup=fn();},{setTimeout:(fn,ms)=>{assert.equal(ms,1800);timer.set(1,fn);return 1;},clearTimeout:id=>timer.delete(id)},network,v.isDrime,v.isActive,v.canRequestOriginal,v.remoteAccessDenied,v.visibleDisplay,v.visibleHd,v.originalReady,v.placeholderSrc,v.placeholderReady,ref,v.originalUrl,'photo',x=>events.push(x),x=>events.push(x));
  return {timer,events,ref,network,cleanup};
 }
 const a=fixture();assert.equal(a.timer.size,1);const fire=a.timer.get(1);fire();fire();
 assert.deepEqual(a.events,['galleryOriginalOnDemand',true]);
 const b=fixture();b.cleanup();assert.equal(b.timer.size,0);
 const c=fixture();c.network.onLine=false;c.timer.get(1)();assert.deepEqual(c.events,[]);
 for(const changes of [{isDrime:false},{isActive:false},{canRequestOriginal:false},{remoteAccessDenied:true},{visibleDisplay:true},{visibleHd:true},{originalReady:true},{placeholderSrc:'blob:one',placeholderReady:'blob:one'},{originalUrl:'/api/media/legacy/content'}])assert.equal(fixture(changes).timer.size,0);
 console.log('PASS slow active Drime photo uses one independent original, never a neighbor or already visible image');
}


{
 const source=readFileSync('src/hooks/useDrimeRemoteImage.ts','utf8');
 const block=source.slice(source.indexOf('// A transient network/timeout failure'),source.indexOf('finally{attempt.dispose()'));
 assert.match(block,/!job.signal.aborted&&\(isOnlineCatalogDerivative\(job\)\|\|isDirectSource\(job.src\)&&job.priority<3\)/);
 assert.match(block,/job.catalogRetries===1&&job.attempts<6/);
 assert.match(block,/status:'limited',httpStatus:job.lastHttpStatus/);
 assert.doesNotMatch(block,/httpStatus:503/);
 for(const path of ['src/features/gallery/GalleryThumbnail.tsx','src/features/viewer/ViewerPhotoSurface.tsx']){
  const code=readFileSync(path,'utf8');
  assert.match(code,/const canRecoverDirect=isDrime&&localMode==='offline'&&navigator.onLine!==false&&mediaSourceUrl\(item,'(?:thumbnail|preview)'\).includes\('\?drimeId='\)/);
 }
 console.log('PASS connected snapshot timeout bypass, active original slot, direct transient retry without invented HTTP status');
}


{
 const grid=readFileSync('src/features/gallery/GalleryThumbnail.tsx','utf8');
 const expression=grid.match(/const useHd=(.*);/)[1];
 const select=new Function('fallbackKey','unavailableHd','hdFallback','item','return '+expression);
 assert.equal(select('verified','','',{}),true);
 assert.equal(select('verified','verified','verified',{}),false);
 assert.equal(select('','','',{}),false);
 assert.equal(select('verified','','',{drimeThumbnail:{}}),false);
 assert.equal(select('verified','','verified',{drimeThumbnail:{}}),true);
 const start=grid.indexOf('    if(drimeRemote.httpStatus!==404'),end=grid.indexOf('  },[useHd',start);
 const run=new Function('drimeRemote','fallbackKey','useHd','unavailableHd','setUnavailableHd','setHdFallback',grid.slice(start,end));
 const calls=(code,hd,rejected)=>{const results=[];run({httpStatus:code},'verified',hd,rejected,x=>results.push('reject:'+x),x=>results.push('fallback:'+x));return results;};
 assert.deepEqual(calls(404,true,''),['reject:verified']);
 assert.deepEqual(calls(404,false,'verified'),[]);
 assert.deepEqual(calls(404,false,''),['fallback:verified']);
 for(const code of [401,403,429,502,503])assert.deepEqual(calls(code,false,''),[]);
 const viewer=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const ready=new Function('originalSrc','decodedOriginal','return '+viewer.match(/const originalReady=(.*);/)[1]);
 assert.equal(ready('blob:next','blob:previous'),false);
 assert.equal(ready(undefined,'blob:previous'),false);
 assert.equal(ready('blob:next','blob:next'),true);
 assert.match(viewer,/isDrime&&isActive&&!offlineMode&&localMode!=='pending'&&localMode!=='offline'&&authenticatedItem/);
 console.log('PASS historical verified HD selection, finite missing-derivative fallback, exact original readiness');
}


// Execute the actual manifest owner: an ordinary committed catalog change
// must not restart its existing settings read or erase local image receipts.
{
 const source=readFileSync('src/features/offline/thumbnails.ts','utf8');
 const start=source.indexOf('const MANIFEST_LIFETIME_MS'),end=source.indexOf('// Explicit cleanup',start);
 assert.ok(start>=0&&end>start);
 const js=stripTypeScriptTypes(source.slice(start,end).replace(/export function /g,'function '),{mode:'strip'});
 let time=100,settingsReads=0,snapshotReads=0,nativeResets=0;
 const old={data:{items:[photo]},etag:'old'},next={data:{items:[photo,{...photo,key:'new'}]},etag:'next'};
 const api=new Function('Date','browserLocalCachePorts','resetNativePhotoReader',js+';return {read:manifestRead,publish:publishThumbnailManifest,clear:clearThumbnailManifest};')({now:()=>time},{readSettings:async()=>{settingsReads++;return {enabled:true};},readSnapshot:async()=>{snapshotReads++;return old;}},()=>{nativeResets++;});
 assert.deepEqual((await api.read()).snapshot,old);assert.equal(settingsReads,1);assert.equal(snapshotReads,1);
 time=1000;api.publish(next);assert.deepEqual((await api.read()).snapshot,next);assert.equal(settingsReads,1);assert.equal(snapshotReads,1);
 time=12100;await api.read();assert.equal(settingsReads,2,'publication does not extend settings freshness');assert.equal(snapshotReads,2);
 api.clear();await api.read();assert.equal(snapshotReads,3,'explicit security boundary still clears manifest');
 assert.equal(nativeResets,2,'both catalog publication and explicit clear invalidate the Android reader');
 const app=readAppImplementation();const body=app.slice(app.indexOf('      const data = payload as {'),app.indexOf('    // The only failure path is read-only recovery'));
 assert.doesNotMatch(body,/clearThumbnailManifest\(/);assert.match(body,/saveOfflineCatalog\([\s\S]*?\(\) => publishThumbnailManifest/);
 console.log('PASS manifest adoption after committed local catalog, no repeated local reads, security invalidation preserved');
}


// A decoded response may arrive after scrolling the tile out of view. Its
// short handoff remains authorized by the original epoch and memory generation.
{
 const source=readFileSync('src/features/offline/thumbnail-retention-handoff.ts','utf8');
 const js=stripTypeScriptTypes(source.replace(/export (type|function) /g,'$1 '),{mode:'strip'});
 const handlers=new Set(),timers=new Map();let count=0,epoch=0;
 const sw={addEventListener:(_t,handler)=>handlers.add(handler),removeEventListener:(_t,handler)=>handlers.delete(handler)};
 const factory=new Function('navigator','location','setTimeout','clearTimeout',js+';return subscribeRetentionHandoff;')(
  {serviceWorker:sw},{href:'https://example.test/'},(fn,ms)=>{assert.equal(ms,10000);timers.set(++count,fn);return count;},id=>timers.delete(id));
 const memory={generation:2,put(){}},item={key:'poster'},blob=new Blob(['JPEG'],{type:'image/jpeg'}),offered=[];
 const subscribe=()=>factory('/thumbnail',item,memory,'proof',()=>epoch,(_item,data,proof,current)=>{assert.ok(current());offered.push([data,proof]);},()=>{},async()=>true);
 const send=proof=>{for(const handler of [...handlers])handler({data:{type:'hn-google-thumbnail',url:'https://example.test/thumbnail',blob,proof}});};
 let dispose=subscribe();dispose();assert.equal(handlers.size,1);send('bad');assert.equal(offered.length,0);send('proof');assert.equal(offered.length,1);assert.equal(handlers.size,0);assert.equal(timers.size,0);
 dispose=subscribe();dispose();epoch++;send('proof');assert.equal(offered.length,1);for(const expire of [...timers.values()])expire();assert.equal(handlers.size,0);
 console.log('PASS unmount handoff keeps exact proof only; revocation and expiry prevent stale receipt');
}
