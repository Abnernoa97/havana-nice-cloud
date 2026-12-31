import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const port=readFileSync(new URL('../src/features/offline/native-photo-port.ts',import.meta.url),'utf8');
const code=port.slice(port.indexOf('export async function openPreparedGalleryVideo('),port.indexOf('/** Existing Smart Offline Sync'));
const selection={kind:'video',accountId:'lab',key:'video',remoteId:'id',name:'video.mp4',size:100,mimeType:'video/mp4',uploadedAt:'2026-01-01'};
function harness(replies) {
  const calls=[];
  const body=stripTypeScriptTypes(code).replace('export async','async');
  const run=new Function('send','bridge','window','setTimeout',`let blocked=false, videoRecovered=false, epoch=0; ${body}; return openPreparedGalleryVideo;`)(
    async msg=>{calls.push(msg);return replies.shift()??null},()=>({}),{HavanaNativeUploads:{supportsNativeCompressedOffline:()=>true}},fn=>fn());
  return {calls,run};
}
test('installed gallery uses only local playback, retries only explicit busy',async()=>{
  const {run,calls}=harness([{busy:true},{ok:true,state:'opened'}]);
  assert.equal(await run(selection,true),'opened');
  assert.deepEqual(calls.map(x=>x.op),['original-play-local','original-play-local']);
});
test('confirmed local miss differs from denied or uncertain playback',async()=>{
  for(const [reply,outcome] of [[{ok:false,state:'miss'},'miss'],[{ok:false,state:'denied'},'unconfirmed'],[null,'unconfirmed'],[{ok:false},'unconfirmed']]){
    const {run,calls}=harness([reply]);
    assert.equal(await run(selection,true),outcome);
    assert.equal(calls.length,1);
  }
});
test('legacy video route is unchanged',async()=>{
  const {run,calls}=harness([{ok:true}]);
  assert.equal(await run(selection),'opened');
  assert.equal(calls[0].op,'original-play');
});
test('original gallery prioritizes native playback before remote or OPFS routes',()=>{
  const app=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
  const fn=app.slice(app.indexOf('async function openGalleryMedia'),app.indexOf('if (publicPage)'));
  assert.match(fn,/isVideo && \(bundledAndroid \|\| \(noConnectionForVideo && offlinePrefs\?\.enabled\)\)/);
  assert.ok(fn.indexOf('openPreparedGalleryVideo')<fn.indexOf('findPlayableOpfsVideo'));
  assert.ok(fn.indexOf('openPreparedGalleryVideo')<fn.indexOf('openVideos('));
  assert.match(fn,/if \(isVideo && bundledAndroid && \(offlineMode \|\| navigator.onLine === false\)\)/);
});
