import test from 'node:test';
import assert from 'node:assert/strict';
import { geometry, MiB } from './fixtures/drime-direct/contract.mjs';
import { windowCapacity, runWindow } from './fixtures/drime-direct/window.mjs';
const now=1000000;
const g=geometry(5*MiB+64,5*MiB);
function harness(overrides={}){
 const events=[],remote=[],sent=[],issued=[];
 const args={g,parts:[1,2],clock:()=>now,issue:async ns=>{issued.push([...ns]);return ns.map(n=>({partNumber:n,expectedBytes:n===1?5*MiB:64,expiresAt:now+300000,url:'synthetic-secret-url'}));},read:async n=>new Uint8Array(n===1?5*MiB:64),persist:async e=>{assert.equal(JSON.stringify(e).includes('synthetic-secret-url'),false);events.push(e);},put:async(grant,bytes)=>{sent.push(grant.partNumber);assert.ok(events.some(e=>e.partNumber===grant.partNumber&&e.state==='intent'));const r={PartNumber:grant.partNumber,ETag:'"part-'+grant.partNumber+'"',Size:bytes.length};remote.push(r);return r;},listRemote:async()=>remote,...overrides};
 return {args,events,remote,sent,issued};
}
test('memory budget constrains block window to two at 64 MiB, never allocates full 20 GB',()=>{
 const big=geometry(20_000_000_000,64*MiB);
 assert.equal(windowCapacity(big,4),2);assert.equal(windowCapacity(big,4,64*MiB),1);
 assert.throws(()=>windowCapacity(big,4,32*MiB));assert.throws(()=>windowCapacity(big,5));
});
test('two simultaneous sends persist intent first and confirm via one remote list',async()=>{
 const h=harness();let active=0,peak=0,lists=0;
 const put=h.args.put;h.args.put=async(...args)=>{active++;peak=Math.max(peak,active);await new Promise(r=>setImmediate(r));try{return await put(...args);}finally{active--;}};
 h.args.listRemote=async()=>{lists++;return h.remote;};
 const result=await runWindow(h.args);
 assert.equal(peak,2);assert.equal(lists,1);assert.deepEqual(h.issued,[[1,2]]);assert.deepEqual(result.map(x=>x.state),['confirmed','confirmed']);
 assert.equal(h.events.filter(x=>x.state==='confirmed').length,2);
});
test('expired grant is renewable without reading or sending, no secret persisted',async()=>{
 const h=harness({parts:[2],issue:async()=>[{partNumber:2,expectedBytes:64,expiresAt:now+1000,url:'synthetic-secret-url'}],read:async()=>{throw Error('must not read');}});
 const r=await runWindow(h.args);assert.equal(r[0].state,'renewable');assert.equal(h.sent.length,0);assert.equal(h.events.length,0);
});
test('grant expires during read, preserve not-sent evidence before renewal',async()=>{
 let current=now;const h=harness({parts:[2],clock:()=>current,read:async()=>{current=now+295000;return new Uint8Array(64);}});
 const r=await runWindow(h.args);assert.equal(r[0].state,'renewable');assert.deepEqual(h.events.map(e=>e.state),['intent','not_sent']);assert.equal(h.sent.length,0);
});
test('lost PUT response stays uncertain even if provider lists a part; no replay',async()=>{
 const h=harness();const put=h.args.put;h.args.put=async(...a)=>{const p=await put(...a);if(p.PartNumber===1)throw Error('lost response');return p;};
 const r=await runWindow(h.args);assert.deepEqual(h.sent.sort(),[1,2]);assert.deepEqual(r.map(x=>x.state),['uncertain','confirmed']);assert.equal(h.events.filter(x=>x.partNumber===1&&x.state==='confirmed').length,0);
});
test('failed remote listing retains provisional receipts without reporting success',async()=>{
 const h=harness({listRemote:async()=>{throw Error('network');}});
 const r=await runWindow(h.args);assert.deepEqual(r.map(x=>x.state),['provisional','provisional']);assert.equal(h.events.filter(x=>x.state==='confirmed').length,0);
});
test('forged ETag or duplicate remote rows cannot advance',async()=>{
 const h=harness();h.args.listRemote=async()=>h.remote.map(p=>({...p,ETag:'"different"'}));assert.deepEqual((await runWindow(h.args)).map(x=>x.state),['provisional','provisional']);
 const d=harness();d.args.listRemote=async()=>[...d.remote,d.remote[0]];assert.deepEqual((await runWindow(d.args)).map(x=>x.state),['provisional','provisional']);
});
test('durable intent failure prevents any send for that part',async()=>{
 const h=harness({parts:[2],persist:async()=>{throw Error('disk unavailable');}});await assert.rejects(runWindow(h.args),/disk unavailable/);assert.equal(h.sent.length,0);
});
