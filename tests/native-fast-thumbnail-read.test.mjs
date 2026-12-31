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
