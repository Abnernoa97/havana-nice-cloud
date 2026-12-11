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


test('real DrimeTransport contract with isolated simulated provider, lost PUT response and recovery',async()=>{
  const {DrimeTransport}=await import('../integrations/drime/transport.mjs');
  const {createHash}=await import('node:crypto');
  const g=geometry(5*MiB+64,5*MiB),parts=new Map(),counts=new Map(),calls=[];
  const data=[new Uint8Array(5*MiB).fill(7),new Uint8Array(64).fill(9)];
  const expectedHash=createHash('sha256').update(data[0]).update(data[1]).digest('hex');
  let completed=false,registered=false;
  const transport=new DrimeTransport('synthetic-server-token',async(url,opts)=>{
    assert.equal(opts.headers.Authorization,'Bearer synthetic-server-token');
    assert.equal(opts.redirect,'manual');
    const u=new URL(url);assert.equal(u.origin,'https://app.drime.cloud');
    const route=u.pathname.replace('/api/v1','');calls.push(route);
    const body=opts.body?JSON.parse(opts.body):null;
    let out;
    if(route==='/s3/multipart/create')out={key,uploadId:s.uploadId,acl:'private'};
    else if(route==='/s3/multipart/batch-sign-part-urls'){
      assert.equal(body.key,key);assert.equal(body.uploadId,s.uploadId);
      out={urls:body.partNumbers.map(n=>make(n))};
    }else if(route==='/s3/multipart/get-uploaded-parts'){
      out={parts:[...parts.values()].map(p=>({PartNumber:p.PartNumber,ETag:p.ETag,Size:p.Size}))};
    }else if(route==='/s3/multipart/complete'){
      assert.deepEqual(body.parts,[...parts.values()].sort((a,b)=>a.PartNumber-b.PartNumber).map(({PartNumber,ETag})=>({PartNumber,ETag})));
      assert.equal(parts.size,2);completed=true;out={};
    }else if(route==='/s3/entries'){
      assert.ok(completed);assert.equal(body.fileHash,expectedHash);assert.equal(body.size,g.size);registered=true;out={fileEntry:{id:987,hash:'synthetic_locator',file_size:g.size}};
    }else if(route==='/file-entries/987/model'){
      assert.ok(registered);out={fileEntry:{id:987,hash:'synthetic_locator',file_size:g.size,workspace_id:0,type:'video',public:false}};
    }else if(route==='/file-entries/987/verify-integrity'){
      assert.ok(registered);assert.equal(body.sha256,expectedHash);const actual=createHash('sha256');for(const p of [...parts.values()].sort((a,b)=>a.PartNumber-b.PartNumber))actual.update(p.bytes);
      const serverHash=actual.digest('hex');out={verified:serverHash===expectedHash,serverHash};
    }else throw Error('unexpected synthetic route '+route);
    return new Response(JSON.stringify({status:'success',...out}),{status:200,headers:{'content-type':'application/json'}});
  });
  const session=await transport.beginPrivateMultipart({name:'synthetic-lab.mp4',size:g.size,mime:'video/mp4'},scope);
  const labSession={...session,geometry:g};
  const grants=await validateBatch(labSession,[1,2],await transport.signParts(session,[1,2]),scope,now);
  const send=async(url,opts)=>{
    assert.equal(new URL(url).hostname,'synthetic-lab.r2.cloudflarestorage.com');
    assert.equal(opts.credentials,'omit');assert.deepEqual(Object.keys(opts.headers),['Content-Type']);
    const part=Number(new URL(url).searchParams.get('partNumber'));
    counts.set(part,(counts.get(part)||0)+1);
    const tag='"'+createHash('md5').update(opts.body).digest('hex')+'"';
    parts.set(part,{PartNumber:part,ETag:tag,Size:opts.body.length,bytes:opts.body});
    if(part===1)throw Error('synthetic connection lost after provider accepted bytes');
    return new Response(null,{status:200,headers:{etag:tag}});
  };
  await assert.rejects(directPut(grants[0],data[0].subarray(0,1),send,now),/invalid_client_request/);
  assert.equal(counts.size,0);
  await assert.rejects(directPut(grants[0],data[0],send,now),/connection lost/);
  // No client ETag was received: the exact local bytes plus independently
  // listed provider ETag can be compared in this MD5-controlled fixture.
  // Real provider checksum semantics must be validated before enabling this recovery.
  const remote=await transport.uploadedParts(session);
  const local={PartNumber:1,ETag:'"'+createHash('md5').update(data[0]).digest('hex')+'"',Size:data[0].length};
  const first=confirmRemotePart(g,local,remote[0]);assert.deepEqual(missingParts(g,[first]),[2]);
  const second=await directPut(grants[1],data[1],send,now);
  const listed=await transport.uploadedParts(session);
  const confirmed=[first,confirmRemotePart(g,second,listed.find(p=>p.PartNumber===2))];
  assert.deepEqual(missingParts(g,confirmed),[]);assert.deepEqual([...counts.entries()],[[1,1],[2,1]]);
  await transport.complete(session,confirmed);
  const identity=await transport.register(session,expectedHash);
  const verified=await transport.verifyContent(identity,expectedHash);
  assert.equal(finalVerified(g,expectedHash,{privateEntry:true,size:identity.size,verified:verified.verified,sha256:expectedHash}),true);
  assert.equal(calls.filter(r=>r==='/s3/multipart/complete').length,1);
  assert.equal(calls.filter(r=>r==='/s3/entries').length,1);
});
