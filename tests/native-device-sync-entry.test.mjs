import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {parseNativePhotoCauses} from '../src/features/offline/native-photo-causes.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const queue=read('src/features/offline/native-photo-queue-port.ts');
const js=stripTypeScriptTypes(queue).replace(/^import[^\n]+\n/gm,'').replace('export async','async');
const run=new Function('nativePhotoQueueMessage','parseNativePhotoCauses',js+'\nreturn runNativePhotoQueue;')(()=>{throw Error('unexpected default')},parseNativePhotoCauses);
const id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const done=(runId)=>({ok:true,runId,state:'complete',total:4,attempted:4,confirmed:4,missing:0,unverified:0});
test('device start requests no browser catalog and attaches to existing ticket',async()=>{
 const calls=[];const progress=[];
 const result=await run('',false,new AbortController().signal,()=>true,p=>progress.push(p),async request=>{
  calls.push(request);
  if(request.op==='photo-device-start')return {ok:true,runId:id,resumed:true};
  if(request.op==='photo-device-status')return done(request.runId);
  throw Error('unexpected request');
 },async()=>{},true);
 assert.equal(result.confirmed,4);
 assert.equal(calls.length,2);
 assert.equal(calls[0].op,'photo-device-start');
 assert.equal(Object.hasOwn(calls[0],'etag'),false);
 assert.deepEqual(calls[1],{op:'photo-device-status',runId:id});
 assert.equal(progress.length,1);
});
test('device queue retries an explicit busy response, not lost start acknowledgement',async()=>{
 const calls=[];
 let count=0;
 await run('',false,new AbortController().signal,()=>true,()=>{},async request=>{
  calls.push(request);
  if(request.op==='photo-device-start')return ++count===1?{busy:true}:{ok:true,runId:request.runId};
  return done(request.runId);
 },async()=>{},true);
 assert.equal(count,2);
 assert.equal(calls[0].runId,calls[1].runId);
 const uncertain=[];
 await run('',false,new AbortController().signal,()=>true,()=>{},async request=>{
  uncertain.push(request);
  return request.op==='photo-device-start'?null:done(request.runId);
 },async()=>{},true);
 assert.equal(uncertain.filter(x=>x.op==='photo-device-start').length,1);
 assert.equal(uncertain[0].runId,uncertain[1].runId);
});
test('legacy queue retains required exact web catalog revision',async()=>{
 const calls=[];
 await run('legacy-revision',false,new AbortController().signal,()=>true,()=>{},async request=>{
  calls.push(request);
  return request.op==='photo-queue-start'?{ok:true,runId:request.runId}:done(request.runId);
 },async()=>{});
 assert.equal(calls[0].op,'photo-queue-start');
 assert.equal(calls[0].etag,'"hn-catalog-legacy-revision"');
});
test('installed Android sync takes native route before legacy browser bootstrap',()=>{
 const sync=read('src/features/offline/runPhotoSync.ts');
 const branch=sync.slice(sync.indexOf('if(deviceLocal){'),sync.indexOf('const liveItems = await loadPrivateData()'));
 assert.match(branch,/runNativePhotoQueue\(/);
 assert.doesNotMatch(branch,/loadPrivateData\(/);
 assert.match(branch,/undefined,undefined,true/);
 assert.match(branch,/return;\s*}/);
 const native=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt');
 const route=native.slice(native.indexOf('if (op in setOf("photo-device-start"'),native.indexOf('if (op in setOf("photo-queue-start"'));
 assert.match(route,/deviceTicketFor\(witness\)/);
 assert.match(route,/startDevice\(/);
 assert.doesNotMatch(route,/sessionCookie|currentBinding/);
});

test('device bridge reports exact categorized pending work without altering counts',async()=>{
 const result=await run('',false,new AbortController().signal,()=>true,()=>{},async request=>request.op==='photo-device-start'?{ok:true,runId:id}:{ok:true,runId:id,state:'partial',total:4,attempted:4,confirmed:1,missing:1,unverified:2,causes:{'drime.thumbnail.held':2,'google.preview.missing':1}},async()=>{},true);
 assert.deepEqual(result.causes,{'drime.thumbnail.held':2,'google.preview.missing':1});
 assert.equal(result.unverified,2);
});
