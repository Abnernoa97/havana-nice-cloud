import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source=read('tests/fixtures/opfs/opfs-diagnostics.ts');
const {inspectVideoOpfs,probeVideoOpfs}=await import('data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));
function fakeOpfs({writeFails=false,corrupt=false,removeFails=false}={}) {
  const dirs=new Map(), files=new Map();
  const calls={root:0,writes:0,removes:0,creates:0};
  const root={
    async getDirectoryHandle(name,{create}={}) {
      if(dirs.has(name))return dirs.get(name);
      if(!create)throw new DOMException('missing','NotFoundError');
      calls.creates++;
      const dir={
        async getFileHandle(file) {
          const key=name+'/'+file;
          return {
            async createWritable(){
              let buffer=new Uint8Array();
              return {
                async write(data){calls.writes++;if(writeFails)throw Error('quota');buffer=new Uint8Array(data);},
                async close(){files.set(key,buffer);},
                async abort(){buffer=new Uint8Array();},
              };
            },
            async getFile(){return new Blob([corrupt?'broken':files.get(key)]);},
          };
        },
      };
      dirs.set(name,dir);
      return dir;
    },
    async removeEntry(name){
      calls.removes++;
      if(removeFails)throw Error('no cleanup');
      dirs.delete(name);
      for(const key of files.keys())if(key.startsWith(name+'/'))files.delete(key);
    },
  };
  const storage={
    async getDirectory(){calls.root++;return root;},
    async estimate(){return {usage:400,quota:1000};},
    async persisted(){return false;},
    async persist(){throw Error('Never request persistence automatically');},
  };
  return {storage,dirs,files,calls};
}
test('read-only capability check reports browser quota without writing or persist()',async()=>{
  const f=fakeOpfs();
  const result=await inspectVideoOpfs({storage:f.storage,secure:true});
  assert.deepEqual(result,{
    secureContext:true,supported:true,rootAccessible:true,
    usageEstimateBytes:400,quotaEstimateBytes:1000,
    remainingEstimateBytes:600,persistent:false,error:null,
  });
  assert.equal(f.calls.writes,0);
  assert.equal(f.calls.creates,0);
  assert.equal(f.calls.removes,0);
});
test('no OPFS when insecure; no file probe attempted',async()=>{
  const f=fakeOpfs();
  const state=await inspectVideoOpfs({storage:f.storage,secure:false});
  assert.equal(state.error,'insecure');
  const result=await probeVideoOpfs({storage:f.storage,secure:false});
  assert.equal(result.error,'unavailable');
  assert.equal(f.calls.root,0);
});
test('synthetic bytes are written, re-read byte-for-byte, removed and verified absent',async()=>{
  const f=fakeOpfs();
  const state=await probeVideoOpfs({storage:f.storage,secure:true,nonce:()=> 'example-1234567890'});
  assert.equal(state.success,true);
  assert.ok(state.read>0);
  assert.equal(state.read,state.written);
  assert.equal(state.exact,true);
  assert.equal(state.deleted,true);
  assert.equal(f.dirs.size,0);
  assert.equal(f.files.size,0);
  assert.equal(f.calls.removes,1);
});
test('wrong content fails verification and the temp file is still deleted',async()=>{
  const f=fakeOpfs({corrupt:true});
  const result=await probeVideoOpfs({storage:f.storage,secure:true,nonce:()=> 'example-1234567891'});
  assert.equal(result.success,false);
  assert.equal(result.error,'mismatch');
  assert.equal(result.deleted,true);
  assert.equal(f.files.size,0);
});
test('quota/write error always attempts cleanup',async()=>{
  const f=fakeOpfs({writeFails:true});
  const result=await probeVideoOpfs({storage:f.storage,secure:true,nonce:()=> 'example-1234567892'});
  assert.equal(result.success,false);
  assert.equal(result.error,'io-failed');
  assert.equal(result.deleted,true);
  assert.equal(f.dirs.size,0);
});
test('failed cleanup is never incorrectly reported as success',async()=>{
  const f=fakeOpfs({removeFails:true});
  const result=await probeVideoOpfs({storage:f.storage,secure:true,nonce:()=> 'example-1234567893'});
  assert.equal(result.success,false);
  assert.equal(result.error,'cleanup-failed');
  assert.equal(result.deleted,false);
});
test('diagnostic is never imported by App, Service Worker or Smart Offline Sync',()=>{
  assert.doesNotMatch(source,/\bfetch\(|\/api\/|caches\.open|indexedDB\.open/);
  assert.doesNotMatch(readAppImplementation(),/opfs-diagnostics|probeVideoOpfs/);
  assert.doesNotMatch(read('src/features/offline/engine.ts'),/opfs-diagnostics|probeVideoOpfs/);
  assert.doesNotMatch(read('public/sw.js'),/opfs-diagnostics|probeVideoOpfs/);
});
