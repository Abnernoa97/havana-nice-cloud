import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const source=readFileSync(new URL('../src/features/offline/native-photo-port.ts',import.meta.url),'utf8');
const js=stripTypeScriptTypes(source).replace(/^import.*\n/gm,'').replace(/\bexport\s+/g,'');
const item={accountId:'account',key:'photo',driveModifiedAt:'revision'};
const jpeg=Uint8Array.from([255,216,255,217]);
function fixture(onRequest,fast=true){
  const requests=[];
  const bridge={onmessage:null,postMessage(raw){
    const req=JSON.parse(raw);requests.push(req);
    const send=(reply)=>queueMicrotask(()=>bridge.onmessage?.({data:JSON.stringify({id:req.id,...reply})}));
    onRequest(req,send);
  }};
  const win={HavanaNativePhotos:bridge,HavanaNativeUploads:{
    supportsNativePhotoStreaming:()=>true,supportsFastNativePhotoRead:()=>fast,
  }};
  const read=new Function('window','globalThis',js+'\nreturn readConfirmedNativePhoto;')(win,win);
  return {read,requests};
}
const hit={ok:true,state:'hit',mime:'image/jpeg',bytes:jpeg.length,data:btoa(String.fromCharCode(...jpeg))};
test('definite native thumbnail misses do not enter the stream queue',async()=>{
  const f=fixture((req,send)=>send({ok:true,state:'miss'}));
  assert.equal(await f.read(item,'thumbnail'),undefined);
  assert.deepEqual(f.requests.map(r=>r.op),['photo-small-fast']);
});
test('fast thumbnail hit is delivered even while a preview owns the stream',async()=>{
  let finish;
  const f=fixture((req,send)=>{
    if(req.op==='photo-read-start')finish=send;
    else if(req.kind==='preview')send({ok:true,state:'stream'});
    else send(hit);
  });
  const preview=f.read(item,'preview');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.requests[1].op,'photo-read-start');
  const thumb=await f.read(item,'thumbnail');
  assert.deepEqual(new Uint8Array(await thumb.arrayBuffer()),jpeg);
  assert.deepEqual(f.requests.map(r=>r.op),['photo-small-fast','photo-read-start','photo-small-fast']);
  finish({ok:false});
  assert.equal(await preview,undefined);
});
test('large or unavailable fast path retains exact existing stream check',async()=>{
  const f=fixture((req,send)=>send(req.op==='photo-small-fast'?{ok:true,state:'stream'}:{ok:false}));
  assert.equal(await f.read(item,'thumbnail'),undefined);
  assert.deepEqual(f.requests.map(r=>r.op),['photo-small-fast','photo-read-start']);
});
test('missing full preview also avoids the shared streaming lane',async()=>{
  const f=fixture((req,send)=>send({ok:true,state:'miss'}));
  assert.equal(await f.read(item,'preview'),undefined);
  assert.equal(f.requests[0].kind,'preview');
  assert.deepEqual(f.requests.map(r=>r.op),['photo-small-fast']);
});
test('old APK does not request unsupported fast operation',async()=>{
  const f=fixture((req,send)=>send({ok:false}),false);
  assert.equal(await f.read(item,'thumbnail'),undefined);
  assert.deepEqual(f.requests.map(r=>r.op),['photo-read-start']);
});
test('cancelled thumbnail result cannot be returned or enter a new stream',async()=>{
  let finish;
  const f=fixture((req,send)=>{finish=send;});
  const controller=new AbortController();
  const pending=f.read(item,'thumbnail',{signal:controller.signal});
  await new Promise(resolve=>setImmediate(resolve));
  controller.abort();finish(hit);
  assert.equal(await pending,undefined);
  assert.deepEqual(f.requests.map(r=>r.op),['photo-small-fast']);
});
test('native fast lane is bounded and does not touch shared stream state',()=>{
  const m=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt',import.meta.url),'utf8');
  const lane=m.slice(m.indexOf('if (op == "photo-small-fast")'),m.indexOf('if (op == "original-play-local")'));
  assert.match(lane,/thumbnailExecutor\.execute/);
  assert.doesNotMatch(lane,/closePhotoSessions\(|busy\s*=/);
  assert.match(lane,/NativeOfflineAccess\.nativeReaderProof\(activity\)==proof/);
  assert.match(lane,/if\(current\(\)&&!clearing\)\{[\s\S]*respond\(result\)/);
  assert.match(m,/ArrayBlockingQueue<Runnable>\(32\)/);
});

const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('fast bridge reserves visible slots and caps concurrent requests',async()=>{
  const waiting=[];
  const f=fixture((req,send)=>waiting.push({req,send}));
  const low=Array.from({length:6},(_,i)=>f.read({...item,key:'near-'+i},'thumbnail',{priority:()=>0}));
  await flush();assert.equal(waiting.length,2);
  const high=Array.from({length:3},(_,i)=>f.read({...item,key:'visible-'+i},'thumbnail',{priority:()=>1}));
  await flush();assert.deepEqual(waiting.map(x=>x.req.key),['near-0','near-1','visible-0','visible-1']);
  waiting[0].send(hit);await flush();
  assert.equal(waiting[4].req.key,'visible-2');
  let index=1;
  while(index<9){waiting[index++].send(hit);await flush();}
  assert.ok((await Promise.all([...low,...high])).every(Boolean));
});
test('cancelled queued near tile never reaches the native bridge',async()=>{
  const waiting=[];
  const f=fixture((req,send)=>waiting.push({req,send}));
  const a=f.read({...item,key:'a'},'thumbnail',{priority:()=>0});
  const b=f.read({...item,key:'b'},'thumbnail',{priority:()=>0});
  const controller=new AbortController();
  const c=f.read({...item,key:'cancel'},'thumbnail',{priority:()=>0,signal:controller.signal});
  await flush();controller.abort();assert.equal(await c,undefined);
  waiting.forEach(x=>x.send(hit));await Promise.all([a,b]);
  assert.deepEqual(f.requests.map(x=>x.key),['a','b']);
});
test('dynamic visibility is reevaluated before granting a queued fast slot',async()=>{
  const waiting=[];
  const f=fixture((req,send)=>waiting.push({req,send}));
  const a=f.read({...item,key:'a'},'thumbnail',{priority:()=>0});
  const b=f.read({...item,key:'b'},'thumbnail',{priority:()=>0});
  const earlier=f.read({...item,key:'earlier'},'thumbnail',{priority:()=>0});
  let visible=false;
  const promoted=f.read({...item,key:'promoted'},'thumbnail',{priority:()=>visible?1:0});
  await flush();visible=true;waiting[0].send(hit);
  await flush();assert.equal(waiting[2].req.key,'promoted');
  waiting[1].send(hit);await flush();
  waiting[2].send(hit);waiting[3].send(hit);
  assert.ok((await Promise.all([a,b,earlier,promoted])).every(Boolean));
});

test('immediate cancellation before fast dispatch sends no request',async()=>{
 const f=fixture(()=>{throw Error('unexpected dispatch');});
 const controller=new AbortController();const pending=f.read(item,'thumbnail',{signal:controller.signal});
 controller.abort();assert.equal(await pending,undefined);assert.equal(f.requests.length,0);
});
