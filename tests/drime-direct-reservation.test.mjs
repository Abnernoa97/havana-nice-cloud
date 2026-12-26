import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const coordinator=stripTypeScriptTypes(readFileSync('integrations/drime/coordinator.ts','utf8'),{mode:'strip'});
const url='data:text/javascript;base64,'+Buffer.from(coordinator).toString('base64');
const code=stripTypeScriptTypes(readFileSync('integrations/drime/upload-admission.ts','utf8'),{mode:'strip'}).replace("'./coordinator'","'"+url+"'");
const {reserveDirectV2,beginDirectV2,DRIME_DIRECT_V2_PREFIX,validDirectNewGeometry,validDirectPilotGeometry,PreparedDirectWindows,checkLegacyDrimeRecovery,ReadOnlyQuotaFlight}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const {DRIME_RESERVATION_KEY,DRIME_UPLOAD_PREFIX}=await import(url);
const MiB=1024*1024,owner='a'.repeat(64),id='11111111-1111-4111-8111-111111111111';
const spec={id,name:'fixture.mp4',size:10*MiB,mime:'video/mp4',sha256:'b'.repeat(64),folderKey:'album',eventName:'Fixture'};
function harness(quota=20*MiB){
 const kv=new Map([['folder:album',{}],[DRIME_RESERVATION_KEY,5*MiB]]);
 let chain=Promise.resolve(),calls=0;
 const storage={get:async k=>kv.get(k),transaction:fn=>{const p=chain.then(async()=>{const next=new Map(kv);const result=await fn({get:async k=>next.get(k),put:async(k,v)=>next.set(k,v)});kv.clear();for(const [k,v] of next)kv.set(k,v);return result;});chain=p.catch(()=>{});return p;}};
 const service={getQuota:async()=>{calls++;return {connected:true,totalBytes:quota,usedBytes:0,availableBytes:quota};}};
 const run=(s=spec,o=owner,part=5*MiB,enabled=true)=>reserveDirectV2(storage,service,enabled,s,o,part,'folder:','media:',100);
 return {kv,run,storage,service,calls:()=>calls};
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
 const worker=readWorkerImplementation();
 const legacy=worker.slice(worker.indexOf('async beginDrimeUpload('),worker.indexOf('async inspectDrimeUploads('));
 assert.match(legacy,/if\(await tx\.get\(DRIME_DIRECT_V2_PREFIX\+spec\.id\)\)return \{conflict:true\}/);
 assert.match(legacy,/if\('conflict' in claim\)return \{selected:true,error:'direct_v2_upload_exists'\}/);
 assert.match(worker,/this\.env\.DRIME_WRITE_ENABLED==='1'&&this\.env\.DRIME_DIRECT_V2_ENABLED==='1'/);
 assert.doesNotMatch(worker,/store\.reserveDrimeDirectV2\(/);
});

const remoteKey='uploads/'+id+'/22222222-2222-4222-8222-222222222222';
const response={version:2,kind:'multipart',key:remoteKey,uploadId:'fixture',approvedScope:'c'.repeat(64),partBytes:5*MiB,file:{filename:spec.name,size:spec.size,mime:spec.mime,extension:'mp4',workspaceId:0}};
const start=(h,enabled=true,o=owner)=>beginDirectV2(h.storage,h.service,enabled,spec,o,5*MiB,'folder:','media:',100);
test('only the reservation winner creates a provider session and stores exact private identity',async()=>{
 const h=harness();let creates=0;
 h.service.directV2Start=async(file,partBytes)=>{
  creates++;assert.equal(h.kv.get(DRIME_DIRECT_V2_PREFIX+id).stage,'creating');assert.equal(h.kv.get(DRIME_RESERVATION_KEY),15*MiB);
  assert.deepEqual(file,{name:spec.name,size:spec.size,mime:spec.mime});assert.equal(partBytes,5*MiB);
  return {...response,secret:'must-not-persist'};
 };
 const results=await Promise.all([start(h),start(h)]);
 assert.equal(creates,1);assert.ok(results.some(r=>r.status==='ready'));
 assert.equal(results.filter(r=>r.freshEmptySession===true).length,1);
 assert.deepEqual(await start(h),{status:'ready'});
 const j=h.kv.get(DRIME_DIRECT_V2_PREFIX+id);
 assert.equal(j.stage,'parts');assert.deepEqual(j.remote,{key:remoteKey,uploadId:'fixture'});
 assert.equal(j.geometry.count,2);assert.equal(j.sourceHash,spec.sha256);assert.doesNotMatch(JSON.stringify(j),/must-not-persist|X-Amz/);
 assert.deepEqual(await start(h,false),{status:'ready'});assert.deepEqual(await start(h,true,'d'.repeat(64)),{status:'conflict'});assert.equal(creates,1);
});
test('ambiguous creation preserves reservation and never immediately repeats',async()=>{
 const h=harness();let creates=0;
 h.service.directV2Start=async()=>{creates++;throw Error('lost reply');};
 assert.deepEqual(await start(h),{status:'creation_pending'});assert.deepEqual(await start(h),{status:'creation_pending'});
 assert.equal(creates,1);assert.equal(h.kv.get(DRIME_RESERVATION_KEY),15*MiB);
 assert.equal(h.kv.get(DRIME_DIRECT_V2_PREFIX+id).stage,'creating');
});
test('wrong provider metadata never becomes usable session and no blind fallback',async()=>{
 const h=harness();h.service.directV2Start=async()=>({...response,file:{...response.file,size:1}});
 assert.deepEqual(await start(h),{status:'creation_pending'});assert.equal(h.kv.get(DRIME_DIRECT_V2_PREFIX+id).stage,'creating');
 assert.equal(h.kv.get(DRIME_RESERVATION_KEY),15*MiB);
});
test('disabled admission or missing private RPC cannot reserve space',async()=>{
 const h=harness();assert.deepEqual(await start(h),{status:'disabled'});assert.equal(h.calls(),0);
 h.service.directV2Start=async()=>{throw Error('should not create');};
 assert.deepEqual(await start(h,false),{status:'disabled'});assert.equal(h.kv.size,2);
});

test('verified 64 MiB geometry reserves within pilot and never changes existing geometry',async()=>{
 const h=harness(256*MiB),large={...spec,size:128*MiB};
 assert.equal((await h.run(large,owner,64*MiB)).status,'reserved');
 assert.equal(h.kv.get(DRIME_DIRECT_V2_PREFIX+id).partBytes,64*MiB);
 assert.equal((await h.run(large,owner,5*MiB)).status,'conflict');
 assert.equal((await h.run({...large,size:10_000_000_001},owner,64*MiB)).status,'invalid');
 assert.equal(h.kv.get(DRIME_RESERVATION_KEY),133*MiB);
});

test('10 GB lab verified; exact practical ceiling',()=>{
 assert.equal(validDirectNewGeometry(10_000_000_000,64*MiB),true);
 assert.equal(validDirectNewGeometry(10_000_000_001,64*MiB),false);
 assert.equal(validDirectNewGeometry(11_000_000_000,64*MiB),false);
 assert.equal(validDirectPilotGeometry(10_000_000_000,64*MiB),true);
 assert.equal(validDirectPilotGeometry(128*MiB,64*MiB),true);
});

test('10 GB reservation fits actual verified geometry and 11 GB never reserves',async()=>{
 const h=harness(12_000_000_000);
 assert.equal((await h.run({...spec,size:10_000_000_000},owner,64*MiB)).status,'reserved');
 assert.equal(h.kv.get(DRIME_RESERVATION_KEY),10_000_000_000+5*MiB);
 assert.equal((await h.run({...spec,size:11_000_000_000},owner,64*MiB)).status,'invalid');
});


test('small final part admission uses exact size and existing reservation without duplicate create',async()=>{
 for(const size of [102400,MiB,4928307,5*MiB-1,5*MiB,5*MiB+1,6*MiB,64*MiB]){
  const part=size>=64*MiB?64*MiB:5*MiB;
  assert.equal(validDirectNewGeometry(size,part),true);
  assert.equal(validDirectPilotGeometry(size,part),true);
 }
 assert.equal(validDirectNewGeometry(0,5*MiB),false);
 assert.equal(validDirectNewGeometry(102400,64*MiB),false);
 const h=harness(),small={...spec,size:102400,name:'fixture.jpg',mime:'image/jpeg'};let creates=0;
 h.service.directV2Start=async()=>{creates++;throw Error('lost reply');};
 const startSmall=()=>beginDirectV2(h.storage,h.service,true,small,owner,5*MiB,'folder:','media:',100);
 assert.deepEqual(await startSmall(),{status:'creation_pending'});
 assert.deepEqual(await startSmall(),{status:'creation_pending'});
 assert.equal(creates,1);assert.equal(h.kv.get(DRIME_RESERVATION_KEY),5*MiB+small.size);
});

test('an older frozen journal can resume only after positive proof of every confirmed part',async()=>{
 const h=harness();let creates=0,lists=0;
 h.service.directV2Start=async()=>{creates++;return response;};
 assert.equal((await start(h)).status,'ready');
 const k=DRIME_DIRECT_V2_PREFIX+id,first={PartNumber:1,Size:5*MiB,ETag:'"one"'};
 const frozen={...h.kv.get(k),stage:'conflict',parts:{1:{phase:'confirmed',size:first.Size,etag:first.ETag}}};
 h.kv.set(k,frozen);
 let list=[];
 h.service.directV2List=async(s)=>{lists++;assert.deepEqual(s,response);return list;};
 assert.equal((await start(h,true,'d'.repeat(64))).status,'conflict');assert.equal(lists,0);
 for(const candidate of [[],[{...first,ETag:'"wrong"'}],[first,{PartNumber:2,Size:5*MiB,ETag:'"unknown"'}]]){
  list=candidate;
  assert.equal((await start(h)).status,'conflict');assert.deepEqual(h.kv.get(k),frozen);
 }
 list=[first];
 assert.equal((await start(h)).status,'ready');
 assert.equal(h.kv.get(k).stage,'parts');assert.deepEqual(h.kv.get(k).parts,frozen.parts);
 assert.equal(h.kv.get(DRIME_RESERVATION_KEY),15*MiB);assert.equal(creates,1);
 for(const bad of [{...frozen,completionAttempts:1},{...frozen,parts:{1:{phase:'issued'}}},{...frozen,remote:{...frozen.remote,uploadId:'wrong'}}]){
  h.kv.set(k,bad);const before=lists;
  assert.equal((await start(h)).status,'conflict');assert.equal(lists,before);
 }
});

test('frozen recovery accepts ordinary quoted ETags and rejects malformed control characters before provider IO',async()=>{
 for(const tag of ['"runner"','"one"','"123abcdef"','"a\\nb"','"a\nb"','"a\rb"','""','unquoted','"a"b"']){
  const valid=!['"a\nb"','"a\rb"','""','unquoted','"a"b"'].includes(tag);
  const h=harness();h.service.directV2Start=async()=>response;
  assert.equal((await start(h)).status,'ready');
  const k=DRIME_DIRECT_V2_PREFIX+id;
  const frozen={...h.kv.get(k),stage:'conflict',parts:{1:{phase:'confirmed',size:5*MiB,etag:tag}}};
  h.kv.set(k,frozen);let lists=0;
  h.service.directV2List=async()=>{lists++;return [{PartNumber:1,Size:5*MiB,ETag:tag}];};
  assert.equal((await start(h)).status,valid?'ready':'conflict');
  assert.equal(lists,valid?1:0);
  assert.deepEqual(h.kv.get(k).parts,frozen.parts);
  assert.equal(h.kv.get(DRIME_RESERVATION_KEY),15*MiB);
 }
});

test('stale empty creation retries once without another reservation and fences concurrent callers',async()=>{
 const h=harness();let creates=0;
 h.service.directV2Start=async()=>{creates++;throw Error('disabled or lost reply');};
 assert.equal((await start(h)).status,'creation_pending');
 const k=DRIME_DIRECT_V2_PREFIX+id;
 const at=(time,o=owner,enabled=true)=>beginDirectV2(h.storage,h.service,enabled,spec,o,5*MiB,'folder:','media:',time);
 assert.equal((await at(300099)).status,'creation_pending');
 assert.equal((await at(300100,'d'.repeat(64))).status,'conflict');
 assert.equal((await at(300100,owner,false)).status,'creation_pending');
 assert.equal(creates,1);
 h.service.directV2Start=async()=>{creates++;return response;};
 const results=await Promise.all([at(300100),at(300100)]);
 assert.ok(results.some(r=>r.status==='ready'));
 assert.equal(creates,2);assert.equal(h.kv.get(k).stage,'parts');
 assert.ok(results.every(r=>r.freshEmptySession===undefined));
 assert.equal(h.kv.get(k).creationAttempts,2);
 assert.equal(h.kv.get(DRIME_RESERVATION_KEY),15*MiB);
 assert.equal((await at(900100)).status,'ready');assert.equal(creates,2);
});
test('a late first creation cannot replace the claimed second session',async()=>{
 const h=harness();let entered,release;
 const started=new Promise(r=>{entered=r;}),held=new Promise(r=>{release=r;});let calls=0;
 h.service.directV2Start=async()=>{if(++calls===1){entered();await held;return response;}return {...response,uploadId:'replacement'};};
 const first=start(h);await started;
 const second=await beginDirectV2(h.storage,h.service,true,spec,owner,5*MiB,'folder:','media:',300100);
 assert.equal(second.status,'ready');
 release();assert.equal((await first).status,'creation_pending');
 assert.equal(h.kv.get(DRIME_DIRECT_V2_PREFIX+id).remote.uploadId,'replacement');
 assert.equal(h.kv.get(DRIME_RESERVATION_KEY),15*MiB);
});
test('second ambiguous creation never creates a third or retries a journal with remote evidence',async()=>{
 const h=harness();let calls=0;h.service.directV2Start=async()=>{calls++;throw Error('lost');};
 const at=time=>beginDirectV2(h.storage,h.service,true,spec,owner,5*MiB,'folder:','media:',time);
 await at(100);const k=DRIME_DIRECT_V2_PREFIX+id,prior=h.kv.get(k);
 h.kv.set(k,{...prior,remote:{key:remoteKey,uploadId:'known'}});
 assert.equal((await at(300100)).status,'creation_pending');assert.equal(calls,1);
 h.kv.set(k,prior);await at(300100);await at(900100);
 assert.equal(calls,2);assert.equal(h.kv.get(DRIME_RESERVATION_KEY),15*MiB);
});
test('production bridge source explicitly configures the private direct gate',()=>{
 const cfg=JSON.parse(readFileSync('integrations/drime/wrangler.jsonc','utf8'));
 assert.equal(cfg.vars.DRIME_DIRECT_V2_ENABLED,'1');
 assert.equal(cfg.keep_vars,true);
});

test('checked completion capability is allowlisted from the private bridge only',async()=>{
 const h=harness();h.service.directV2Start=async()=>({...response,checkedCompletion:'v1',untrustedField:'discard'});
 assert.equal((await start(h)).status,'ready');
 const session=h.kv.get(DRIME_DIRECT_V2_PREFIX+id).providerSession;
 assert.equal(session.checkedCompletion,'v1');assert.equal(session.untrustedField,undefined);
 const old=harness();old.service.directV2Start=async()=>({...response,checkedCompletion:'unknown'});
 await start(old);assert.equal(old.kv.get(DRIME_DIRECT_V2_PREFIX+id).providerSession.checkedCompletion,undefined);
});

test('first window is ephemeral, one-time and only cached after the winning session CAS',async()=>{
 const h=harness(),memory=new PreparedDirectWindows(),grants=[1,2].map(partNumber=>({partNumber,url:'https://synthetic.invalid/fixture-'+partNumber,useBefore:90000}));
 h.service.directV2Start=async(f,p,prepare)=>{assert.equal(prepare,true);return {...response,preparedFirstWindow:grants};};
 const result=await beginDirectV2(h.storage,h.service,true,spec,owner,5*MiB,'folder:','media:',100,memory);
 assert.deepEqual(result,{status:'ready',freshEmptySession:true});
 const j=h.kv.get(DRIME_DIRECT_V2_PREFIX+id);
 assert.doesNotMatch(JSON.stringify(j),/synthetic.invalid|preparedFirstWindow/);
 assert.equal(memory.take(id,'d'.repeat(64),j.providerSession,[1,2],101),undefined);
 assert.equal(memory.take(id,owner,{...j.providerSession,uploadId:'other'},[1,2],101),undefined);
 assert.deepEqual(memory.take(id,owner,j.providerSession,[1,2],101),grants);
 assert.equal(memory.take(id,owner,j.providerSession,[1,2],101),undefined);
 assert.deepEqual(await beginDirectV2(h.storage,h.service,true,spec,owner,5*MiB,'folder:','media:',101,memory),{status:'ready'});
 assert.equal(memory.take(id,owner,j.providerSession,[1,2],101),undefined);
 memory.remember(id,owner,j.providerSession,grants,100);
 assert.equal(memory.take(id,owner,j.providerSession,[1,2],30100),undefined);
});

test('V4 local rejection avoids quota network calls and keeps identity and folder checks',async()=>{
 const h=harness(),flight=new ReadOnlyQuotaFlight();
 const check=(s=spec)=>checkLegacyDrimeRecovery(h.storage,h.service,'1',s,'folder:',-1,flight);
 assert.deepEqual(await check({...spec,folderKey:'missing'}),{ready:false,reason:'folder_missing'});
 h.kv.set(DRIME_DIRECT_V2_PREFIX+id,{});
 assert.deepEqual(await check(),{ready:false,reason:'existing_journal'});
 assert.equal(h.calls(),0);
});
test('V4 simultaneous advisory quota checks share only in-flight request, then reserve reads fresh quota',async()=>{
 const h=harness(),flight=new ReadOnlyQuotaFlight();
 let count=0,resolve,entered;
 const waiting=new Promise(r=>{resolve=r;}),started=new Promise(r=>{entered=r;});
 h.service.getQuota=async()=>{count++;if(count===1){entered();await waiting;}return {connected:true,totalBytes:20*MiB,usedBytes:0,availableBytes:20*MiB};};
 const check=()=>checkLegacyDrimeRecovery(h.storage,h.service,'1',spec,'folder:',-1,flight);
 const a=check(),b=check();await started;
 // Let the second advisory reader join before releasing the fixture.
 await new Promise(r=>setImmediate(r));
 resolve();
 assert.deepEqual(await Promise.all([a,b]),[{ready:true,reason:'ready'},{ready:true,reason:'ready'}]);
 assert.equal(count,1);
 assert.equal((await h.run()).status,'reserved');
 assert.equal(count,2);
 const other={...spec,id:'22222222-2222-4222-8222-222222222222',size:MiB};
 assert.equal((await checkLegacyDrimeRecovery(h.storage,h.service,'1',other,'folder:',-1,flight)).ready,true);
 assert.equal(count,3);
});
test('V4 shared quota failures are never retained or treated as capacity',async()=>{
 const h=harness(),flight=new ReadOnlyQuotaFlight();let calls=0;
 h.service.getQuota=async()=>{calls++;if(calls===1)throw Error('fixture offline');return {connected:true,totalBytes:20*MiB,usedBytes:20*MiB,availableBytes:0};};
 const check=()=>checkLegacyDrimeRecovery(h.storage,h.service,'1',spec,'folder:',-1,flight);
 assert.deepEqual(await check(),{ready:false,reason:'quota_unverified'});
 assert.deepEqual(await check(),{ready:false,reason:'insufficient_space'});
 assert.equal(calls,2);
});
