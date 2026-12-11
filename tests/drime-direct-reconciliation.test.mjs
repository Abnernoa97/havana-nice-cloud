import test from 'node:test';
import assert from 'node:assert/strict';
import {newDirectAuthorization} from '../integrations/drime/direct/authorization.mjs';
import {measuredParts,directRemoteList,reconcileDirect,prepareDirectCompletion,directFinalProof} from '../integrations/drime/direct/reconciliation.mjs';
const MiB=1024*1024,id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',key='uploads/'+id+'/'+other;
const size=64*MiB+64,hash='b'.repeat(64),owner='owner-a',uploadId='fixture';
const remote=[{PartNumber:1,ETag:'"one"',Size:64*MiB},{PartNumber:2,ETag:'"two"',Size:64}];
function harness(){
 let j=newDirectAuthorization({id,owner,sourceHash:hash,size,partBytes:64*MiB,providerSession:{key,uploadId,partBytes:64*MiB,file:{size}},approvedScope:'a'.repeat(64)});
 j.parts={1:{phase:'issued',attempt:other,providerExpiresAt:9999999999999},2:{phase:'issued',attempt:other,providerExpiresAt:9999999999999}};
 let chain=Promise.resolve();
 const transaction=(given,fn)=>{const p=chain.then(async()=>{assert.equal(given,id);let next;const result=await fn({get:async()=>structuredClone(j),put:async v=>{next=structuredClone(v);}});if(next)j=next;return result;});chain=p.catch(()=>{});return p;};
 const args={id,owner,transaction,list:async r=>{assert.deepEqual(r,{key,uploadId});return structuredClone(remote);},clock:()=>100};
 return {args,read:()=>j,change:fn=>{j=fn(j);}};
}
const client={part:1,size:64*MiB,etag:'"one"',sha256:hash};
test('lost response recovered from exact measured remote list without claiming content hash',async()=>{
 const h=harness();const result=await reconcileDirect({...h.args,receipts:[client]});
 assert.equal(result.confirmed.length,2);assert.equal(result.confirmed[1].recovered,true);
 assert.equal(result.confirmed[1].sha256,null);assert.equal(result.contentVerified,false);
 assert.equal(h.read().parts[2].phase,'confirmed');
 const repeat=await reconcileDirect(h.args);assert.equal(repeat.confirmed.length,2);
});
test('missing part does not silently retry; lost list leaves journal intact',async()=>{
 const h=harness();const r=await reconcileDirect({...h.args,list:async()=>[remote[1]]});
 assert.equal(r.confirmed.length,1);assert.equal(r.missing[0].retryAllowed,false);assert.equal(h.read().parts[1].phase,'issued');
 const prior=structuredClone(h.read());await assert.rejects(reconcileDirect({...h.args,list:async()=>{throw Error('network');}}));assert.deepEqual(h.read(),prior);
});
test('missing size, duplicate or wrong size rejected without inventing evidence',async()=>{
 const h=harness();for(const list of [[{PartNumber:1,ETag:'"one"'}],[remote[0],remote[0]],[{...remote[0],Size:1}]]){
  await assert.rejects(reconcileDirect({...h.args,list:async()=>list}));assert.equal(h.read().parts[1].phase,'issued');
 }
 assert.equal(measuredParts(h.read().geometry,[{PartNumber:'2',Size:'64',ETag:'a'.repeat(32)}])[0].Size,64);
});
test('wrong owner and stale snapshot cannot advance receipts',async()=>{
 const h=harness();await assert.rejects(reconcileDirect({...h.args,owner:'wrong',list:async()=>{throw Error('should not list');}}),/not_authorized/);
 await assert.rejects(reconcileDirect({...h.args,list:async()=>{h.change(j=>({...j,parts:{...j.parts,2:{...j.parts[2],attempt:id}}}));return remote;}}),/journal_changed/);
 assert.equal(h.read().parts[1].phase,'issued');
});
test('replay changing a confirmed ETag freezes the session without erasing ledger',async()=>{
 const h=harness();await reconcileDirect(h.args);const r=await reconcileDirect({...h.args,list:async()=>[{...remote[0],ETag:'"overwritten"'},remote[1]]});
 assert.equal(r.status,'conflict');assert.equal(h.read().stage,'conflict');assert.equal(h.read().parts[1].etag,'"one"');
});
test('completion re-lists after freezing; final integrity independently required',async()=>{
 const h=harness();await assert.rejects(prepareDirectCompletion(h.args),/incomplete/);
 await reconcileDirect(h.args);const ready=await prepareDirectCompletion(h.args);
 assert.equal(ready.status,'ready');assert.equal(ready.parts.length,2);assert.equal(ready.contentVerified,false);assert.equal(h.read().stage,'completing');
 const proof={privateEntry:true,verified:true,size,sha256:hash,exactObject:true};
 assert.equal(directFinalProof(h.read(),proof),true);
 for(const p of [{...proof,sha256:'c'.repeat(64)},{...proof,privateEntry:false},{...proof,exactObject:false},{...proof,size:1}])assert.equal(directFinalProof(h.read(),p),false);
});
test('completion detects replay after earlier confirmation',async()=>{
 const h=harness();await reconcileDirect(h.args);const r=await prepareDirectCompletion({...h.args,list:async()=>[{...remote[0],ETag:'"changed"'},remote[1]]});
 assert.equal(r.status,'conflict');assert.equal(h.read().stage,'conflict');
});
test('raw list adapter does not normalize missing size or depend on fixed 5MiB geometry',async()=>{
 const list=directRemoteList({request:async(path,payload)=>{assert.equal(path,'/s3/multipart/get-uploaded-parts');assert.deepEqual(payload,{key,uploadId});return {parts:remote};}});
 assert.deepEqual(await list({key,uploadId}),remote);
});

test('release only stale reserved part proven absent; never alter confirmed part',async()=>{
 const h=harness();h.change(j=>({...j,parts:{1:{phase:'reserved',attempt:id,reservedAt:0},2:j.parts[2]}}));
 const r=await reconcileDirect({...h.args,list:async()=>[remote[1]],clock:()=>120000});
 assert.deepEqual(r.released,[1]);assert.equal(h.read().parts[1],undefined);assert.equal(h.read().parts[2].phase,'confirmed');
});

test('transient incomplete listing preserves accepted receipts and can resume exact session',async()=>{
 const h=harness();await reconcileDirect(h.args);const before=structuredClone(h.read());
 for(const listing of [[],[remote[0]],[remote[1]]]){
  const pending=await reconcileDirect({...h.args,list:async()=>listing});
  assert.equal(pending.status,'pending');assert.deepEqual(h.read(),before);
 }
 const recovered=await reconcileDirect(h.args);
 assert.equal(recovered.status,'reconciled');assert.equal(recovered.confirmed.length,2);
 assert.equal(h.read().stage,'parts');
});
