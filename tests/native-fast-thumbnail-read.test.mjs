import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const source=readFileSync(new URL('../src/features/offline/native-photo-port.ts',import.meta.url),'utf8');
const js=stripTypeScriptTypes(source).replace(/^import.*\n/gm,'').replace(/\bexport\s+/g,'');
const item={accountId:'account',key:'photo',driveModifiedAt:'revision'};
const jpeg=Uint8Array.from([255,216,255,217]);
function fixture(onRequest,fast=true){
  const requests=[],timings=[];
  const bridge={onmessage:null,postMessage(raw){
    const req=JSON.parse(raw);requests.push(req);
    const send=(reply)=>queueMicrotask(()=>bridge.onmessage?.({data:reply instanceof ArrayBuffer?reply:JSON.stringify({id:req.id,...reply})}));
    onRequest(req,send);
  }};
  const win={HavanaNativePhotos:bridge,HavanaNativeUploads:{
    supportsNativePhotoStreaming:()=>true,supportsFastNativePhotoRead:()=>fast,
  }};
  const read=new Function('window','globalThis','recordParity',js+'\nreturn readConfirmedNativePhoto;')(win,win,(...args)=>timings.push(args));
  return {read,requests,timings};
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
  assert.match(lane,/reply\.postMessage\(body\)/);
  assert.match(m,/ArrayBlockingQueue<Runnable>\(32\)/);
});

const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('fast bridge reserves visible slots and caps concurrent requests',async()=>{
  const waiting=[];
  const f=fixture((req,send)=>waiting.push({req,send}));
  const low=Array.from({length:6},(_,i)=>f.read({...item,key:'near-'+i},'thumbnail',{priority:()=>0}));
  await flush();assert.equal(waiting.length,1);
  const high=Array.from({length:3},(_,i)=>f.read({...item,key:'visible-'+i},'thumbnail',{priority:()=>1}));
  await flush();assert.deepEqual(waiting.map(x=>x.req.key),['near-0','visible-0']);
  waiting[0].send(hit);await flush();
  assert.equal(waiting[2].req.key,'visible-1');
  waiting[1].send(hit);await flush();assert.equal(waiting[3].req.key,'visible-2');
  let index=2;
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
  waiting[0].send(hit);await flush();waiting[1].send(hit);await Promise.all([a,b]);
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
  await flush();assert.equal(waiting.length,1);visible=true;waiting[0].send(hit);
  await flush();assert.equal(waiting[1].req.key,'promoted');assert.equal(waiting[2].req.key,'b');
  waiting[1].send(hit);waiting[2].send(hit);await flush();
  waiting[3].send(hit);
  assert.ok((await Promise.all([a,b,earlier,promoted])).every(Boolean));
});

test('immediate cancellation before fast dispatch sends no request',async()=>{
 const f=fixture(()=>{throw Error('unexpected dispatch');});
 const controller=new AbortController();const pending=f.read(item,'thumbnail',{signal:controller.signal});
 controller.abort();assert.equal(await pending,undefined);assert.equal(f.requests.length,0);
});

function binary(req,extra={},body=jpeg){
 const header=new TextEncoder().encode(JSON.stringify({id:req.id,ok:true,state:'hit',inline:true,mime:'image/jpeg',bytes:body.length,...extra}));
 const out=new Uint8Array(2+header.length+body.length);
 new DataView(out.buffer).setUint16(0,header.length);out.set(header,2);out.set(body,2+header.length);
 return out.buffer;
}
test('fast lane accepts exact binary thumbnail without streaming and records anonymous phase timings',async()=>{
 const f=fixture((req,send)=>{
   assert.equal(req.binaryThumbnail,true);assert.equal(req.readTiming,true);
   send(binary(req,{queueMs:2,proofMs:3,readMs:4}));
 });
 const response=await f.read(item,'thumbnail');
 assert.deepEqual(new Uint8Array(await response.arrayBuffer()),jpeg);
 assert.deepEqual(f.requests.map(x=>x.op),['photo-small-fast']);
 for(const [metric,value] of [['native-worker-queue',2],['native-proof',3],['native-disk-read',4]])
   assert.ok(f.timings.some(([provider,name,source,ms])=>provider==='google'&&name===metric&&source==='local'&&ms===value));
 assert.ok(f.timings.some(([,name])=>name==='native-fast-roundtrip'));
});
test('malformed binary length never delivers a body; existing fallback stays available',async()=>{
 const f=fixture((req,send)=>req.op==='photo-small-fast'?send(binary(req,{bytes:99})):send({ok:false}));
 assert.equal(await f.read(item,'thumbnail'),undefined);
 assert.deepEqual(f.requests.map(x=>x.op),['photo-small-fast','photo-read-start']);
});
test('native fast timeout is distinguished from definitive miss; stream fallback is still measured',async()=>{
 const f=fixture((req,send)=>{if(req.op==='photo-read-start')send({ok:false});});
 assert.equal(await f.read(item,'thumbnail'),undefined);
 assert.deepEqual(f.requests.map(x=>x.op),['photo-small-fast','photo-read-start']);
 assert.ok(f.timings.some(([,name,source])=>name==='native-fast-timeout'&&source==='error'));
 assert.ok(f.timings.some(([,name])=>name==='native-stream-queue'));
 assert.ok(f.timings.some(([,name])=>name==='native-stream-start'));
});

test('native phase labels remain accepted by bounded anonymous parity metrics',()=>{
 const code=stripTypeScriptTypes(readFileSync(new URL('../src/services/gallery-parity-metrics.ts',import.meta.url),'utf8')).replace(/\bexport\s+/g,'');
 const metrics=new Function(code+';return {recordParity,readParityMetrics};')();
 for(const name of ['native-fast-queue','native-fast-roundtrip','native-fast-timeout','native-worker-queue','native-proof','native-disk-read','native-stream-queue','native-stream-start']){
   metrics.recordParity('drime',name,'local',14);
   metrics.recordParity('drime',name,'local',NaN);
 }
 assert.equal(metrics.readParityMetrics().length,8);
 assert.ok(metrics.readParityMetrics().every(x=>x.count===1&&x.p95===14));
});

test('speculative thumbnail never falls through to the shared stream',async()=>{
 for(const reply of [{ok:true,state:'stream'},{ok:false,state:'fallback'},{ok:true,state:'miss'}]){
  const f=fixture((req,send)=>send(reply));
  assert.equal(await f.read(item,'thumbnail',{speculative:true,priority:()=>0}),undefined);
  assert.deepEqual(f.requests.map(r=>r.op),['photo-small-fast']);
 }
 const old=fixture(()=>{throw Error('old host must not stream navigation hints')},false);
 assert.equal(await old.read(item,'thumbnail',{speculative:true}),undefined);
 assert.equal(old.requests.length,0);
});
