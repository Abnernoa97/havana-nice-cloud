import test from 'node:test';
import assert from 'node:assert/strict';
import {r2Scope} from '../integrations/drime/transport-validation.mjs';
import {newDirectAuthorization,issueDirectWindow,directSigner,directGeometry} from '../integrations/drime/direct/authorization.mjs';
const now=Date.parse('2026-12-11T01:00:00Z'),MiB=1024*1024;
const id='11111111-1111-4111-8111-111111111111',attempt='22222222-2222-4222-8222-222222222222';
const key='uploads/'+id+'/'+attempt,uploadId='fixture-only';
const url=(part,extra={})=>{const u=new URL('https://synthetic-lab.r2.cloudflarestorage.com/fixture/'+key);for(const [k,v] of Object.entries({'partNumber':String(part),uploadId,'X-Amz-Algorithm':'AWS4-HMAC-SHA256','X-Amz-Signature':'a'.repeat(64),'X-Amz-Date':'20261211T010000Z','X-Amz-Expires':'86400','X-Amz-SignedHeaders':'host',...extra}))u.searchParams.set(k,v);return {partNumber:part,url:u.href};};
const scope=await r2Scope(url(1).url,key,1,uploadId);
function harness(){
 let j=newDirectAuthorization({id,owner:'account-a',sourceHash:'b'.repeat(64),size:64*MiB+64,partBytes:64*MiB,providerSession:{key,uploadId,partBytes:64*MiB,file:{size:64*MiB+64}},approvedScope:scope});
 let chain=Promise.resolve(),signCalls=0;
 const transaction=(given,fn)=>{const run=chain.then(async()=>{assert.equal(given,id);let next;const result=await fn({get:async()=>structuredClone(j),put:async v=>{next=structuredClone(v);}});if(next)j=next;return result;});chain=run.catch(()=>{});return run;};
 const args={id,owner:'account-a',numbers:[1,2],attempt,approvedScope:scope,transaction,clock:()=>now,sign:async(remote,numbers)=>{signCalls++;assert.equal(remote.uploadId,uploadId);assert.ok(numbers.every(n=>j.parts[n].phase==='reserved'));return numbers.map(n=>url(n));}};
 return {args,read:()=>j,calls:()=>signCalls};
}
test('authorization uses fixed geometry, persists claims before signing, never stores bearer URLs',async()=>{
 const h=harness();const result=await issueDirectWindow(h.args);
 assert.equal(result.grants[0].expectedBytes,64*MiB);assert.equal(result.grants[1].expectedBytes,64);
 assert.equal(result.grants[0].providerExpiresAt,now+86400000);assert.equal(result.grants[0].useBefore,now+120000);
 assert.equal(h.read().parts[1].phase,'issued');assert.equal(h.calls(),1);assert.doesNotMatch(JSON.stringify(h.read()),/X-Amz|https:\/\//);
 await assert.rejects(issueDirectWindow({...h.args,clock:()=>now+86400001}));assert.equal(h.calls(),1);
});
test('wrong owner or changed approved scope cannot sign',async()=>{
 const h=harness();await assert.rejects(issueDirectWindow({...h.args,owner:'other'}),/not_authorized/);
 await assert.rejects(issueDirectWindow({...h.args,approvedScope:'c'.repeat(64)}),/scope_changed/);
 assert.equal(h.calls(),0);
});
test('concurrent windows cannot claim the same part or exceed two in flight',async()=>{
 const h=harness();const r=await Promise.allSettled([issueDirectWindow(h.args),issueDirectWindow(h.args)]);
 assert.equal(r.filter(x=>x.status==='fulfilled').length,1);assert.equal(h.calls(),1);
});
test('failed sign preserves reservation without automatic retry',async()=>{
 const h=harness();await assert.rejects(issueDirectWindow({...h.args,sign:async()=>{throw Error('network');}}));
 assert.equal(h.read().parts[1].phase,'reserved');await assert.rejects(issueDirectWindow(h.args));assert.equal(h.calls(),0);
});
test('foreign bucket, wrong part and excessive expiry do not issue URLs',async()=>{
 for(const f of [()=>[url(1),{...url(2),url:url(2).url.replace('synthetic-lab','different')}],()=>[url(1),url(1)],()=>[url(1),url(2,{'X-Amz-Expires':'86401'})]]){
  const h=harness();await assert.rejects(issueDirectWindow({...h.args,sign:async()=>f()}));assert.equal(h.read().parts[1].phase,'reserved');
 }
});
test('direct signer calls only fixed provider endpoint and does not depend on legacy part geometry',async()=>{
 let calls=0;const sign=directSigner({request:async(path,payload)=>{calls++;assert.equal(path,'/s3/multipart/batch-sign-part-urls');assert.deepEqual(payload,{key,uploadId,partNumbers:[1,2]});return {urls:[url(1),url(2)]};}});
 assert.equal((await sign({key,uploadId},[1,2])).length,2);assert.equal(calls,1);assert.equal(directGeometry(20_000_000_000,64*MiB).count,299);
});


test('one small final part is accepted without widening alternate small geometry',()=>{
 for(const size of [102400,MiB,4928307,5*MiB-1,5*MiB]) assert.deepEqual(directGeometry(size,5*MiB),{size,partBytes:5*MiB,count:1});
 assert.throws(()=>directGeometry(0,5*MiB),/invalid_direct_geometry/);
 assert.throws(()=>directGeometry(102400,64*MiB),/invalid_direct_geometry/);
});
