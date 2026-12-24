import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const source=readFileSync(new URL('../src/features/offline/native-index-recovery.ts',import.meta.url),'utf8');
const code=stripTypeScriptTypes(source.replace(/^import .*$/gm,'').replaceAll('export function','function')
  .replaceAll('export async function','async function'),{mode:'strip'});
const item={accountId:'account-a',key:'photo',mimeType:'image/jpeg',uploadedAt:'v1'};
const snapshot={folders:[],accounts:[],items:[item]};
const key=JSON.stringify(['account-a','photo','v1','thumbnail']);

function lab(native=snapshot) {
  const records=new Map();
  let reads=0;
  const {projectVerifiedNativeIndex,recoverNativeOfflineIndex}=new Function('nativePhotoKey','loadNativePhotoCatalog',
    code+';return {projectVerifiedNativeIndex,recoverNativeOfflineIndex};')(
    (media,kind)=>JSON.stringify([media.accountId,media.key,media.driveModifiedAt||media.uploadedAt||'1',kind]),
    async()=>{reads++;return {data:native,etag:'"hn-catalog-native"'};});
  const db={transaction(name,mode) {
    assert.equal(name,'meta');assert.equal(mode,'readwrite');
    let aborted=false,completed=false,timer;
    const pending=new Map(records);
    const tx={oncomplete:null,onabort:null,onerror:null,abort(){
      aborted=true;clearTimeout(timer);queueMicrotask(()=>tx.onabort?.());
    },objectStore(){return {get(id){
      const req={result:undefined,error:null,onsuccess:null,onerror:null};
      clearTimeout(timer);
      queueMicrotask(()=>{req.result=pending.get(id);req.onsuccess?.();schedule();});
      return req;
    },put(value){pending.set(value.id,structuredClone(value));schedule();},delete(id){pending.delete(id);schedule();}};}};
    function schedule(){clearTimeout(timer);timer=setTimeout(()=>{
      if(aborted||completed)return;
      completed=true;records.clear();for(const [k,v] of pending)records.set(k,v);
      tx.oncomplete?.();
    },0);}
    return tx;
  }};
  return {records,db,projectVerifiedNativeIndex,recoverNativeOfflineIndex,reads:()=>reads};
}

test('rebuilds missing settings and catalog using the exact Android index, without a duplicate',async()=>{
  const env=lab();
  const native=new Map([[key,2*1024*1024],
    [JSON.stringify(['other','photo','v1','thumbnail']),10],
    [JSON.stringify(['account-a','photo','v2','preview']),10]]);
  assert.equal(await env.recoverNativeOfflineIndex(env.db,native,()=>true,5*1024**3),1);
  assert.equal(env.records.get('settings').enabled,true);
  assert.equal(env.records.get('settings').maxBytes,5*1024**3);
  assert.deepEqual(env.records.get('catalog').data,snapshot);
  assert.equal(env.records.has('native-index-v1'),false);
  assert.equal(env.records.has('files'),false);
  assert.equal(await env.recoverNativeOfflineIndex(env.db,native,()=>true,5*1024**3),0);
  env.records.set('catalog',{id:'catalog',etag:'"hn-catalog-native"',data:{items:[],folders:[],accounts:[]}});
  assert.equal(await env.recoverNativeOfflineIndex(env.db,native,()=>true,5*1024**3),1);
  assert.deepEqual(env.records.get('catalog').data,snapshot);
  env.records.set('native-index-v1',{id:'native-index-v1',etag:'"hn-catalog-native"',rows:[['stale',4]]});
  assert.equal(await env.recoverNativeOfflineIndex(env.db,native,()=>true,5*1024**3),0);
  assert.equal(env.records.has('native-index-v1'),false);
});

test('explicit opt-out, newer browser catalog and cancelled reads never resurrect copies',async()=>{
  const native=new Map([[key,200]]);
  const off=lab();off.records.set('settings',{id:'settings',enabled:false});
  assert.equal(await off.recoverNativeOfflineIndex(off.db,native,()=>true,5*1024**3),0);
  assert.equal(off.records.has('native-index-v1'),false);
  const newer=lab();newer.records.set('settings',{id:'settings',enabled:true});
  newer.records.set('catalog',{id:'catalog',etag:'"hn-catalog-newer"',data:snapshot});
  assert.equal(await newer.recoverNativeOfflineIndex(newer.db,native,()=>true,5*1024**3),0);
  assert.equal(newer.records.get('catalog').etag,'"hn-catalog-newer"');
  const cancelled=lab();
  assert.equal(await cancelled.recoverNativeOfflineIndex(cancelled.db,native,()=>false,5*1024**3),0);
  assert.equal(cancelled.records.size,0);
});

test('malformed catalog cannot authorize recovery or foreign identity',()=>{
  const env=lab();
  assert.equal(env.projectVerifiedNativeIndex({items:[{...item,accountId:''}],folders:[],accounts:[]},'"hn-catalog-native"',new Map([[key,2]])),null);
  assert.deepEqual(env.projectVerifiedNativeIndex({...snapshot,items:[...snapshot.items,{mimeType:'video/mp4'}]},
    '"hn-catalog-native"',new Map([[key,2]])),new Map([[key,2]]));
  assert.deepEqual(env.projectVerifiedNativeIndex(snapshot,'"hn-catalog-native"',
    new Map([[JSON.stringify(['other','photo','v1','thumbnail']),2]])),new Map());
});
