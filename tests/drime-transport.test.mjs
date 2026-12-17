import test from 'node:test';
import assert from 'node:assert/strict';
import { DrimeTransport, PART_BYTES, normalizeDrimeQuota } from '../integrations/drime/transport.mjs';
const key='uploads/1e4cbca8-165f-4780-9cb7-fc4d8f2e4834/1e4cbca8-165f-4780-9cb7-fc4d8f2e4834';
const url='https://drimestorage.example.r2.cloudflarestorage.com/uploads/test?X-Amz-Signature=synthetic';
const file={name:'test.mp4',size:PART_BYTES+17,mime:'video/mp4',parentId:null};
const hash='a'.repeat(64);
function mock(replies) {
 const calls=[];
 const transport=new DrimeTransport('synthetic-token',async (url,opts)=>{
  calls.push({url,method:opts.method,body:opts.body?JSON.parse(opts.body):null,headers:opts.headers,redirect:opts.redirect});
  const next=replies.shift();
  if(next instanceof Error)throw next;
  return {ok:!next?.http,status:next?.http??200,json:async()=>({status:'success',...next})};
 });
 return {transport,calls};
}
test('simple upload signs a private direct URL and registers only on explicit call',async()=>{
 const {transport,calls}=mock([{key,url,acl:'private'},{fileEntry:{id:9,hash:'abc',file_size:19}}]);
 const s=await transport.begin({name:'test.jpg',size:19,mime:'image/jpeg'});
 assert.equal(s.kind,'simple');assert.equal(calls.length,1);assert.equal(s.url,url);
 assert.deepEqual(await transport.register(s,hash),{provider:'drime',remoteId:'9',remoteHash:'abc',name:'test.jpg',size:19,mimeType:'image/jpeg'});
 assert.equal(calls[1].body.filename,key.split('/').pop());assert.equal(calls[1].body.fileHash,hash);
});
test('multipart recovery uses existing parts, signs missing ones and completes sorted ETags',async()=>{
 const {transport,calls}=mock([{key,uploadId:'u1',acl:'private'},{parts:[{PartNumber:1,ETag:'"one"',Size:PART_BYTES}]},{urls:[{partNumber:2,url}]},{}]);
 const s=await transport.begin(file);
 assert.equal(s.kind,'multipart');
 assert.deepEqual(await transport.uploadedParts(s),[{PartNumber:1,ETag:'"one"',Size:PART_BYTES}]);
 assert.deepEqual(await transport.signParts(s,[2]),[{partNumber:2,url}]);
 await transport.complete(s,[{PartNumber:2,ETag:'"two"'},{PartNumber:1,ETag:'"one"'}]);
 assert.deepEqual(calls[3].body.parts,[{PartNumber:1,ETag:'"one"'},{PartNumber:2,ETag:'"two"'}]);
 assert.equal(calls.length,4);
});
test('ambiguous completion or registration is never automatically retried',async()=>{
 const {transport,calls}=mock([{key,uploadId:'u1',acl:'private'},new Error('network'),new Error('network')]);
 const s=await transport.begin(file);
 await assert.rejects(transport.complete(s,[{PartNumber:1,ETag:'"one"'},{PartNumber:2,ETag:'"two"'}]),/network/);
 await assert.rejects(transport.register(s,hash),/network/);
 assert.equal(calls.length,3);
});
test('reject public uploads, foreign signed URLs and unsafe part data',async()=>{
 const a=mock([{key,url,acl:'public'}]);await assert.rejects(a.transport.begin({...file,size:1}),/non_private/);
 const b=mock([{key,url:'https://evil.example/?X-Amz-Signature=x',acl:'private'}]);await assert.rejects(b.transport.begin({...file,size:1}),/invalid_signed_url/);
 const c=mock([{key,uploadId:'u1',acl:'private'}]);const s=await c.transport.begin(file);
 await assert.rejects(c.transport.signParts(s,[1,1]),/invalid_part_numbers/);
 await assert.rejects(c.transport.complete(s,[{PartNumber:1,ETag:'"one"'}]),/incomplete_upload/);
 assert.equal(c.calls.length,1);
});
test('quota, explicit cancellation and download use fixed official authenticated paths',async()=>{
 const {transport,calls}=mock([{used:100,available:200},{key,uploadId:'u1',acl:'private'},{},{}]);
 assert.deepEqual(await transport.quota(),{connected:true,usedBytes:100,totalBytes:200,availableBytes:100});
 const s=await transport.begin(file);await transport.abort(s);await transport.download('abc','bytes=0-100');
 assert.match(calls[2].url,/multipart\/abort$/);assert.equal(calls[3].headers.Range,'bytes=0-100');
 assert.ok(calls.every(c=>c.url.startsWith('https://app.drime.cloud/api/v1/')&&c.redirect==='manual'));
});
test('invalid downloaded hash, corrupted part size and rejected provider responses fail closed',async()=>{
 const {transport,calls}=mock([{key,uploadId:'u1',acl:'private'},{parts:[{PartNumber:1,ETag:'"one"',Size:1}]},{http:503}]);
 const s=await transport.begin(file);await assert.rejects(transport.uploadedParts(s),/invalid_uploaded_part/);
 await assert.rejects(transport.download('abc,def'),/invalid_file_hash/);
 await assert.rejects(transport.quota(),/provider_http_503/);assert.equal(calls.length,3);
});

test('redirect responses fail closed without forwarding authorization',async()=>{
 const {transport,calls}=mock([{http:302}]);
 await assert.rejects(transport.quota(),/provider_http_302/);
 assert.equal(calls.length,1);assert.equal(calls[0].redirect,'manual');
});

test('root presign omits optional parentId; real folder retains integer ID',async()=>{
 const a=mock([{key,url,acl:'private'},{key,url,acl:'private'}]);
 await a.transport.begin({...file,size:82});
 assert.deepEqual(a.calls[0].body,{filename:'test.mp4',size:82,mime:'video/mp4',extension:'mp4',workspaceId:0});
 await a.transport.begin({...file,size:82,parentId:42});
 assert.equal(a.calls[1].body.parentId,42);
});


test('transport default fetch preserves the runtime global receiver',async()=>{
 const original=globalThis.fetch;
 try {
  let count=0;
  globalThis.fetch=function(url,opts){
   assert.equal(this,globalThis);
   count++;
   return Promise.resolve({ok:true,json:async()=>({status:'success',used:0,available:20})});
  };
  const t=new DrimeTransport('synthetic');
  assert.deepEqual(await t.quota(),{connected:true,usedBytes:0,totalBytes:20,availableBytes:20});
  assert.equal(count,1);
 } finally { globalThis.fetch=original; }
});


test('direct small upload uses authenticated multipart form and verifies the registered name',async()=>{
 const calls=[];
 const bytes=new Uint8Array([1,2,3]);
 const tr=new DrimeTransport('synthetic',async(url,opts)=>{
  calls.push({url,opts});
  return {ok:true,status:201,json:async()=>({status:'success',fileEntry:{id:9,name:'probe.png',hash:'abc',file_size:3}})};
 });
 assert.deepEqual(await tr.uploadSmall({name:'probe.png',size:3,mime:'image/png'},bytes),{provider:'drime',remoteId:'9',remoteHash:'abc',name:'probe.png',size:3,mimeType:'image/png'});
 assert.equal(calls.length,1);
 const {url,opts}=calls[0];
 assert.equal(url,'https://app.drime.cloud/api/v1/uploads');
 assert.equal(opts.redirect,'manual');
 assert.equal(opts.headers.Authorization,'Bearer synthetic');
 assert.equal(opts.headers['Content-Type'],undefined);
 assert.equal(opts.body.get('workspaceId'),'0');
 assert.equal(opts.body.get('parentId'),'');
 assert.equal(opts.body.get('file').name,'probe.png');
 assert.deepEqual(new Uint8Array(await opts.body.get('file').arrayBuffer()),bytes);
 await assert.rejects(tr.uploadSmall({name:'other.png',size:3,mime:'image/png'},bytes),/invalid_registered_entry/);
 assert.equal(calls.length,2);
 await assert.rejects(tr.uploadSmall({name:'probe.png',size:4,mime:'image/png'},bytes),/invalid_size/);
 assert.equal(calls.length,2);
});
test('missing or public presign ACL still fails closed',async()=>{
 for(const acl of [undefined,null,'public','public-read']) {
  const a=mock([{key,url,acl}]);
  await assert.rejects(a.transport.begin({...file,size:82}),/non_private_upload/);
  assert.equal(a.calls.length,1);
 }
});

test('download follows bounded HTTPS provider redirects without forwarding API credentials',async()=>{
 const calls=[];
 const urls=['https://app.drime.cloud/api/v1/file-entries/download/abc','https://storage.drime.cloud/download/probe','https://drimestorage.example.r2.cloudflarestorage.com/files/probe?X-Amz-Signature=synthetic'];
 const t=new DrimeTransport('synthetic-secret',async(url,opts)=>{
  calls.push({url,opts});
  const i=calls.length-1;
  return i<2?new Response(null,{status:302,headers:{Location:urls[i+1]}}):new Response('probe',{status:206});
 });
 const r=await t.download('abc','bytes=0-4');
 assert.equal(await r.text(),'probe');
 assert.deepEqual(calls.map(c=>c.url),urls);
 assert.equal(calls[0].opts.headers.Authorization,'Bearer synthetic-secret');
 for(const c of calls.slice(1))assert.equal(c.opts.headers.Authorization,undefined);
 assert.ok(calls.every(c=>c.opts.redirect==='manual'&&c.opts.headers.Range==='bytes=0-4'));
});
test('download rejects unsafe destinations and limits redirect chains',async()=>{
 for(const location of ['http://storage.drime.cloud/probe','https://drime.cloud.evil.example/probe','https://user:pass@storage.drime.cloud/probe','https://storage.drime.cloud:8443/probe','https://example.r2.cloudflarestorage.com/unsigned','https://evil.example/probe']){
  let count=0;
  const t=new DrimeTransport('secret',async()=>{count++;return new Response(null,{status:302,headers:{Location:location}})});
  await assert.rejects(t.download('abc'),/download_redirect_untrusted/);
  assert.equal(count,1);
 }
 let count=0;
 const t=new DrimeTransport('secret',async()=>{count++;return new Response(null,{status:302,headers:{Location:'https://app.drime.cloud/loop'}})});
 await assert.rejects(t.download('abc'),/download_redirect_limit/);
 assert.equal(count,4);
});

test('multipart authorization probe aborts its own session even when ACL is missing or non-private',async()=>{
 for(const acl of ['private',undefined,null,'public-read','public','unrecognized']){
  const {transport,calls}=mock([{key,uploadId:'own-session',acl},{}]);
  const result=await transport.probeMultipart(file);
  assert.deepEqual(result,{ready:acl==='private',aborted:true,acl:['private','public-read','public'].includes(acl)?acl:acl===undefined?'missing':acl===null?'null':'other'});
  assert.equal(calls.length,2);
  assert.match(calls[1].url,/multipart\/abort$/);
  assert.deepEqual(calls[1].body,{key,uploadId:'own-session'});
 }
 const a=mock([{key,uploadId:'own-session',acl:'private'},{http:503}]);
 assert.deepEqual(await a.transport.probeMultipart(file),{ready:false,aborted:false,acl:'private'});
});

test('experimental multipart fixture cannot be used for arbitrary files and keeps the normal ACL guard',async()=>{
 const t=mock([{key,uploadId:'own-session',acl:'other'}]);
 const name='HAVANA-DRIME-TEST-1e4cbca8-165f-4780-9cb7-fc4d8f2e4834-multipart.mp4';
 await assert.rejects(t.transport.beginSyntheticMultipart({name:'personal.mp4',size:PART_BYTES+64,mime:'video/mp4'}),/invalid_test_fixture/);
 const s=await t.transport.beginSyntheticMultipart({name,size:PART_BYTES+64,mime:'video/mp4'});
 assert.equal(s.acl,'other');assert.equal(t.calls[0].body.relativePath,name);assert.equal(t.calls[0].body.parentId,0);
 const a=mock([{key,uploadId:'own-session',acl:'other'}]);await assert.rejects(a.transport.begin({name,size:PART_BYTES+64,mime:'video/mp4'}),/non_private_upload/);
});
test('synthetic part PUT and unsigned privacy check do not forward the API token',async()=>{
 const calls=[];const name='HAVANA-DRIME-TEST-1e4cbca8-165f-4780-9cb7-fc4d8f2e4834-multipart.mp4';
 const s={file:{filename:name,size:PART_BYTES+64},key,uploadId:'own-session'};
 const t=new DrimeTransport('secret',async(u,o)=>{calls.push({u,o});return o.method==='PUT'?new Response(null,{status:200,headers:{ETag:'"tag"'}}):new Response(null,{status:403});});
 assert.deepEqual(await t.putSyntheticPart(s,{url,partNumber:2},new Uint8Array(64)),{PartNumber:2,ETag:'"tag"'});
 assert.deepEqual(await t.checkUnsignedSyntheticObject(s,{url}),{blocked:true,status:403,errorKind:'none'});
 assert.ok(calls.every(x=>!x.o.headers?.Authorization));assert.equal(new URL(calls[1].u).search,'');
});

test('unsigned probe distinguishes authentication-required 400 from generic 400',async()=>{
 const name='HAVANA-DRIME-TEST-1e4cbca8-165f-4780-9cb7-fc4d8f2e4834-multipart.mp4';const s={file:{filename:name,size:PART_BYTES+64},key,uploadId:'own-session'};
 for(const [xml,blocked] of [['<Error><Code>MissingAuthorizationCredential</Code></Error>',true],['<Error><Code>InvalidArgument</Code><Message>Authorization header is required.</Message></Error>',true],['<Error><Code>InvalidArgument</Code><Message>Invalid Argument: Authorization</Message></Error>',true],['<Error><Code>InvalidArgument</Code><Message>Invalid bucket</Message></Error>',false],['<Error><Code>InvalidBucketName</Code></Error>',false],['not xml',false]]){
  const t=new DrimeTransport('secret',async()=>new Response(xml,{status:400}));
  assert.deepEqual(await t.checkUnsignedSyntheticObject(s,{url}),{blocked,status:400,errorKind:blocked?'authentication_required':xml.includes('<Code>InvalidArgument</Code>')?'invalid_argument_other':xml.includes('<Code>')?'other_xml_error':'unclassified_400'});
 }
});
test('anonymous entry probe never sends credentials or follows a signed redirect',async()=>{
 const name='HAVANA-DRIME-TEST-1e4cbca8-165f-4780-9cb7-fc4d8f2e4834-multipart.mp4';const e={name,remoteHash:'abc'};
 for(const [status,location,blocked] of [[401,null,true],[302,'/login',true],[302,url,false],[200,null,false]]){
  let calls=0;const t=new DrimeTransport('secret',async(u,o)=>{calls++;assert.equal(o.headers.Authorization,undefined);assert.equal(o.redirect,'manual');return new Response(null,{status,headers:location?{Location:location}:{}})});
  assert.deepEqual(await t.checkAnonymousSyntheticEntry(e,name),{status,blocked});assert.equal(calls,1);
 }
});

test('privacy probe observes only the actual successful signed GET target',async()=>{
 const calls=[]; const signed='https://example.r2.cloudflarestorage.com/bucket/probe?X-Amz-Signature=synthetic';
 const t=new DrimeTransport('synthetic',async(u,o)=>{calls.push({u,o});return calls.length===1?new Response(null,{status:302,headers:{Location:signed}}):new Response('data',{status:200});});
 let observed;const r=await t.download('abc',undefined,u=>{observed=u;});assert.equal(await r.text(),'data');assert.equal(observed,signed);assert.equal(calls[1].o.headers.Authorization,undefined);
 const direct=new DrimeTransport('synthetic',async()=>new Response('data',{status:200}));let invoked=false;await direct.download('abc',undefined,()=>{invoked=true;});assert.equal(invoked,false);
});
test('unsigned GET does not accept a multipart PUT URL or generic 400',async()=>{
 const name='HAVANA-DRIME-TEST-1e4cbca8-165f-4780-9cb7-fc4d8f2e4834-multipart.mp4';const s={file:{filename:name,size:PART_BYTES+64}};
 let calls=0;const t=new DrimeTransport('secret',async()=>{calls++;return new Response('<Error><Code>InvalidArgument</Code><ArgumentName>X-Amz-Credential</ArgumentName></Error>',{status:400});});
 await assert.rejects(t.checkUnsignedSyntheticObject(s,{url:url+'&uploadId=probe&partNumber=1'}),/invalid_signed_url/);assert.equal(calls,0);
 assert.deepEqual(await t.checkUnsignedSyntheticObject(s,{url}),{blocked:true,status:400,errorKind:'authentication_required'});
});

test('invalid-signature negative control changes only signature and rejects only authentication HTTP statuses',async()=>{
 const name='HAVANA-DRIME-TEST-1e4cbca8-165f-4780-9cb7-fc4d8f2e4834-multipart.mp4';const s={file:{filename:name,size:PART_BYTES+64}};
 const signed='https://example.r2.cloudflarestorage.com/bucket/probe?X-Amz-Credential=a%2Fb&X-Amz-Signature='+'a'.repeat(64)+'&response-content-type=video%2Fmp4';
 for(const status of [403,401,400,404,200,206,302]){
  const t=new DrimeTransport('secret',async(u,o)=>{assert.equal(u,signed.replace('a'.repeat(64),'0'+'a'.repeat(63)));assert.equal(o.headers,undefined);assert.equal(o.redirect,'manual');assert.equal(o.method,'GET');return new Response(null,{status});});
  assert.deepEqual(await t.checkInvalidSyntheticSignature(s,{url:signed}),{blocked:status===401||status===403,status});
 }
});


test('Drime permanent delete verifies exact catalog identity and confirms remote absence',async()=>{
 const identity={remoteId:'9',remoteHash:'abc',size:82};
 const entry={id:9,hash:'abc',file_size:82,workspace_id:0,type:'image'};
 let calls=[];
 const transport=new DrimeTransport('secret',async(url,opts)=>{
   calls.push({url,method:opts.method,body:opts.body});
   if(calls.length===1)return new Response(JSON.stringify({status:'success',fileEntry:entry}));
   if(calls.length===2)return new Response(JSON.stringify({status:'success'}));
   return new Response(null,{status:404});
 });
 assert.deepEqual(await transport.deleteVerifiedEntry(identity),{deleted:true});
 assert.equal(calls.length,3);
 assert.match(calls[0].url,/\/file-entries\/9\/model\?workspaceId=0$/);
 assert.equal(calls[0].method,'GET');
 assert.equal(calls[1].method,'POST');
 assert.deepEqual(JSON.parse(calls[1].body),{entryIds:[9],deleteForever:true});
 assert.equal(calls[2].url,calls[0].url);
 for(const altered of [{...entry,hash:'foreign'},{...entry,id:8},{...entry,workspace_id:1},{...entry,type:'folder'},{...entry,file_size:83}]){
   calls=[];
   const t=new DrimeTransport('secret',async(url,opts)=>{calls.push(opts.method);return new Response(JSON.stringify({status:'success',fileEntry:altered}));});
   await assert.rejects(t.deleteVerifiedEntry(identity),/catalog_identity_mismatch/);
   assert.deepEqual(calls,['GET']);
 }
 const invalid=new DrimeTransport('secret',async()=>{throw Error('unexpected network');});
 await assert.rejects(invalid.deleteVerifiedEntry({...identity,remoteId:'9/other'}),/invalid_catalog_identity/);
 for(const status of [200,403,500]){
   let n=0;
   const t=new DrimeTransport('secret',async()=>{n++;return n===1?new Response(JSON.stringify({status:'success',fileEntry:entry})):n===2?new Response(JSON.stringify({status:'success'})):new Response(status===200?JSON.stringify({status:'success',fileEntry:entry}):null,{status});});
   await assert.rejects(t.deleteVerifiedEntry(identity),/drime_delete_unconfirmed/);
   assert.equal(n,3);
 }
});


test('Drime thumbnails use verified entry metadata and bounded private signed fetches',async()=>{
 const identity={remoteId:'9',remoteHash:'abc',size:82};
 const signed='https://example.r2.cloudflarestorage.com/bucket/thumb.jpg?X-Amz-Signature=synthetic';
 const entry={id:9,hash:'abc',file_size:82,workspace_id:0,type:'image',thumbnail_url:signed};
 for(const scenario of ['ok','missing','foreign','unsafe','svg','oversize','unknown_length_oversize','redirect']){
  const calls=[];
  const t=new DrimeTransport('secret',async(u,o)=>{
   calls.push({u,o});
   if(calls.length===1)return new Response(JSON.stringify({status:'success',fileEntry:{...entry,...(scenario==='missing'?{thumbnail_url:null}:scenario==='foreign'?{hash:'foreign'}:scenario==='unsafe'?{thumbnail_url:'https://evil.example/file'}:{})}}));
   assert.equal(u,signed);assert.equal(o.headers,undefined);assert.equal(o.redirect,'manual');
   return new Response(scenario==='unknown_length_oversize'?new Uint8Array(1024*1024+1):new Uint8Array([1,2,3]),{status:scenario==='redirect'?302:200,headers:{'content-type':scenario==='svg'?'image/svg+xml':'image/jpeg',...(scenario==='oversize'?{'content-length':String(1024*1024+1)}:{}),'set-cookie':'secret'}});
  });
  if(['foreign','unsafe'].includes(scenario)){await assert.rejects(t.readThumbnail(identity));assert.equal(calls.length,1);continue;}
  const r=await t.readThumbnail(identity);
  assert.equal(r.status,scenario==='ok'?200:scenario==='missing'?404:502);
  assert.equal(calls.length,scenario==='missing'?1:2);
  if(scenario==='ok'){assert.deepEqual(new Uint8Array(await r.arrayBuffer()),new Uint8Array([1,2,3]));assert.equal(r.headers.get('set-cookie'),null);}
 }
});


test('private real upload requires explicit ACL and checks provider SHA-256 before admitting data',async()=>{
 const calls=[];
 const t=new DrimeTransport('secret',async(u,o)=>{
  calls.push({u,o});
  const d=calls.length===1?{status:'success',key,uploadId:'test',acl:null}:{status:'success'};
  return new Response(JSON.stringify(d));
 });
 await assert.rejects(t.beginPrivateMultipart({name:'video.mp4',size:PART_BYTES+64,mime:'video/mp4'}),/non_private_upload/);
 assert.equal(calls.length,2);assert.match(calls[1].u,/multipart\/abort$/);
 const identity={remoteId:'9',remoteHash:'abc',size:82};
 const remote={...identity,name:'photo.jpg',mimeType:'image/jpeg'};
 const entry={id:9,hash:'abc',file_size:82,workspace_id:0,type:'image',public:false,name:remote.name,mime:remote.mimeType};
 for(const [publicValue,hash,success] of [[false,'a'.repeat(64),true],[false,'b'.repeat(64),false]]){
  const reqs=[];const x=new DrimeTransport('secret',async(u,o)=>{reqs.push({u,o});return new Response(JSON.stringify(reqs.length===1?{status:'success',fileEntry:{...entry,public:publicValue}}:{status:'success',verified:true,serverHash:hash}));});
  assert.deepEqual(await x.verifyContent(identity,'a'.repeat(64)),{verified:success});
  assert.match(reqs[1].u,/verify-integrity$/);assert.deepEqual(JSON.parse(reqs[1].o.body),{sha256:'a'.repeat(64)});
 }
 const open=new DrimeTransport('secret',async()=>new Response(JSON.stringify({status:'success',fileEntry:{...entry,public:true}})));
 await assert.rejects(open.verifyPrivateEntry(remote),/private_entry_unverified/);
 const absent=new DrimeTransport('secret',async()=>new Response(null,{status:404}));
 assert.deepEqual(await absent.confirmEntryAbsent(identity),{deleted:true});
});


test('self-generated Drime thumbnail is an independent verified private object, never the original',async()=>{
 const {createHash}=await import('node:crypto');
 const bytes=Uint8Array.from([255,216,1,2,255,217]);
 const original={remoteId:'9',remoteHash:'original',size:5000000};
 const thumb={remoteId:'10',remoteHash:'thumb',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
 const parent={id:9,hash:'original',file_size:original.size,workspace_id:0,type:'video',public:false};
 const entry={id:10,hash:'thumb',file_size:thumb.size,workspace_id:0,type:'image',public:false,name:'HAVANA-DRIME-THUMB-9.jpg',mime:'image/jpeg'};
 for(const scenario of ['ok','binary_jpeg','binary_bad_hash','binary_bad_bytes','public_parent','public_thumb','foreign_name','foreign_hash','wrong_mime','bad_bytes','bad_checksum','same_object','oversize']){
  const calls=[];
  const t=new DrimeTransport('secret',async(u,o)=>{
   calls.push(u);
   if(calls.length===1)return Response.json({status:'success',fileEntry:{...parent,public:scenario==='public_parent'}});
   if(calls.length===2)return Response.json({status:'success',fileEntry:{...entry,...(scenario==='public_thumb'?{public:true}:scenario==='foreign_name'?{name:'HAVANA-DRIME-THUMB-8.jpg'}:scenario==='foreign_hash'?{hash:'other'}:scenario==='wrong_mime'?{mime:'image/png'}:{})}});
   assert.match(u,/file-entries\/download\/thumb$/);
   return new Response(['bad_bytes','binary_bad_bytes'].includes(scenario)?new Uint8Array([1,2,3,4,5,6]):bytes,{headers:{'content-type':scenario.startsWith('binary_')?'application/octet-stream':'image/jpeg','set-cookie':'secret'}});
  });
  const target=scenario==='same_object'?{...thumb,remoteId:original.remoteId}:scenario==='oversize'?{...thumb,size:128*1024+1}:['bad_checksum','binary_bad_hash'].includes(scenario)?{...thumb,sha256:'a'.repeat(64)}:thumb;
  if(['public_parent','public_thumb','foreign_name','foreign_hash','wrong_mime','same_object','oversize'].includes(scenario)){
   await assert.rejects(t.readStoredThumbnail(original,target));
   assert.ok(calls.length<=2);continue;
  }
  const result=await t.readStoredThumbnail(original,target);
  assert.equal(result.status,['ok','binary_jpeg'].includes(scenario)?200:502);
  if(['ok','binary_jpeg'].includes(scenario)){assert.equal(result.headers.get('content-type'),'image/jpeg');assert.deepEqual(new Uint8Array(await result.arrayBuffer()),bytes);assert.equal(result.headers.get('set-cookie'),null);}
  assert.equal(calls.length,3);
 }
});

test('synthetic independent thumbnail probe verifies and cleans only its own entry',async()=>{
 const {probeStoredThumbnail}=await import('../integrations/drime/thumbnail-probe.mjs');
 const original={remoteId:'9',remoteHash:'original',name:'HAVANA-DRIME-TEST-12345678-1234-1234-1234-123456789abc.jpg',size:6};
 const bytes=Uint8Array.from([255,216,1,2,255,217]);
 for(const scenario of ['ok','unreadable','public_parent','same_id','foreign_name','cleanup_failed','ambiguous_upload']){
  const deleted=[];let uploads=0;
  const t={
   async verifyCatalogEntry(e){return {name:e.name,public:scenario==='public_parent'};},
   async uploadSmall(file,body){uploads++;assert.equal(file.name,'HAVANA-DRIME-THUMB-9.jpg');assert.deepEqual([...body],[255,216,255,254,0,4,72,78,1,2,255,217]);if(scenario==='ambiguous_upload')throw Error('network');return {remoteId:scenario==='same_id'?'9':'10',remoteHash:'thumb',name:scenario==='foreign_name'?'foreign.jpg':file.name,size:body.length};},
   async readStoredThumbnail(parent,thumb){assert.equal(parent.remoteId,'9');assert.match(thumb.sha256,/^[a-f0-9]{64}$/);return scenario==='unreadable'?new Response(null,{status:502}):new Response(new Uint8Array(12),{headers:{'content-length':'12'}});},
   async deleteVerifiedEntry(e){deleted.push(e.remoteId);return {deleted:scenario!=='cleanup_failed'};}
  };
  const r=await probeStoredThumbnail(t,original,bytes);
  assert.equal(r.attempted,scenario!=='public_parent');
  assert.equal(r.verified,['ok','cleanup_failed'].includes(scenario));
  assert.equal(r.cleaned,['ok','unreadable','public_parent'].includes(scenario));
  assert.deepEqual(deleted,['ok','unreadable','cleanup_failed'].includes(scenario)?['10']:[]);
  assert.equal(uploads,scenario==='public_parent'?0:1);
 }
});


test('unverified binary vendor thumbnail remains rejected',async()=>{const transport=new DrimeTransport('secret');const r=await transport.readBoundedThumbnailResponse(new Response(Uint8Array.from([255,216,1,2,255,217]),{headers:{'content-type':'application/octet-stream'}}),128*1024);assert.equal(r.status,502);});


test('R2 null ACL requires a previously verified exact bucket, key and multipart binding',async()=>{
 const {createHash}=await import('node:crypto');
 const host='https://account.r2.cloudflarestorage.com';
 const scope=createHash('sha256').update(host+'/bucket').digest('hex');
 const signature='a'.repeat(64);
 const partUrl=(n=1,bucket='bucket',object=key,id='own-session')=>host+'/'+bucket+'/'+object+'?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature='+signature+'&uploadId='+id+'&partNumber='+n;
 const make=(acl,firstUrl=partUrl(),nextUrl=partUrl(2))=>{
  const calls=[];let signs=0;
  const transport=new DrimeTransport('secret',async(u,o)=>{
   calls.push({u,o});
   if(u.endsWith('/create'))return Response.json({status:'success',key,uploadId:'own-session',acl});
   if(u.endsWith('/batch-sign-part-urls')){const numbers=JSON.parse(o.body).partNumbers;return Response.json({status:'success',urls:[{partNumber:numbers[0],url:signs++===0?firstUrl:nextUrl}]});}
   if(u.endsWith('/abort'))return Response.json({status:'success'});
   if(o.method==='PUT')return new Response(null,{status:200,headers:{ETag:'"ok"'}});
   throw Error('unexpected_request');
  });
  return {transport,calls};
 };
 const spec={name:'movie.mp4',size:PART_BYTES+64,mime:'video/mp4'};
 const good=make(null);
 const s=await good.transport.beginPrivateMultipart(spec,scope);
 assert.equal(s.r2Scope,scope);
 assert.ok(good.calls.every(x=>x.o.method!=='PUT'));
 assert.deepEqual(await good.transport.putPrivatePart(s,2,new Uint8Array(64),scope),{PartNumber:2,ETag:'"ok"'});
 assert.equal(good.calls.filter(x=>x.o.method==='PUT').length,1);
 assert.ok(good.calls.filter(x=>x.o.method==='PUT').every(x=>!x.o.headers.Authorization));
 await assert.rejects(good.transport.putPrivatePart(s,2,new Uint8Array(64),undefined),/private_r2_policy_changed/);
 for(const [acl,proof,first] of [[null,undefined,partUrl()],[undefined,scope,partUrl()],['public-read',scope,partUrl()],[null,'b'.repeat(64),partUrl()],[null,scope,partUrl(1,'wrong-bucket')],[null,scope,partUrl(2)],[null,scope,partUrl(1,'bucket',key,'wrong-session')],[null,scope,partUrl()+'&partNumber=1'],[null,scope,partUrl()+'&x-amz-acl=public-read']]){
  const bad=make(acl,first);await assert.rejects(bad.transport.beginPrivateMultipart(spec,proof),/non_private_upload_aborted/);
  assert.ok(bad.calls.at(-1).u.endsWith('/abort'));assert.ok(bad.calls.every(x=>x.o.method!=='PUT'));
 }
 const changed=make(null,partUrl(),partUrl(2,'wrong-bucket'));
 const session=await changed.transport.beginPrivateMultipart(spec,scope);
 await assert.rejects(changed.transport.putPrivatePart(session,2,new Uint8Array(64),scope),/private_r2_scope_changed/);
 assert.ok(changed.calls.every(x=>x.o.method!=='PUT'));
 const probe=make(null);
 assert.deepEqual(await probe.transport.probeMultipart(spec,scope),{ready:true,aborted:true,acl:'null'});
 assert.ok(probe.calls.at(-1).u.endsWith('/abort'));
 const download=host+'/bucket/'+key+'?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature='+signature;
 assert.equal(await good.transport.r2DownloadScope(s,download),scope);
 await assert.rejects(good.transport.r2DownloadScope(s,partUrl()),/invalid_r2_scope/);
});


test('quota ceiling is not free bytes, including over-quota and string API values',()=>{
 assert.deepEqual(normalizeDrimeQuota({used:'5',available:'20'}),{connected:true,usedBytes:5,totalBytes:20,availableBytes:15});
 assert.deepEqual(normalizeDrimeQuota({used:25,available:20}),{connected:true,usedBytes:25,totalBytes:20,availableBytes:0});
 assert.equal(normalizeDrimeQuota({used:null,available:20}),null);
 assert.equal(normalizeDrimeQuota({used:1,available:-1}),null);
});


test('legacy provider completion receipts can omit size; reject explicit mismatches and duplicate part numbers',async()=>{
 const md5='a'.repeat(32);
 const a=mock([{key,uploadId:'u1',acl:'private'},{parts:[{PartNumber:'1',ETag:md5},{PartNumber:2,ETag:'"two"',Size:'64'}]}]);
 const session=await a.transport.begin({name:'movie.mp4',size:PART_BYTES+64,mime:'video/mp4'});
 assert.deepEqual(await a.transport.uploadedParts(session),[{PartNumber:1,ETag:'"'+md5+'"',Size:PART_BYTES},{PartNumber:2,ETag:'"two"',Size:64}]);
 for(const parts of [[{PartNumber:1,ETag:'"one"',Size:1}],[{PartNumber:1,ETag:'"one"',Size:null}],[{PartNumber:1,ETag:'bad tag'}],[{PartNumber:1,ETag:'"one"'},{PartNumber:'1',ETag:'"two"'}],[{PartNumber:3,ETag:'"three"'}]]){
 const b=mock([{key,uploadId:'u1',acl:'private'},{parts}]);const ss=await b.transport.begin({name:'movie.mp4',size:PART_BYTES+64,mime:'video/mp4'});await assert.rejects(b.transport.uploadedParts(ss),/invalid_uploaded_part/);
 }
});

test('batch signing preserves explicit part identities even with reversed provider ordering',async()=>{
 const parts=Array.from({length:8},(_,i)=>i+1);
 const response=parts.slice().reverse().map(partNumber=>({partNumber,url:url+'&partNumber='+partNumber}));
 const {transport,calls}=mock([{key,uploadId:'u1',acl:'private'},{urls:response}]);
 const s=await transport.begin({...file,size:8*PART_BYTES});
 const signed=await transport.signParts(s,parts);
 assert.deepEqual(signed,response);
 assert.equal(calls.length,2);
 assert.match(calls[1].url,/batch-sign-part-urls$/);
 assert.deepEqual(calls[1].body.partNumbers,parts);
 assert.equal(new Set(signed.map(x=>x.partNumber)).size,8);
});

test('batch signing rejects invalid requests locally and malformed provider replies without retry',async()=>{
 const {transport,calls}=mock([{key,uploadId:'u1',acl:'private'}]);
 const s=await transport.begin({...file,size:10*PART_BYTES});
 for(const parts of [[],[0],[1,1],[11],[1.5],Array.from({length:9},(_,i)=>i+1)]){
  await assert.rejects(transport.signParts(s,parts),/invalid_part_numbers/);
 }
 assert.equal(calls.length,1);
 for(const urls of [
  [{partNumber:1,url}],
  [{partNumber:1,url},{partNumber:1,url}],
  [{partNumber:1,url},{partNumber:3,url}],
  [{partNumber:1,url},{partNumber:2,url:'https://evil.example/?X-Amz-Signature=synthetic'}]
 ]){
  const candidate=mock([{key,uploadId:'u1',acl:'private'},{urls}]);
  const session=await candidate.transport.begin(file);
  await assert.rejects(candidate.transport.signParts(session,[1,2]),/invalid_signed_parts|unexpected_part|invalid_signed_url/);
  assert.equal(candidate.calls.length,2);
 }
});

test('private batch scope validates each signed URL independently before any PUT',async()=>{
 const {createHash}=await import('node:crypto');
 const host='https://account.r2.cloudflarestorage.com',bucket='bucket',uploadId='own-session';
 const scope=createHash('sha256').update(host+'/'+bucket).digest('hex');
 const signature='a'.repeat(64);
 const partUrl=(n,b=bucket,k=key,id=uploadId)=>host+'/'+b+'/'+k+'?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature='+signature+'&uploadId='+id+'&partNumber='+n;
 const validate=async urls=>{
  const {transport,calls}=mock([{key,uploadId,acl:'private'},{urls}]);
  const session=await transport.begin({...file,size:3*PART_BYTES});
  const signed=await transport.signParts(session,[1,2,3]);
  const checks=await Promise.all(signed.map(p=>transport.r2PartScope(session,p)));
  assert.equal(calls.length,2);
  assert.ok(calls.every(c=>c.method!=='PUT'));
  return checks.every(x=>x===scope);
 };
 const good=[3,2,1].map(partNumber=>({partNumber,url:partUrl(partNumber)}));
 assert.equal(await validate(good),true);
 const replace=url=>good.map(p=>p.partNumber===2?{...p,url}:p);
 assert.equal(await validate(replace(partUrl(2,'other-bucket'))),false);
 for(const bad of [partUrl(1),partUrl(2,bucket,key,'other-session'),partUrl(2)+'&partNumber=2',partUrl(2)+'&x-amz-acl=public-read',partUrl(2,bucket,key.replaceAll('1e4cbca8','2e4cbca8'))]){
  await assert.rejects(validate(replace(bad)),/invalid_r2_scope/);
 }
});


test('direct original identity uses the private Drime model, rejects mismatch and reserved derivatives',async()=>{
 const identity={remoteId:'9',remoteHash:'abc',size:82};
 const entry={id:9,hash:'abc',file_size:82,workspace_id:0,type:'image',public:false,name:'photo.jpg',mime:'image/jpeg',deleted_at:null,is_deleted:false};
 const resolve=async e=>new DrimeTransport('secret',async(url,opts)=>{assert.match(url,/\/file-entries\/9\/model\?workspaceId=0$/);assert.equal(opts.headers.Authorization,'Bearer secret');return Response.json({status:'success',fileEntry:e});}).resolveOriginal(identity);
 assert.deepEqual(await resolve(entry),{name:'photo.jpg',mimeType:'image/jpeg'});
 for(const change of [{id:10},{hash:'foreign'},{file_size:83},{workspace_id:1},{public:true},{deleted_at:'now'},{is_deleted:true},{name:'HAVANA-DRIME-THUMB-9.jpg'},{name:'HAVANA-DRIME-PREVIEW-9.jpg'},{mime:'text/html'}])await assert.rejects(()=>resolve({...entry,...change}));
});


test('bounded derivative failures retain actual HTTP status and only safe retry header',async()=>{
 const transport=new DrimeTransport('synthetic-token');
 for(const status of [401,403,404,408,429,500,502,503,504]){
  const r=await transport.readBoundedThumbnailResponse(new Response('private error body',{status,headers:{'retry-after':'7','location':'https://example.invalid/private','set-cookie':'secret'}}),128*1024);
  assert.equal(r.status,status);assert.equal(r.headers.get('retry-after'),status===429?'7':null);
  assert.equal(r.headers.get('location'),null);assert.equal(r.headers.get('set-cookie'),null);assert.equal(await r.text(),'');
 }
});

 test('original streaming deadline protects headers without cancelling the response body',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let signal,body;
  const transport=new DrimeTransport('synthetic',async(_url,init)=>{
    signal=init.signal;
    return new Response(new ReadableStream({start(controller){body=controller;}}));
  });
  const response=await transport.download('abc',undefined,undefined,true);
  t.mock.timers.tick(13000);
  assert.equal(signal.aborted,false);
  body.enqueue(new TextEncoder().encode('late image bytes'));body.close();
  assert.equal(await response.text(),'late image bytes');
 });

 test('stored thumbnail failure telemetry distinguishes missing parent, derivative model and download without extra requests',async()=>{
 const original={remoteId:'9',remoteHash:'original',size:5000000};
 const thumbnail={remoteId:'10',remoteHash:'thumb',size:6,sha256:'a'.repeat(64)};
 const parent={id:9,hash:'original',file_size:original.size,workspace_id:0,type:'image',public:false};
 const entry={id:10,hash:'thumb',file_size:6,workspace_id:0,type:'image',public:false,name:'HAVANA-DRIME-THUMB-9.jpg',mime:'image/jpeg'};
 for(const [failed,stage] of [[1,'parent-model'],[2,'thumbnail-model'],[3,'thumbnail-download']]){
  let calls=0;const reports=[];
  const t=new DrimeTransport('secret',async()=>{calls++;if(calls===failed)return new Response(null,{status:404});return Response.json({status:'success',fileEntry:calls===1?parent:entry});});
  try{const r=await t.readStoredThumbnail(original,thumbnail,undefined,(...args)=>reports.push(args));assert.equal(r.status,404);}
  catch(e){assert.match(e.message,/provider_http_404/);}
  assert.equal(calls,failed);assert.deepEqual(reports,[[stage,404]]);
 }
 });

test('D3 combined direct thumbnail verifies one live private model before a single bounded thumbnail fetch',async()=>{
 const {readFileSync}=await import('node:fs');
 const {stripTypeScriptTypes}=await import('node:module');
 const {canonicalInlineMime}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync(new URL('../integrations/drime/delivery.ts',import.meta.url),'utf8'),{mode:'strip'})).toString('base64'));
 const id={remoteId:'9',remoteHash:'source',size:82};
 const signed='https://example.r2.cloudflarestorage.com/bucket/thumb.jpg?X-Amz-Signature=synthetic';
 const e={id:9,hash:'source',file_size:82,workspace_id:0,type:'image',public:false,name:'photo.jpg',mime:'image/jpeg',deleted_at:null,is_deleted:false,thumbnail_url:signed};
 for(const [patch,expected] of [[{},200],[{mime:'image/jpg'},200],[{mime:'image/svg+xml'},415],[{thumbnail_url:null},404],[{public:true},'reject'],[{deleted_at:'now'},'reject'],[{is_deleted:true},'reject'],[{hash:'other'},'reject'],[{name:'HAVANA-DRIME-THUMB-9.jpg'},'reject'],[{workspace_id:1},'reject']]){
  const calls=[];
  const t=new DrimeTransport('secret',async(u,o)=>{
   calls.push(u);
   if(calls.length===1)return Response.json({status:'success',fileEntry:{...e,...patch}});
   assert.equal(u,signed);assert.equal(o.headers,undefined);assert.equal(o.redirect,'manual');
   return new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg','content-length':'4'}});
  });
  if(expected==='reject')await assert.rejects(t.readDirectThumbnail(id,canonicalInlineMime));
  else {const r=await t.readDirectThumbnail(id,canonicalInlineMime);assert.equal(r.status,expected);await r.body?.cancel();}
  assert.equal(calls.length,expected===200?2:1);
  assert.match(calls[0],/file-entries\/9\/model\?workspaceId=0$/);
 }
});

test('Direct V2 registration tolerates a 12s+ provider response with a bounded 45s deadline, legacy keeps 12s',async()=>{
 const calls=[],logs=[];
 const transport=new DrimeTransport('synthetic');
 const base={key,uploadId:'fixture',kind:'multipart',file:{filename:'test.mp4',size:file.size,mime:file.mime,extension:'mp4',workspaceId:0,parentId:null}};
 transport.request=async(path,body,deadline)=>{calls.push({path,deadline});assert.equal(body.fileHash,hash);return {fileEntry:{id:9,hash:'abc',file_size:file.size}};};
 const original=console.info;console.info=(...args)=>logs.push(args);
 try {
  assert.equal((await transport.register({...base,version:2},hash)).remoteId,'9');
  assert.equal((await transport.register(base,hash)).remoteId,'9');
 } finally {console.info=original;}
 assert.deepEqual(calls,[{path:'/s3/entries',deadline:45000},{path:'/s3/entries',deadline:12000}]);
 assert.equal(logs.length,1);assert.equal(JSON.parse(logs[0][1]).reason,'receipt');
});
test('Direct V2 timeout and missing remote hash are explicit categories, with zero repeated registration and no private diagnostic data',async()=>{
 const base={version:2,key,uploadId:'fixture',kind:'multipart',file:{filename:'PRIVATE.mp4',size:file.size,mime:file.mime,extension:'mp4',workspaceId:0,parentId:null}};
 const logs=[],calls=[];
 const transport=new DrimeTransport('secret-token',async(url,options)=>{calls.push('name-search');assert.equal(options.method,'GET');return Response.json({current_page:1,last_page:1,data:[]});});
 transport.request=async(path,body,deadline)=>{
  calls.push(path);
  if(path==='/s3/entries'){assert.equal(deadline,45000);throw new DOMException('PRIVATE.mp4 secret-token','TimeoutError');}
  assert.equal(path,'/file-entries/hash/check');return {exists:false};
 };
 const original=console.info;console.info=(...args)=>logs.push(args);
 try {await assert.rejects(transport.register(base,hash),{name:'TimeoutError'});assert.equal(await transport.findRegisteredMultipart(base,hash),null);}
 finally {console.info=original;}
 assert.deepEqual(calls,['/s3/entries','/file-entries/hash/check','name-search']);
 assert.deepEqual(logs.map(x=>JSON.parse(x[1]).reason),['timeout','name_search_not_found']);
 assert.doesNotMatch(JSON.stringify(logs),/PRIVATE|secret-token|fixture|aaaaaa/);
});

test('Direct V2 hash miss recovers only the exact private UUID via bounded read-only name search',async()=>{
 const base={version:2,key,uploadId:'fixture',kind:'multipart',file:{filename:'test.mp4',size:file.size,mime:file.mime,extension:'mp4',workspaceId:0}};
 const uuid=key.split('/').pop();
 const listing={id:9,name:base.file.filename,file_size:file.size,workspace_id:0,deleted_at:null,is_deleted:false,public:false};
 const live={...listing,file_name:uuid,mime:file.mime,hash:'private_hash'};
 async function run(rows,models,badIntegrity=false,last=1,session=base){
  const calls=[],logs=[];
  const tr=new DrimeTransport('synthetic',async(url,opts)=>{
   const u=new URL(url);calls.push(u.pathname);
   assert.ok(!u.pathname.endsWith('/s3/entries'));
   if(u.pathname.endsWith('/hash/check'))return Response.json({status:'success',exists:false});
   if(u.pathname.endsWith('/drive/file-entries')){assert.equal(opts.method,'GET');assert.equal(u.searchParams.get('query'),'name:"test.mp4"');assert.equal(u.searchParams.get('page'),'1');return Response.json({current_page:1,last_page:last,data:rows});}
   if(u.pathname.endsWith('/model'))return Response.json({status:'success',fileEntry:models[Number(u.pathname.split('/').at(-2))]});
   if(u.pathname.endsWith('/verify-integrity'))return Response.json({status:'success',verified:!badIntegrity,serverHash:hash});
   assert.fail('unexpected request');
  });
  const original=console.info;console.info=(...args)=>logs.push(args);
  let result;try{result=await tr.findRegisteredMultipart(session,hash);}finally{console.info=original;}
  return {result,calls,reason:logs[0]&&JSON.parse(logs[0][1]).reason};
 }
 const good=await run([listing],{9:live});
 assert.equal(good.result.remoteId,'9');assert.equal(good.result.privateEntry,true);assert.equal(good.reason,'verified');assert.equal(good.calls.length,4);
 const missing=await run([],{});
 assert.equal(missing.result,null);assert.equal(missing.reason,'name_search_not_found');assert.equal(missing.calls.length,2);
 const wrong=await run([listing],{9:{...live,file_name:'other'}});
 assert.equal(wrong.result,null);assert.equal(wrong.reason,'object_not_found');assert.equal(wrong.calls.length,3);
 const multiple=await run([listing,{...listing,id:10}],{9:live,10:{...live,id:10}});
 assert.equal(multiple.result,null);assert.equal(multiple.reason,'name_search_ambiguous');assert.equal(multiple.calls.length,4);
 for(const patch of [{public:true},{deleted_at:'later'},{file_hash:'b'.repeat(64)},{workspace_id:1},{hash:''}]){
  const bad=await run([listing],{9:{...live,...patch}});
  assert.equal(bad.result,null);assert.ok(bad.calls.every(x=>!x.endsWith('/verify-integrity')));
 }
 assert.equal((await run([listing],{9:live},true)).result,null);
 const paged=await run([listing],{9:live},false,2);assert.equal(paged.result,null);assert.equal(paged.calls.length,2);
 const legacy=await run([listing],{9:live},false,1,{...base,version:1});assert.equal(legacy.calls.length,1);assert.equal(legacy.result,null);
});
