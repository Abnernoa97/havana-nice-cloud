import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  runQueuedMediaTrashWrites,runTrashRestoreWrites,runConfirmedTrashDeleteWrites,
} from '../src/trash-mutations-test-build.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
const withMock=async(handler,fn)=>{
  const prev=globalThis.fetch,pw=globalThis.window;
  globalThis.window={setTimeout:()=>1,clearTimeout:()=>{}};
  globalThis.fetch=handler;
  try{return await fn();}finally{globalThis.fetch=prev;globalThis.window=pw;}
};

test('soft Trash serial transport splits 27 items into 25+2 and accounts for all acknowledgements',async()=>{
 const keys=Array.from({length:27},(_,i)=>'key-'+i),calls=[],success=[],failures=[];
 await withMock(async(url,opts)=>{
  calls.push([url,opts]);const chunk=JSON.parse(opts.body).keys;
  return json({trashedKeys:chunk.slice(0,-1),failed:[{key:chunk.at(-1),error:'declined'}]});
 },()=>runQueuedMediaTrashWrites(keys,success,failures));
 assert.equal(calls.length,2);
 assert.deepEqual(calls.map(x=>JSON.parse(x[1].body).keys.length),[25,2]);
 assert.ok(calls.every(x=>x[0]==='/api/media/delete'&&x[1].method==='POST'&&x[1].credentials==='same-origin'&&x[1].signal instanceof AbortSignal));
 assert.equal(success.length,25);assert.deepEqual(failures.map(x=>x.key),['key-24','key-26']);
 const all=new Set([...success,...failures.map(x=>x.key)]);assert.equal(all.size,27);
});

test('soft trash refuses malformed and failed responses and never marks unconfirmed keys as success',async()=>{
 const success=[],failed=[];
 await withMock(async()=>json({trashedKeys:['a']}),()=>runQueuedMediaTrashWrites(['a','b'],success,failed));
 assert.deepEqual(success,[]);assert.deepEqual(failed.map(x=>x.key),['a','b']);
 const broken=[],errors=[];
 await withMock(async()=>{throw Error('no connection');},()=>runQueuedMediaTrashWrites(['c'],broken,errors));
 assert.deepEqual(broken,[]);assert.deepEqual(errors,[{key:'c',error:'delete_request_failed'}]);
});

test('restore keeps unique server-approved rows and rolls back unconfirmed, foreign and missing rows',async()=>{
 const restored=[],failed=[],calls=[];let n=0;
 const keys=Array.from({length:27},(_,i)=>'x'+i);
 await withMock(async(url,opts)=>{
  calls.push(url);n++;
  if(n===1)return json({restored:JSON.parse(opts.body).keys.map(key=>({key,mimeType:'image/jpeg'})),failed:[]});
  return json({restored:[{key:'FOREIGN'}],failed:[]});
 },()=>runTrashRestoreWrites(keys,restored,failed));
 assert.deepEqual(calls,['/api/trash/restore','/api/trash/restore']);
 assert.equal(restored.length,25);assert.deepEqual(failed.map(x=>x.key),['x25','x26']);
 assert.ok(failed.every(x=>x.error==='unconfirmed_restore'));
});

test('permanent delete reports only explicit deletedKeys with no device-copy side effects',async()=>{
 const deleted=[],failed=[];let seen=[];
 await withMock(async(url,opts)=>{seen.push([url,opts]);return json({deletedKeys:['a'],failed:[{key:'b',error:'protected'}]});},
 ()=>runConfirmedTrashDeleteWrites(['a','b'],deleted,failed));
 assert.deepEqual(deleted,['a']);assert.deepEqual(failed,[{key:'b',error:'protected'}]);
 assert.equal(seen[0][0],'/api/trash/delete');
 const missing=[],uncertain=[];
 await withMock(async()=>json({deletedKeys:['a'],failed:[]}),()=>runConfirmedTrashDeleteWrites(['a','b'],missing,uncertain));
 assert.deepEqual(missing,['a']);assert.deepEqual(uncertain,[{key:'b',error:'unconfirmed_server_result'}]);
 const source=read('src/features/trash/runTrashMutations.ts'),app=readAppImplementation();
 assert.doesNotMatch(source,/removeConfirmedDeletedOfflineCopies|clearOfflinePhotoCopies|clearAllOfflineData|indexedDB/);
 assert.match(app,/if \(deletedKeys.length\) \{/);
 assert.match(app,/await offlineSyncTaskRef.current\?\.catch/);
 assert.match(app,/const confirmed = new Set\(deletedKeys\)/);
 assert.match(app,/await removeConfirmedDeletedOfflineCopies\(confirmedPhotos\)/);
});

test('empty Trash requests send nothing and do not modify either success list',async()=>{
 const deleted=[],failed=[];let calls=0;
 await withMock(async()=>{calls++;throw Error('unexpected');},async()=>{
  await runConfirmedTrashDeleteWrites([],deleted,failed);
  await runTrashRestoreWrites([],[],[]);
  await runQueuedMediaTrashWrites([],[],[]);
 });
 assert.equal(calls,0);assert.deepEqual(deleted,[]);assert.deepEqual(failed,[]);
});

test('F3 contradictory or duplicate restore acknowledgements stay unconfirmed',async()=>{
 for(const data of [
   {restored:[{key:'a'}],failed:[{key:'a',error:'restore_failed'}]},
   {restored:[{key:'a'},{key:'a'}],failed:[]},
   {restored:[],failed:[{key:'a',error:'one'},{key:'a',error:'two'}]},
   {restored:[{key:'a',trashedAt:'2026-12-11'}],failed:[]},
   {restored:[{key:'a',driveTrashed:true}],failed:[]},
 ]){
   const restored=[],failed=[];
   await withMock(async()=>json(data),()=>runTrashRestoreWrites(['a','b'],restored,failed));
   assert.deepEqual(restored,[]);
   assert.deepEqual(failed,[{key:'a',error:'unconfirmed_restore'},{key:'b',error:'unconfirmed_restore'}]);
 }
 const restored=[],failed=[];
 await withMock(async()=>json({restored:[{key:'a',trashedAt:null,driveTrashed:false}],failed:[{key:'b',error:null}]}),()=>runTrashRestoreWrites(['a','b'],restored,failed));
 assert.deepEqual(restored.map(x=>x.key),['a']);
 assert.deepEqual(failed,[{key:'b',error:'restore_failed'}]);
});
