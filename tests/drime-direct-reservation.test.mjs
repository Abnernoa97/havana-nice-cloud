import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const coordinator=stripTypeScriptTypes(readFileSync('integrations/drime/coordinator.ts','utf8'),{mode:'strip'});
const url='data:text/javascript;base64,'+Buffer.from(coordinator).toString('base64');
const code=stripTypeScriptTypes(readFileSync('integrations/drime/upload-admission.ts','utf8'),{mode:'strip'}).replace("'./coordinator'","'"+url+"'");
const {reserveDirectV2,DRIME_DIRECT_V2_PREFIX}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const {DRIME_RESERVATION_KEY,DRIME_UPLOAD_PREFIX}=await import(url);
const MiB=1024*1024,owner='a'.repeat(64),id='11111111-1111-4111-8111-111111111111';
const spec={id,name:'fixture.mp4',size:10*MiB,mime:'video/mp4',sha256:'b'.repeat(64),folderKey:'album',eventName:'Fixture'};
function harness(quota=20*MiB){
 const kv=new Map([['folder:album',{}],[DRIME_RESERVATION_KEY,5*MiB]]);
 let chain=Promise.resolve(),calls=0;
 const storage={transaction:fn=>{const p=chain.then(async()=>{const next=new Map(kv);const result=await fn({get:async k=>next.get(k),put:async(k,v)=>next.set(k,v)});kv.clear();for(const [k,v] of next)kv.set(k,v);return result;});chain=p.catch(()=>{});return p;}};
 const service={getQuota:async()=>{calls++;return {connected:true,totalBytes:quota,usedBytes:0,availableBytes:quota};}};
 const run=(s=spec,o=owner,part=5*MiB,enabled=true)=>reserveDirectV2(storage,service,enabled,s,o,part,'folder:','media:',100);
 return {kv,run,calls:()=>calls};
}
test('off and unverified geometry make zero calls and zero mutations',async()=>{
 const h=harness();assert.equal((await h.run(spec,owner,5*MiB,false)).status,'disabled');assert.equal((await h.run(spec,owner,16*MiB)).status,'invalid');assert.equal(h.calls(),0);assert.equal(h.kv.size,2);
});
test('reserve uses same counter as v1; exact retry is idempotent and owner bound',async()=>{
 const h=harness();assert.equal((await h.run()).status,'reserved');assert.equal(h.kv.get(DRIME_RESERVATION_KEY),15*MiB);
 assert.equal((await h.run()).status,'existing');assert.equal((await h.run(spec,'c'.repeat(64))).status,'conflict');assert.equal(h.kv.get(DRIME_RESERVATION_KEY),15*MiB);
 assert.equal(h.kv.get(DRIME_DIRECT_V2_PREFIX+id).stage,'creating');
});
test('two competing reservations cannot overcommit shared space',async()=>{
 const h=harness();const r=await Promise.all([h.run(),h.run({...spec,id:'22222222-2222-4222-8222-222222222222'})]);assert.deepEqual(r.map(x=>x.status).sort(),['insufficient_space','reserved']);assert.equal(h.kv.get(DRIME_RESERVATION_KEY),15*MiB);
});
test('legacy journal, catalogued item or missing folder prevents reservation',async()=>{
 const h=harness();h.kv.set(DRIME_UPLOAD_PREFIX+id,{stage:'parts'});assert.equal((await h.run()).status,'conflict');h.kv.delete(DRIME_UPLOAD_PREFIX+id);h.kv.set('media:drime:'+id,{});assert.equal((await h.run()).status,'conflict');h.kv.delete('media:drime:'+id);h.kv.delete('folder:album');assert.equal((await h.run()).status,'folder_missing');assert.equal(h.kv.get(DRIME_RESERVATION_KEY),5*MiB);
});
test('legacy begin also rejects a pinned v2 ID within its actual reservation transaction',()=>{
 const worker=readFileSync('worker/index.ts','utf8');
 const legacy=worker.slice(worker.indexOf('async beginDrimeUpload('),worker.indexOf('async inspectDrimeUploads('));
 assert.match(legacy,/if\(await tx\.get\(DRIME_DIRECT_V2_PREFIX\+spec\.id\)\)return \{conflict:true\}/);
 assert.match(legacy,/if\('conflict' in claim\)return \{selected:true,error:'direct_v2_upload_exists'\}/);
 assert.match(worker,/this\.env\.DRIME_WRITE_ENABLED==='1'&&this\.env\.DRIME_DIRECT_V2_ENABLED==='1'/);
 assert.doesNotMatch(worker,/store\.reserveDrimeDirectV2\(/);
});
