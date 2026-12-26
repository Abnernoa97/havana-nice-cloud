import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {r2Scope} from '../integrations/drime/transport-validation.mjs';
const raw=stripTypeScriptTypes(readFileSync('integrations/drime/direct/control.ts','utf8'),{mode:'strip'});
const moduleUrl=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const coordinator=moduleUrl(stripTypeScriptTypes(readFileSync('integrations/drime/coordinator.ts','utf8'),{mode:'strip'}));
const admission=moduleUrl(stripTypeScriptTypes(readFileSync('integrations/drime/upload-admission.ts','utf8'),{mode:'strip'}).replace("'./coordinator'","'"+coordinator+"'"));
const finish=moduleUrl(stripTypeScriptTypes(readFileSync('integrations/drime/direct/finish.ts','utf8'),{mode:'strip'}).replace("'../coordinator'","'"+coordinator+"'").replace("'../upload-admission'","'"+admission+"'"));
const display=moduleUrl(stripTypeScriptTypes(readFileSync('integrations/drime/display-preview.ts','utf8'),{mode:'strip'}));
const src=raw.replace("'../display-preview'","'"+display+"'").replace("'../coordinator'","'"+coordinator+"'").replace("'./finish'","'"+finish+"'").replace("'../upload-admission'","'"+admission+"'").replace("'./authorization.mjs'","'"+new URL('../integrations/drime/direct/authorization.mjs',import.meta.url).href+"'").replace("'./reconciliation.mjs'","'"+new URL('../integrations/drime/direct/reconciliation.mjs',import.meta.url).href+"'");
const {PreparedDirectWindows}=await import(admission);
const {directControl,handleDirectV2Request}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const MiB=1024*1024,id='11111111-1111-4111-8111-111111111111',owner='a'.repeat(64),sourceHash='b'.repeat(64),size=5*MiB+64,partBytes=5*MiB,now=Date.parse('2026-12-11T01:00:00Z');
const key='uploads/'+id+'/22222222-2222-4222-8222-222222222222',uploadId='fixture';
const grant=(partNumber,time=now)=>({partNumber,url:'https://synthetic-lab.r2.cloudflarestorage.com/fixture/'+key+'?partNumber='+partNumber+'&uploadId='+uploadId+'&X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature='+'a'.repeat(64)+'&X-Amz-Date='+new Date(time).toISOString().replace(/[-:]/g,'').replace('.000','')+'&X-Amz-Expires=86400&X-Amz-SignedHeaders=host'});
const approvedScope=await r2Scope(grant(1).url,key,1,uploadId);
test('synthetic grants use the injected clock, never the array index',()=>{
 const grants=[1,2].map(n=>grant(n,now));
 assert.ok(grants.every(g=>new URL(g.url).searchParams.get('X-Amz-Date')==='20261211T010000Z'));
});
function harness(prepared){
 const record={version:2,id,owner,sourceHash,geometry:{size,partBytes,count:2},remote:{key,uploadId},approvedScope,stage:'parts',parts:{},providerSession:{version:2,kind:'multipart',key,uploadId,partBytes,approvedScope,file:{filename:'fixture.mp4',size,mime:'video/mp4',extension:'mp4',workspaceId:0}},updatedAt:now,spec:{id,sha256:sourceHash},sentinel:'keep'};
 let journal=structuredClone(record),chain=Promise.resolve(),signs=0,lists=0,writes=0;
 const remote=[];
 const storage={get:async k=>{assert.equal(k,'drime-direct-v2:'+id);return structuredClone(journal);},transaction:fn=>{const p=chain.then(async()=>{let next;const r=await fn({get:storage.get,put:async(k,v)=>{assert.equal(k,'drime-direct-v2:'+id);next=structuredClone(v);}});if(next){journal=next;writes++;}return r;});chain=p.catch(()=>{});return p;}};
 const service={getQuota:async()=>{throw Error('unexpected quota call');},directV2Sign:async(s,numbers)=>{signs++;assert.deepEqual(s,record.providerSession);assert.ok(numbers.every(n=>journal.parts[n].phase==='reserved'));return numbers.map(n=>grant(n,now));},directV2List:async s=>{lists++;assert.deepEqual(s,record.providerSession);return structuredClone(remote);}};
 const run=(cmd,o=owner,enabled=true,time=now)=>directControl(storage,service,enabled,id,o,cmd,()=>time,undefined,prepared);
 return {run,service,remote,read:()=>journal,change:fn=>{journal=fn(journal);},counts:()=>({signs,lists,writes})};
}
test('authenticated pinned session issues window only after durable reservation; concurrent duplicate fails',async()=>{
 const h=harness();const results=await Promise.all([h.run({action:'issue',numbers:[1,2]}),h.run({action:'issue',numbers:[1,2]})]);
 assert.equal(results.filter(r=>r.status==='issued').length,1);assert.equal(h.counts().signs,1);assert.equal(h.read().parts[1].phase,'issued');
 assert.doesNotMatch(JSON.stringify(h.read()),/X-Amz|https:\/\//);assert.equal(h.read().sentinel,'keep');
 const win=results.find(r=>r.status==='issued').window;assert.equal(win.grants[1].expectedBytes,64);
});
test('wrong owner, disabled gate or remote mismatch never signs or lists',async()=>{
 const h=harness();assert.equal((await h.run({action:'issue',numbers:[1]},'d'.repeat(64))).status,'pending');
 assert.equal((await h.run({action:'reconcile',receipts:[]},owner,false)).status,'disabled');
 h.change(j=>({...j,providerSession:{...j.providerSession,uploadId:'wrong'}}));assert.equal((await h.run({action:'issue',numbers:[1]})).status,'pending');
 assert.deepEqual(h.counts(),{signs:0,lists:0,writes:0});
});
test('reconcile exact remote evidence returns Android snapshot with no provider secret; no unnecessary writes',async()=>{
 const h=harness();await h.run({action:'issue',numbers:[1,2]});
 h.remote.push({PartNumber:1,ETag:'"one"',Size:partBytes});
 const r=await h.run({action:'reconcile',receipts:[]});
 assert.equal(r.status,'reconciled');assert.deepEqual(r.snapshot,{id,sourceHash,size,partBytes,stage:'parts',held:[2],renewable:[{part:2,attempt:h.read().parts[2].attempt,notBefore:now+300000,remaining:2}],confirmed:[{part:1,size:partBytes,etag:'"one"',sha256:null}]});
 const writes=h.counts().writes;await h.run({action:'reconcile',receipts:[]});assert.equal(h.counts().writes,writes);
 h.remote[0].ETag='"changed"';assert.equal((await h.run({action:'reconcile',receipts:[]})).status,'conflict');assert.equal(h.read().stage,'conflict');
});
test('lost signing response keeps pending reservation and no blind reissue',async()=>{
 const h=harness();h.service.directV2Sign=async()=>{throw Error('secret URL');};
 assert.deepEqual(await h.run({action:'issue',numbers:[1]}),{status:'pending'});assert.equal(h.read().parts[1].phase,'reserved');
 assert.deepEqual(await h.run({action:'issue',numbers:[1]}),{status:'pending'});
});

test('stale never-issued reservation can be released; late signer cannot deliver a grant',async()=>{
 const h=harness();let entered,proceed;
 const started=new Promise(r=>{entered=r;});const blocked=new Promise(r=>{proceed=r;});
 h.service.directV2Sign=async(s,ns)=>{entered();await blocked;return ns.map(n=>grant(n,now));};
 const first=h.run({action:'issue',numbers:[1]});
 await started;
 assert.equal(h.read().parts[1].phase,'reserved');
 const early=await h.run({action:'reconcile',receipts:[]},owner,true,now+119999);
 assert.deepEqual(early.snapshot.held,[1]);assert.equal(early.snapshot.released,undefined);
 const recovered=await h.run({action:'reconcile',receipts:[]},owner,true,now+120000);
 assert.deepEqual(recovered.snapshot.released,[1]);assert.deepEqual(recovered.snapshot.held,[]);assert.equal(h.read().parts[1],undefined);
 proceed();assert.deepEqual(await first,{status:'pending'});
 h.service.directV2Sign=async(s,ns)=>ns.map(n=>grant(n,now));
 assert.equal((await h.run({action:'issue',numbers:[1]})).status,'issued');
});
test('issued part stays held even after local freshness and provider expiration; absence is not proof of revocation',async()=>{
 const h=harness();await h.run({action:'issue',numbers:[1]});
 const r=await h.run({action:'reconcile',receipts:[]},owner,true,now+86400000+120000);
 assert.deepEqual(r.snapshot.held,[1]);assert.equal(r.snapshot.released,undefined);assert.equal(h.read().parts[1].phase,'issued');
});
test('a surprising remote part in a never-issued reservation freezes rather than releases',async()=>{
 const h=harness();h.change(j=>({...j,parts:{1:{phase:'reserved',attempt:id,reservedAt:now}}}));
 h.remote.push({PartNumber:1,ETag:'"unexpected"',Size:partBytes});
 assert.equal((await h.run({action:'reconcile',receipts:[]},owner,true,now+120000)).status,'conflict');
 assert.equal(h.read().stage,'conflict');
});

test('bounded explicit renewal of missing part preserves confirmed ledger and fences stale receipts',async()=>{
 const h=harness();const first=await h.run({action:'issue',numbers:[1,2]});
 h.remote.push({PartNumber:1,ETag:'"one"',Size:partBytes});
 await h.run({action:'reconcile',receipts:[]});
 const expectedHash='d'.repeat(64),time=now+300000;
 assert.equal((await h.run({action:'renew',part:2,expectedHash},owner,true,time-1)).status,'pending');
 h.service.directV2Sign=async(s,ns)=>ns.map(n=>grant(n,time));
 const renewed=await h.run({action:'renew',part:2,expectedHash},owner,true,time);
 assert.equal(renewed.status,'issued');assert.notEqual(renewed.window.attempt,first.window.attempt);
 assert.equal(h.read().parts[1].phase,'confirmed');assert.equal(h.read().parts[1].etag,'"one"');
 assert.equal(h.read().parts[2].renewals,1);assert.equal(h.read().parts[2].expectedHash,expectedHash);
 h.remote.push({PartNumber:2,ETag:'"two"',Size:64});
 const r={part:2,size:64,etag:'"two"',sha256:expectedHash};
 assert.equal((await h.run({action:'reconcile',receipts:[{...r,attempt:first.window.attempt}]})).status,'pending');
 assert.equal((await h.run({action:'reconcile',receipts:[{...r,attempt:renewed.window.attempt,sha256:'e'.repeat(64)}]})).status,'pending');
 const done=await h.run({action:'reconcile',receipts:[{...r,attempt:renewed.window.attempt}]});
 assert.equal(done.status,'reconciled');assert.equal(done.snapshot.confirmed.length,2);
 assert.equal(h.read().parts[2].sha256,expectedHash);assert.doesNotMatch(JSON.stringify(h.read()),/X-Amz|https:\/\//);
});
test('renewal cannot target already present part or proceed with changed confirmed ledger',async()=>{
 const h=harness();await h.run({action:'issue',numbers:[1,2]});
 h.remote.push({PartNumber:1,ETag:'"one"',Size:partBytes});await h.run({action:'reconcile',receipts:[]});
 h.remote[0].ETag='"changed"';assert.equal((await h.run({action:'renew',part:2,expectedHash:'d'.repeat(64)},owner,true,now+300000)).status,'pending');
 h.remote[0].ETag='"one"';h.remote.push({PartNumber:2,ETag:'"two"',Size:64});
 assert.equal((await h.run({action:'renew',part:2,expectedHash:'d'.repeat(64)},owner,true,now+300000)).status,'pending');
 assert.equal(h.read().parts[2].renewals,undefined);
});
test('late arrival during renewal prevents URL delivery',async()=>{
 const h=harness();await h.run({action:'issue',numbers:[1]});
 const time=now+300000;
 h.service.directV2Sign=async(s,ns)=>{h.remote.push({PartNumber:1,ETag:'"late"',Size:partBytes});return ns.map(n=>grant(n,time));};
 assert.equal((await h.run({action:'renew',part:1,expectedHash:'d'.repeat(64)},owner,true,time)).status,'pending');
 assert.equal(h.read().parts[1].phase,'issued');assert.ok(h.read().parts[1].renewal);
});

test('interrupted renewal reconciles late arrival and preserves original attempt',async()=>{
 const h=harness();const initial=await h.run({action:'issue',numbers:[1]});
 const time=now+300000,expectedHash='d'.repeat(64);
 h.service.directV2Sign=async(s,ns)=>{h.remote.push({PartNumber:1,ETag:'"late"',Size:partBytes});return ns.map(n=>grant(n,time));};
 assert.equal((await h.run({action:'renew',part:1,expectedHash},owner,true,time)).status,'pending');
 assert.ok(h.read().parts[1].renewal);
 const r=await h.run({action:'reconcile',receipts:[{part:1,attempt:initial.window.attempt,size:partBytes,etag:'"late"',sha256:expectedHash}]},owner,true,time);
 assert.equal(r.status,'reconciled');assert.equal(r.snapshot.confirmed.length,1);
 assert.equal(h.read().parts[1].phase,'confirmed');assert.equal(h.read().parts[1].attempt,initial.window.attempt);assert.equal(h.read().parts[1].renewal,undefined);
});
test('stale unreturned renewal is fenced by reconcile without discarding prior issued claim',async()=>{
 const h=harness();const initial=await h.run({action:'issue',numbers:[1]});
 const time=now+300000,expectedHash='d'.repeat(64);
 let entered,proceed;const started=new Promise(r=>entered=r),blocked=new Promise(r=>proceed=r);
 h.service.directV2Sign=async(s,ns)=>{entered();await blocked;return ns.map(n=>grant(n,time));};
 const pending=h.run({action:'renew',part:1,expectedHash},owner,true,time);await started;
 const early=await h.run({action:'reconcile',receipts:[]},owner,true,time+119999);
 assert.deepEqual(early.snapshot.held,[1]);assert.equal(early.snapshot.renewable,undefined);
 const later=await h.run({action:'reconcile',receipts:[]},owner,true,time+120000);
 assert.deepEqual(later.snapshot.held,[1]);assert.deepEqual(later.snapshot.renewable,[{part:1,attempt:initial.window.attempt,notBefore:time,remaining:1}]);
 assert.equal(h.read().parts[1].renewal,undefined);assert.equal(h.read().parts[1].phase,'issued');
 proceed();assert.equal((await pending).status,'pending');
});

test('direct HTTP owner is derived from private per-upload proof and not body owner',async()=>{
 const secret='f'.repeat(64),calls=[];
 const store={reserveDrimeDirectV2:async(s,o,p)=>{calls.push({s,o,p});return {status:'ready'};},controlDrimeDirectV2:async(i,o,c)=>{calls.push({i,o,c});return {status:'pending'};}};
 const request=(body,proof=secret,origin='https://fixture.example')=>new Request('https://fixture.example/api/drime/upload/direct-v2',{method:'POST',headers:{origin,'content-type':'application/json','x-havana-native-drime':'1','x-hn-direct-proof':proof},body:JSON.stringify(body)});
 const spec={action:'begin',id,name:'fixture.mp4',size,mime:'video/mp4',sha256:sourceHash,folderKey:null,eventName:'Test',partBytes,owner:'spoofed'};
 assert.equal((await handleDirectV2Request(request(spec),false,store)).status,404);assert.equal(calls.length,0);
 assert.equal((await handleDirectV2Request(request(spec,secret,'https://other.example'),true,store)).status,403);
 assert.equal((await handleDirectV2Request(request(spec,'bad'),true,store)).status,403);
 assert.equal((await handleDirectV2Request(request(spec),true,store)).status,200);
 assert.equal(calls[0].s.owner,undefined);assert.match(calls[0].o,/^[a-f0-9]{64}$/);
 await handleDirectV2Request(request({id,action:'finish',owner:'spoofed'}),true,store);
 assert.equal(calls[1].o,calls[0].o);
 await handleDirectV2Request(request({id,action:'finish'},'e'.repeat(64)),true,store);
 assert.notEqual(calls[2].o,calls[0].o);
 assert.equal((await handleDirectV2Request(request({id,action:'reconcile',receipts:[{part:1,size:1,etag:'"x"',sha256:sourceHash}]}),true,store)).status,400);
 assert.equal((await handleDirectV2Request(request({id,action:'finish',padding:'x'.repeat(8192)}),true,store)).status,413);
 assert.equal(calls.length,3);
});

test('intent before issue or lost release reply is safely recoverable without deleting issued parts',async()=>{
 const h=harness();
 const first=await h.run({action:'reconcile',receipts:[],intents:[1]});
 assert.deepEqual(first.snapshot.released,[1]);assert.equal(h.counts().writes,0);
 const again=await h.run({action:'reconcile',receipts:[],intents:[1]});
 assert.deepEqual(again.snapshot.released,[1]);assert.equal(h.counts().writes,0);
 await h.run({action:'issue',numbers:[1]});
 const issued=await h.run({action:'reconcile',receipts:[],intents:[1,2]});
 assert.deepEqual(issued.snapshot.held,[1]);assert.deepEqual(issued.snapshot.released,[2]);
 assert.equal(h.read().parts[1].phase,'issued');
 const invalid=await h.run({action:'reconcile',receipts:[],intents:[3]});
 assert.equal(invalid.status,'pending');
});

test('two independent upload owners, 20 GB simulated ledger, restart and lost receipts preserve exact catalog ownership',async()=>{
 const partBytes=64*MiB;
 const specs=[
  {id:'44444444-4444-4444-8444-444444444444',size:20_000_000_000,owner:'d'.repeat(64),sha256:'1'.repeat(64),remoteId:'501'},
  {id:'55555555-5555-4555-8555-555555555555',size:128*MiB,owner:'e'.repeat(64),sha256:'2'.repeat(64),remoteId:'502'}
 ];
 const sessions=new Map(),remote=new Map(),records=new Map(),counts=new Map(),published=[];
 const reservation='drime-meta:reserved-bytes';
 records.set(reservation,specs.reduce((sum,s)=>sum+s.size,0)+42);
 for(const s of specs){
  const spec={id:s.id,name:s.remoteId+'.mp4',size:s.size,mime:'video/mp4',sha256:s.sha256,folderKey:null,eventName:'Lab'};
  const providerSession={version:2,kind:'multipart',key:'uploads/'+s.id+'/'+id,uploadId:'fixture-'+s.remoteId,partBytes,approvedScope,file:{filename:spec.name,size:spec.size,mime:spec.mime,extension:'mp4',workspaceId:0}};
  sessions.set(providerSession.uploadId,s);remote.set(s.id,[]);counts.set(s.id,{signed:0,completed:0,registered:0,verified:0});
  records.set('drime-direct-v2:'+s.id,{version:2,id:s.id,owner:s.owner,spec,sourceHash:s.sha256,geometry:{size:s.size,partBytes,count:Math.ceil(s.size/partBytes)},remote:{key:providerSession.key,uploadId:providerSession.uploadId},approvedScope,providerSession,stage:'parts',parts:{},updatedAt:now});
 }
 let chain=Promise.resolve();
 const storage={get:async k=>structuredClone(records.get(k)),transaction:fn=>{
  const p=chain.then(async()=>{const next=new Map(records);const out=await fn({get:async k=>structuredClone(next.get(k)),put:async(k,v)=>next.set(k,structuredClone(v))});records.clear();for(const [k,v] of next)records.set(k,v);return out;});chain=p.catch(()=>{});return p;
 }};
 const identify=session=>{const s=sessions.get(session.uploadId);assert.ok(s);assert.equal(session.key,'uploads/'+s.id+'/'+id);assert.equal(session.file.size,s.size);return s;};
 const proof=s=>({remoteId:s.remoteId,remoteHash:'hash-'+s.remoteId,name:s.remoteId+'.mp4',size:s.size,mimeType:'video/mp4',privateEntry:true});
 const service={
  getQuota:async()=>{throw Error('unexpected quota read');},
  directV2Sign:async(session,numbers)=>{
   const s=identify(session);counts.get(s.id).signed+=numbers.length;
   return numbers.map(partNumber=>({partNumber,url:grant(partNumber,now).url.replace(key,session.key).replace('uploadId=fixture','uploadId='+session.uploadId)}));
  },
  directV2List:async session=>structuredClone(remote.get(identify(session).id)),
  directV2Complete:async(session,parts)=>{const s=identify(session);assert.deepEqual(parts,remote.get(s.id));counts.get(s.id).completed++;return {bytesComplete:true};},
  registerMultipart:async(session,hash)=>{const s=identify(session);assert.equal(hash,s.sha256);counts.get(s.id).registered++;return proof(s);},
  findRegisteredMultipart:async(session,hash)=>{const s=identify(session);assert.equal(hash,s.sha256);counts.get(s.id).verified++;return proof(s);}
 };
 const catalog={folderPrefix:'folder:',mediaPrefix:'media:',revisionKey:'revision',remoteIndex:(a,r)=>'index:'+a+':'+r,changed:(from,to,k)=>published.push(k)};
 const run=(s,command,owner=s.owner)=>directControl(storage,service,true,s.id,owner,command,()=>now,catalog);
 const transfer=async s=>{
  const count=Math.ceil(s.size/partBytes);
  assert.equal((await run(s,{action:'issue',numbers:[1]},'f'.repeat(64))).status,'pending');
  for(let n=1;n<=count;n+=2){
   const numbers=Array.from({length:Math.min(2,count-n+1)},(_,i)=>n+i);
   const result=await run(s,{action:'issue',numbers});assert.equal(result.status,'issued');
   const receipts=[];
   for(const g of result.window.grants){
    const size=Math.min(partBytes,s.size-(g.partNumber-1)*partBytes);
    assert.equal(g.expectedBytes,size);
    const etag='"'+s.remoteId+'-'+g.partNumber+'"';
    remote.get(s.id).push({PartNumber:g.partNumber,ETag:etag,Size:size});
    if(g.partNumber!==100)receipts.push({part:g.partNumber,size,etag,sha256:s.sha256,attempt:result.window.attempt});
   }
   const r=await run(s,{action:'reconcile',receipts,intents:numbers.filter(part=>!receipts.some(x=>x.part===part))});
   assert.equal(r.status,'reconciled');assert.equal(r.snapshot.confirmed.length,Math.min(n+1,count));
   assert.deepEqual(r.snapshot.held,[]);
   if(n===99){
    const reloaded=JSON.parse(JSON.stringify(await storage.get('drime-direct-v2:'+s.id)));
    assert.equal(Object.keys(reloaded.parts).length,100);assert.equal(reloaded.parts[100].recovered,true);
    await storage.transaction(tx=>tx.put('drime-direct-v2:'+s.id,reloaded));
    assert.equal((await run(s,{action:'reconcile',receipts:[]})).snapshot.confirmed.length,100);
   }
  }
  const end=await run(s,{action:'finish'});assert.equal(end.status,'catalogued');
  assert.equal(end.receipt.size,s.size);assert.equal(end.receipt.sha256,s.sha256);assert.equal(end.receipt.remoteId,s.remoteId);
  assert.deepEqual(await run(s,{action:'finish'}),end);
  assert.deepEqual(counts.get(s.id),{signed:count,completed:1,registered:1,verified:1});
 };
 await Promise.all(specs.map(transfer));
 assert.equal(records.get(reservation),42);
 assert.equal(published.length,2);
 for(const s of specs){assert.equal(records.get('media:drime:'+s.id).remoteId,s.remoteId);assert.equal(records.get('index:drime:primary:'+s.remoteId),'drime:'+s.id);}
});

test('bounded native thumbnail uses same owner proof and does not widen JSON control',async()=>{
 const secret='f'.repeat(64),calls=[];
 const store={controlDrimeDirectV2:async(i,o,c)=>{calls.push({i,o,c});return {status:'attached'};}};
 const req=(body,origin='https://fixture.example',proof=secret)=>new Request('https://fixture.example/api/drime/upload/direct-v2',{method:'POST',headers:{origin,'content-type':'image/jpeg','x-havana-native-drime':'1','x-hn-direct-proof':proof,'x-hn-direct-id':id},body});
 assert.equal((await handleDirectV2Request(req(new Uint8Array(4),'https://other.example'),true,store)).status,403);
 assert.equal((await handleDirectV2Request(req(new Uint8Array(4),'https://fixture.example','bad'),true,store)).status,403);
 assert.equal((await handleDirectV2Request(req(new Uint8Array(128*1024+1)),true,store)).status,413);
 assert.equal(calls.length,0);
 const bytes=new Uint8Array([255,216,255,217]);
 assert.equal((await handleDirectV2Request(req(bytes),true,store)).status,200);
 assert.equal(calls[0].i,id);assert.equal(calls[0].c.action,'thumbnail');assert.deepEqual(new Uint8Array(calls[0].c.bytes),bytes);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('hn-direct-v2:'+id+':'+secret));
 assert.equal(calls[0].o,Buffer.from(digest).toString('hex'));
});

test('HD uses separate binary budget, same owner proof and explicit type; JSON remains bounded',async()=>{
 const calls=[],secret='f'.repeat(64);
 const store={controlDrimeDirectV2:async(i,o,c)=>{calls.push({i,o,c});return {status:'attached'};}};
 const req=(kind,size)=>new Request('https://fixture.example/api/drime/upload/direct-v2',{method:'POST',headers:{origin:'https://fixture.example','content-type':'image/jpeg','x-havana-native-drime':'1','x-hn-direct-proof':secret,'x-hn-direct-id':id,'x-hn-derivative':kind},body:new Uint8Array(size)});
 assert.equal((await handleDirectV2Request(req('unknown',4),true,store)).status,400);
 assert.equal((await handleDirectV2Request(req('thumbnail',131073),true,store)).status,413);
 assert.equal((await handleDirectV2Request(req('display',1048577),true,store)).status,413);
 assert.equal((await handleDirectV2Request(req('display',131073),true,store)).status,200);
 assert.equal(calls.length,1);assert.equal(calls[0].c.action,'display');
});

test('thumbnail recovery is an authenticated small JSON command without media bytes',async()=>{
 const calls=[],secret='f'.repeat(64);
 const store={controlDrimeDirectV2:async(i,o,c)=>{calls.push({i,o,c});return {status:'pending'};}};
 const make=(proof,origin='https://fixture.example')=>new Request('https://fixture.example/api/drime/upload/direct-v2',{method:'POST',headers:{origin,'content-type':'application/json','x-havana-native-drime':'1','x-hn-direct-proof':proof},body:JSON.stringify({id,action:'recover-thumbnail',remoteId:'not-trusted',sha256:'not-trusted'})});
 assert.equal((await handleDirectV2Request(make('bad'),true,store)).status,403);
 assert.equal((await handleDirectV2Request(make(secret,'https://other.example'),true,store)).status,403);
 assert.equal(calls.length,0);
 assert.equal((await handleDirectV2Request(make(secret),true,store)).status,200);
 assert.deepEqual(calls[0].c,{action:'recover-thumbnail'});
 assert.equal(calls[0].i,id);
});

test('HD recovery command is owner-protected and shares the existing bounded recovery admission',async()=>{
 const calls=[],secret='f'.repeat(64);
 const store={controlDrimeDirectV2:async(i,o,c)=>{calls.push({i,o,c});return {status:'pending'};}};
 const req=(proof,origin='https://fixture.example')=>new Request('https://fixture.example/api/drime/upload/direct-v2',{method:'POST',headers:{origin,'content-type':'application/json','x-havana-native-drime':'1','x-hn-direct-proof':proof},body:JSON.stringify({id,action:'recover-display',sha256:'untrusted',remoteId:'untrusted'})});
 assert.equal((await handleDirectV2Request(req('bad'),true,store)).status,403);
 assert.equal((await handleDirectV2Request(req(secret,'https://other.example'),true,store)).status,403);
 assert.equal(calls.length,0);
 assert.equal((await handleDirectV2Request(req(secret),true,store)).status,200);
 assert.deepEqual(calls[0].c,{action:'recover-display'});
 const control=readFileSync('integrations/drime/direct/control.ts','utf8');
 const section=control.slice(control.indexOf("if(command?.action==='recover-display')"),control.indexOf("if(command?.action==='display')"));
 assert.match(section,/await confirmedDirectSource\(storage,id,owner,catalog\)/);
 assert.match(section,/catalog\.recoveryGate\.run\(\(\)=>recoverDisplayReceipt/);
 assert.match(section,/source\.sha256,service as DisplayRecoveryPort/);
 assert.doesNotMatch(section,/storeSmall|command\.bytes|finishDisplay\(/);
 const worker=readWorkerImplementation();
 assert.match(worker,/recoveryGate:this\.drimeDisplayRecoveryAdmission/);
});

test('transient provider list failure is explicitly retryable without changing the upload journal',async()=>{
 const h=harness();await h.run({action:'issue',numbers:[1]});const before=structuredClone(h.read());
 const real=h.service.directV2List;
 h.service.directV2List=async()=>{throw Error('private transport detail');};
 assert.deepEqual(await h.run({action:'reconcile',receipts:[]}),{status:'pending',phase:'list_unavailable'});
 assert.deepEqual(h.read(),before);
 h.service.directV2List=real;
 h.remote.push({PartNumber:1,ETag:'"one"',Size:partBytes});
 const result=await h.run({action:'reconcile',receipts:[]});
 assert.equal(result.status,'reconciled');assert.equal(result.snapshot.confirmed.length,1);
});

test('prepared grants replace one signing RPC only after reservation; no durable URL or duplicate issuance',async()=>{
 const cache=new PreparedDirectWindows(),h=harness(cache);
 cache.remember(id,owner,h.read().providerSession,[1,2].map(n=>({...grant(n),useBefore:now+120000})),now);
 const both=await Promise.all([h.run({action:'issue',numbers:[1,2]}),h.run({action:'issue',numbers:[1,2]})]);
 assert.equal(both.filter(x=>x.status==='issued').length,1);assert.equal(h.counts().signs,0);
 assert.equal(h.read().parts[1].phase,'issued');assert.equal(h.counts().writes,2);
 assert.doesNotMatch(JSON.stringify(h.read()),/X-Amz|https:\/\//);
});
test('expired or invalid prepared grants fall back to ordinary signing without changing reservation',async()=>{
 for(const stale of [true,false]){
  const cache=new PreparedDirectWindows(),h=harness(cache);
  cache.remember(id,owner,h.read().providerSession,[1,2].map(n=>({...grant(n),url:stale?grant(n).url:grant(n).url.replace('synthetic-lab','wrong-host'),useBefore:now+120000})),stale?now-31000:now);
  assert.equal((await h.run({action:'issue',numbers:[1,2]})).status,'issued');
  assert.equal(h.counts().signs,1);assert.equal(h.read().parts[1].phase,'issued');
 }
});
