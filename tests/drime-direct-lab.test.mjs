import test from 'node:test';
import assert from 'node:assert/strict';
import { r2Scope } from '../integrations/drime/transport-validation.mjs';
import { MiB, geometry, choosePartBytes, partLength, validateGrant, validateBatch, directPut, confirmRemotePart, missingParts, finalVerified } from './fixtures/drime-direct/contract.mjs';
const now=Date.parse('2026-12-11T01:00:00Z');
const key='uploads/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222';
const s={key,uploadId:'synthetic-lab-only',geometry:geometry(16*MiB+64,16*MiB)};
const make=(part=1,change={})=>{const u=new URL('https://synthetic-lab.r2.cloudflarestorage.com/fixture/'+key);for(const [k,v] of Object.entries({'X-Amz-Algorithm':'AWS4-HMAC-SHA256','X-Amz-Signature':'a'.repeat(64),'X-Amz-Date':'20261211T010000Z','X-Amz-Expires':'300','X-Amz-SignedHeaders':'host',partNumber:String(part),uploadId:s.uploadId,...change}))u.searchParams.set(k,v);return {partNumber:part,url:u.href};};
const scope=await r2Scope(make().url,key,1,s.uploadId);
test('immutable session geometry supports decimal 20 GB without large allocations',()=>{
  const g=geometry(20_000_000_000,64*MiB);assert.equal(g.count,299);assert.equal(partLength(g,299),20_000_000_000-298*64*MiB);assert.ok(Object.isFrozen(g));
  assert.equal(choosePartBytes(20_000_000_000),64*MiB);assert.throws(()=>geometry(20_000_000_001,64*MiB));assert.throws(()=>geometry(20_000_000_000,4*MiB));
});
test('batch permits exact approved scope and exact requested part numbers only',async()=>{
  const grants=await validateBatch(s,[1,2],[make(2),make(1)],scope,now);assert.equal(grants.length,2);
  await assert.rejects(validateBatch(s,[1,2],[make(1),make(1)],scope,now));
  await assert.rejects(validateGrant(s,make(1,{uploadId:'other'}),scope,now));
  await assert.rejects(validateGrant(s,{partNumber:2,url:make(1).url},scope,now));
  await assert.rejects(validateGrant(s,{partNumber:1,url:make().url.replace('synthetic-lab','different-bucket')},scope,now));
  await assert.rejects(validateGrant(s,make(1,{'x-amz-acl':'public-read'}),scope,now));
});
test('expired, excessive, invalid date and unsupported signature headers are denied',async()=>{
  for(const change of [{'X-Amz-Expires':'10'},{'X-Amz-Expires':'3600'},{'X-Amz-Date':'20260231T010000Z'},{'X-Amz-SignedHeaders':'authorization;host'}])await assert.rejects(validateGrant(s,make(1,change),scope,now));
  await assert.rejects(validateGrant(s,make(),scope,now+300_000));
});
test('mock client PUT carries only signed URL and bytes, no application credentials',async()=>{
  const g=await validateGrant(s,make(2),scope,now);let calls=0;
  const receipt=await directPut(g,new Uint8Array(64),async(url,init)=>{calls++;assert.equal(url,g.url);assert.equal(init.method,'PUT');assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');assert.deepEqual(Object.keys(init.headers),['Content-Type']);assert.equal(init.body.length,64);return new Response(null,{status:200,headers:{etag:'"part-two"'}});},now);
  assert.equal(calls,1);assert.deepEqual(receipt,{PartNumber:2,ETag:'"part-two"',Size:64});
  await assert.rejects(directPut(g,new Uint8Array(64),async()=>new Response(null,{status:200}),now));
  await assert.rejects(directPut(g,new Uint8Array(64),async()=>new Response(null,{status:403}),now));
});
test('remote confirmation rejects forged, missing or mismatched receipts, preserves out-of-order recovery',()=>{
  const p={PartNumber:2,ETag:'"part-two"',Size:64};
  assert.throws(()=>confirmRemotePart(s.geometry,p,{PartNumber:2,ETag:'"forged"'}));
  assert.throws(()=>confirmRemotePart(s.geometry,p,{...p,Size:63}));
  const confirmed=confirmRemotePart(s.geometry,p,{PartNumber:2,ETag:p.ETag});
  assert.equal(confirmed.sizeMeasured,false);assert.deepEqual(missingParts(s.geometry,[confirmed]),[1]);
  assert.throws(()=>missingParts(s.geometry,[confirmed,confirmed]));
  assert.deepEqual(missingParts(s.geometry,[confirmed,{PartNumber:1,ETag:'"one"',Size:16*MiB}]),[]);
});
test('final catalog gate demands private verified exact bytes and independent SHA-256',()=>{
  const hash='a'.repeat(64),r={privateEntry:true,size:s.geometry.size,verified:true,sha256:hash};
  assert.equal(finalVerified(s.geometry,hash,r),true);
  for(const changes of [{privateEntry:false},{size:r.size-1},{verified:false},{sha256:'b'.repeat(64)}])assert.equal(finalVerified(s.geometry,hash,{...r,...changes}),false);
});
