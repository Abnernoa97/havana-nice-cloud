import test from 'node:test';
import assert from 'node:assert/strict';
import {r2Scope} from '../integrations/drime/transport-validation.mjs';
import {createDirectProvider} from '../integrations/drime/direct/provider.mjs';
const MiB=1024*1024,now=Date.parse('2026-12-11T01:00:00Z');
const key='uploads/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222',uploadId='fixture';
const file={name:'fixture.mp4',size:16*MiB+64,mime:'video/mp4',parentId:42};
const grant=n=>({partNumber:n,url:'https://synthetic-lab.r2.cloudflarestorage.com/fixture/'+key+'?partNumber='+n+'&uploadId='+uploadId+'&X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature='+'a'.repeat(64)+'&X-Amz-Date=20261211T010000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host'});
const scope=await r2Scope(grant(1).url,key,1,uploadId);
function harness({acl=null,badScope=false,wrongSize=false}={}){
 let calls=[],aborts=0;
 const parts=[{PartNumber:1,ETag:'"one"',Size:16*MiB},{PartNumber:2,ETag:'"two"',Size:wrongSize?63:64}];
 const transport={request:async(path,body)=>{calls.push(path);switch(path){
 case '/s3/multipart/create':assert.equal(body.parentId,42);return {key,uploadId,acl};
 case '/s3/multipart/batch-sign-part-urls':assert.equal(body.key,key);return {urls:body.partNumbers.map(n=>badScope?{...grant(n),url:grant(n).url.replace('synthetic-lab','different')}:grant(n))};
 case '/s3/multipart/get-uploaded-parts':assert.deepEqual(body,{key,uploadId});return {parts};
 case '/s3/multipart/complete':assert.equal(body.parts.length,2);return {};
 default:throw Error('unexpected path');
 }},abort:async s=>{assert.deepEqual(s,{key,uploadId});aborts++;return {aborted:true};}};
 return {transport,port:createDirectProvider(transport,{enabled:'1',scope,clock:()=>now}),calls,aborts:()=>aborts};
}
test('disabled gate never contacts Drime',()=>{
 const h=harness();assert.throws(()=>createDirectProvider(h.transport,{scope}),/disabled/);assert.equal(h.calls.length,0);
});
test('private service start and exact signing retain alternate geometry without legacy normalization',async()=>{
 const h=harness();const s=await h.port.start(file,16*MiB);assert.equal(s.partBytes,16*MiB);assert.equal(s.version,2);assert.equal(s.approvedScope,scope);assert.doesNotMatch(JSON.stringify(s),/X-Amz/);
 const grants=await h.port.sign(s,[1,2]);assert.equal(grants[0].expectedBytes,16*MiB);assert.equal(grants[1].expectedBytes,64);
 const parts=await h.port.list(s);assert.equal(parts[0].Size,16*MiB);assert.equal(parts[1].Size,64);
 assert.equal((await h.port.complete(s,parts)).contentVerified,false);
});
test('invalid ACL or bucket aborts only the created session',async()=>{
 for(const options of [{acl:'public-read'},{badScope:true}]){
  const h=harness(options);await assert.rejects(h.port.start(file,16*MiB),/private_session_rejected/);assert.equal(h.aborts(),1);
 }
});
test('mismatched size, ETag or scope prevents completion',async()=>{
 const h=harness({wrongSize:true});const s=await h.port.start(file,16*MiB);
 await assert.rejects(h.port.list(s),/size_unverified/);
 await assert.rejects(h.port.sign({...s,approvedScope:'c'.repeat(64)},[1]),/scope_changed/);
 const k=harness(),t=await k.port.start(file,16*MiB);
 await assert.rejects(k.port.complete(t,[{PartNumber:1,ETag:'"bad"'},{PartNumber:2,ETag:'"two"'}]),/completion_conflict/);
 assert.ok(!k.calls.includes('/s3/multipart/complete'));
});

test('checked completion measures one exact list and distinguishes no mutation from lost reply',async()=>{
 const h=harness(),s=await h.port.start(file,16*MiB);
 assert.equal(s.checkedCompletion,'v1');
 const parts=[{PartNumber:1,ETag:'"one"',Size:16*MiB},{PartNumber:2,ETag:'"two"',Size:64}];
 h.calls.length=0;
 assert.deepEqual(await h.port.complete(s,parts,'checked-v1'),{bytesComplete:true,contentVerified:false});
 assert.deepEqual(h.calls,['/s3/multipart/get-uploaded-parts','/s3/multipart/complete']);
 h.calls.length=0;
 assert.deepEqual(await h.port.complete(s,[{...parts[0],ETag:'"wrong"'},parts[1]],'checked-v1'),{bytesComplete:false,notStarted:'conflict'});
 assert.deepEqual(h.calls,['/s3/multipart/get-uploaded-parts']);
 const original=h.transport.request;
 h.transport.request=async(path,body)=>{if(path.endsWith('/get-uploaded-parts'))return {parts:[parts[0]]};return original(path,body);};
 assert.deepEqual(await h.port.complete(s,parts,'checked-v1'),{bytesComplete:false,notStarted:'list_incomplete'});
 h.transport.request=async(path,body)=>{if(path.endsWith('/complete'))throw Error('lost reply');return original(path,body);};
 await assert.rejects(h.port.complete(s,parts,'checked-v1'),/lost reply/);
});

test('opt-in first window uses the same private scope signing call and default start remains URL-free',async()=>{
 const h=harness(),s=await h.port.start(file,16*MiB,true);
 assert.deepEqual(h.calls,['/s3/multipart/create','/s3/multipart/batch-sign-part-urls']);
 assert.deepEqual(s.preparedFirstWindow.map(g=>g.partNumber),[1,2]);
 assert.equal(s.preparedFirstWindow[1].expectedBytes,64);
 const old=await h.port.start(file,16*MiB);
 assert.equal(old.preparedFirstWindow,undefined);assert.doesNotMatch(JSON.stringify(old),/X-Amz/);
});
