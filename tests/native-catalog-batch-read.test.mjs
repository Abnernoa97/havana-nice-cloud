import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const js=stripTypeScriptTypes(readFileSync(new URL('../src/features/offline/native-photo-port.ts',import.meta.url),'utf8')).replace(/^import.*\n/gm,'').replace(/\bexport\s+/g,'');
const etag='"hn-catalog-large-lab"';
const items=Array.from({length:28256},(_,i)=>({key:'local-'+i,accountId:'lab',name:'archivo-'+i,mimeType:i<20219?'image/jpeg':'video/mp4',uploadedAt:'2026-01-01',folderKey:'album'}));
const snapshot={items,folders:[{key:'album'}],accounts:[{id:'lab'}]};
const bytes=new TextEncoder().encode(JSON.stringify(snapshot));
const sha=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
const parts=Math.ceil(bytes.length/65536);
function fixture({binary=true,enabled=true,legacy=false,corrupt=false,wrongMeta=false}={}){
  const requests=[];
  const bridge={onmessage:null,postMessage(raw){
    const req=JSON.parse(raw);requests.push(req);
    let reply={id:req.id,ok:true};
    let body;
    if(req.op==='catalog-info')Object.assign(reply,{etag,sha,parts});
    else if(req.op==='catalog-part')reply.data=Buffer.from(bytes.slice(req.part*65536,(req.part+1)*65536)).toString('base64');
    else if(req.op==='catalog-read-batch'){
      if(legacy)Object.assign(reply,{ok:false,state:'legacy'});
      else{
        body=bytes.slice(req.part*65536,Math.min(bytes.length,(req.part+req.count)*65536));
        if(corrupt&&req.part===0)body[0]^=1;
        Object.assign(reply,{state:'catalog-batch',etag,sha,part:wrongMeta?req.part+1:req.part,count:req.count,bytes:body.length});
        if(!binary){reply.data=Buffer.from(body).toString('base64');body=undefined;}
      }
    }
    else throw Error(req.op);
    let data=JSON.stringify(reply);
    if(body){
      const head=new TextEncoder().encode(data);
      const frame=new Uint8Array(2+head.length+body.length);
      new DataView(frame.buffer).setUint16(0,head.length);
      frame.set(head,2);frame.set(body,2+head.length);data=frame.buffer;
    }
    queueMicrotask(()=>bridge.onmessage?.({data}));
  }};
  const win={HavanaNativePhotos:bridge,HavanaNativeUploads:{supportsNativeCatalogBatchRead:()=>enabled}};
  const load=new Function('window','globalThis',js+'\nreturn loadNativePhotoCatalog;')(win,win);
  return {load,requests};
}
const expected={etag,sha};
test('large 28,256-item catalog transfers in eight-part binary batches',async()=>{
  const f=fixture();const result=await f.load(expected);
  assert.equal(result.data.items.length,28256);
  assert.deepEqual(result.data.items[28255],items[28255]);
  assert.equal(f.requests.filter(r=>r.op==='catalog-read-batch').length,Math.ceil(parts/8));
  assert.equal(f.requests.filter(r=>r.op==='catalog-part').length,0);
  assert.ok(parts>8);
});
test('base64 batch compatibility preserves exact whole-catalog digest',async()=>{
  const f=fixture({binary:false});const result=await f.load(expected);
  assert.equal(result.etag,etag);assert.equal(result.data.items.length,items.length);
});
test('legacy grants and old hosts retain single-part protocol',async()=>{
  for(const config of [{legacy:true},{enabled:false}]){
    const f=fixture(config);assert.equal((await f.load(expected)).data.items.length,items.length);
    assert.equal(f.requests.filter(r=>r.op==='catalog-part').length,parts);
  }
});
test('invalid binary body and mismatched batch identity are rejected',async()=>{
  for(const config of [{corrupt:true},{wrongMeta:true}]){
    const f=fixture(config);assert.equal(await f.load(expected),null);
    assert.equal(f.requests.filter(r=>r.op==='catalog-part').length,0);
  }
});
test('native batch uses a bounded exact-revision SQLite projection',()=>{
  const store=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/photos/NativePhotoStore.kt',import.meta.url),'utf8');
  const m=readFileSync(new URL('../android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt',import.meta.url),'utf8');
  assert.match(store,/fun photoCatalogBatch[\s\S]*count !in 1\.\.8/);
  assert.match(store,/next!=start\+count\|\|photoCatalog\(\)!=expected/);
  const lane=m.slice(m.indexOf('if(op=="catalog-read-batch")'),m.indexOf('if (op == "photo-small-fast")'));
  assert.match(lane,/NativeOfflineAccess\.nativeReaderProof\(activity\)==proof/);
  assert.match(lane,/catalog\.sha==request\.getString\("sha"\)/);
});
