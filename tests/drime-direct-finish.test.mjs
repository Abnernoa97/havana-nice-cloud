import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const coordinator=url(stripTypeScriptTypes(readFileSync('integrations/drime/coordinator.ts','utf8'),{mode:'strip'}));
const admission=url("export const DRIME_DIRECT_V2_PREFIX='drime-direct-v2:';");
const src=stripTypeScriptTypes(readFileSync('integrations/drime/direct/finish.ts','utf8'),{mode:'strip'}).replace("'../coordinator'","'"+coordinator+"'").replace("'../upload-admission'","'"+admission+"'");
const {finishDirect,attachDirectThumbnail,confirmedDirectSource}=await import(url(src));
const {DRIME_RESERVATION_KEY}=await import(coordinator);
const id='11111111-1111-4111-8111-111111111111',owner='a'.repeat(64),sourceHash='b'.repeat(64),partBytes=5*1024*1024,size=partBytes+64,key='uploads/'+id+'/22222222-2222-4222-8222-222222222222',uploadId='fixture',approvedScope='c'.repeat(64),journalKey='drime-direct-v2:'+id;
const spec={id,name:'fixture.mp4',size,mime:'video/mp4',sha256:sourceHash,folderKey:'album',eventName:'Fixture'};
const proof={remoteId:'123',remoteHash:'privatehash',name:spec.name,size,mimeType:spec.mime,privateEntry:true};
const parts=[{PartNumber:1,ETag:'"one"',Size:partBytes},{PartNumber:2,ETag:'"two"',Size:64}];
const {writeTrackedCatalogRevision,CATALOG_HISTORY_KEY,emptyHistory,collectHistory}=await import(url(stripTypeScriptTypes(readFileSync('worker/catalog-durable-history.ts','utf8'),{mode:'strip'})));
function harness(history=false){
 const journal={version:2,id,owner,sourceHash,spec,geometry:{size,partBytes,count:2},remote:{key,uploadId},approvedScope,stage:'parts',parts:{1:{phase:'confirmed',etag:'"one"',size:partBytes},2:{phase:'confirmed',etag:'"two"',size:64}},providerSession:{version:2,kind:'multipart',key,uploadId,partBytes,approvedScope,file:{filename:spec.name,size,mime:spec.mime,extension:'mp4',workspaceId:0}},updatedAt:100};
 const kv=new Map([[journalKey,journal],['folder:album',{}],[DRIME_RESERVATION_KEY,size+42]]);
 let chain=Promise.resolve(),completed=0,registered=0,verified=0,changed=0;
 const storage={get:async k=>structuredClone(kv.get(k)),transaction:fn=>{const p=chain.then(async()=>{const next=new Map(kv);const result=await fn({get:async k=>structuredClone(next.get(k)),put:async(k,v)=>{if(typeof k==='string')next.set(k,structuredClone(v));else for(const [id,value] of Object.entries(k))next.set(id,structuredClone(value));}});kv.clear();for(const [k,v] of next)kv.set(k,v);return result;});chain=p.catch(()=>{});return p;}};
 const service={directV2List:async()=>structuredClone(parts),directV2Complete:async(s,p)=>{completed++;assert.deepEqual(p,parts);assert.equal(kv.get(journalKey).stage,'completing');return {bytesComplete:true};},registerMultipart:async(s,h)=>{registered++;assert.equal(h,sourceHash);assert.equal(kv.get(journalKey).stage,'registering');return proof;},findRegisteredMultipart:async()=>{verified++;return proof;}};
 if(history){kv.set('revision','r0');kv.set(CATALOG_HISTORY_KEY,emptyHistory('r0'));}
 const catalog={folderPrefix:'folder:',mediaPrefix:'media:',revisionKey:'revision',writeRevision:history?(tx,from,to,key)=>writeTrackedCatalogRevision(tx,'revision',from,to,{media:[key],accounts:[]}):undefined,remoteIndex:(a,r)=>'index:'+a+':'+r,changed:()=>{changed++;}};
 return {kv,service,source:(o=owner)=>confirmedDirectSource(storage,id,o,catalog),attach:(bytes,o=owner,now=1000000)=>attachDirectThumbnail(storage,service,true,id,o,bytes,catalog,()=>now),run:(o=owner,e=true,time=100)=>finishDirect(storage,service,e,id,o,catalog,()=>time),counts:()=>({completed,registered,verified,changed})};
}
test('finish once, exact private proof, atomic catalog/index/revision and one reservation release',async()=>{
 const h=harness();const out=await h.run();assert.equal(out.status,'catalogued');assert.equal(out.receipt.remoteId,'123');assert.equal(out.receipt.verified,true);
 assert.equal(h.kv.get('media:drime:'+id).sha256Checksum,sourceHash);assert.equal(h.kv.get('index:drime:primary:123'),'drime:'+id);assert.equal(h.kv.get(DRIME_RESERVATION_KEY),42);
 assert.deepEqual(await h.run(owner,false),out);assert.deepEqual(h.counts(),{completed:1,registered:1,verified:1,changed:1});
});
test('concurrent finish has only one complete and register',async()=>{
 const h=harness();await Promise.all([h.run(),h.run()]);assert.equal((await h.run()).status,'catalogued');assert.equal(h.counts().completed,1);assert.equal(h.counts().registered,1);assert.equal(h.counts().changed,1);
});
test('lost completion reply never retries or publishes',async()=>{
 const h=harness();let calls=0;h.service.directV2Complete=async()=>{calls++;throw Error('lost');};
 assert.equal((await h.run()).status,'pending');assert.equal((await h.run()).status,'pending');assert.equal(calls,1);assert.equal(h.kv.get(journalKey).stage,'completing');assert.equal(h.kv.get(DRIME_RESERVATION_KEY),size+42);
});
test('lost registration reply recovers exact private object without repeating register',async()=>{
 const h=harness();let calls=0;h.service.registerMultipart=async()=>{calls++;throw Error('lost');};
 assert.equal((await h.run()).status,'pending');assert.equal((await h.run()).status,'catalogued');assert.equal(calls,1);
});
test('wrong owner, incomplete parts, altered ETag, missing proof and catalog collision do not publish',async()=>{
 const h=harness();assert.equal((await h.run('d'.repeat(64))).status,'pending');assert.equal(h.counts().completed,0);
 const i=harness();delete i.kv.get(journalKey).parts[2];assert.equal((await i.run()).status,'incomplete');
 const m=harness();m.service.directV2List=async()=>[{...parts[0],ETag:'"changed"'},parts[1]];assert.equal((await m.run()).status,'conflict');
 const n=harness();n.service.findRegisteredMultipart=async()=>null;assert.equal((await n.run()).status,'pending');assert.equal(n.kv.get(journalKey).stage,'remote_saved');assert.equal(n.kv.get(DRIME_RESERVATION_KEY),size+42);
 const c=harness();c.kv.set('index:drime:primary:123','unrelated');assert.equal((await c.run()).status,'pending');assert.equal(c.kv.get('index:drime:primary:123'),'unrelated');assert.equal(c.kv.get(DRIME_RESERVATION_KEY),size+42);
});

test('ambiguous completion with full exact live ledger permits only one bounded retry of same session',async()=>{
 const h=harness();let calls=0;
 h.service.directV2Complete=async(s,p)=>{calls++;assert.equal(s.key,key);assert.equal(s.uploadId,uploadId);assert.deepEqual(p,parts);if(calls===1)throw Error('lost before completion');return {bytesComplete:true};};
 assert.equal((await h.run()).status,'pending');
 assert.equal((await h.run(owner,true,180099)).status,'pending');assert.equal(calls,1);
 const both=await Promise.all([h.run(owner,true,180100),h.run(owner,true,180100)]);
 assert.ok(both.some(x=>x.status==='catalogued'));assert.equal(calls,2);assert.equal(h.counts().registered,1);
 assert.equal(h.kv.get(journalKey).completionAttempts,2);assert.equal(h.kv.get(DRIME_RESERVATION_KEY),42);
});
test('empty, unavailable or mismatched ledger never proves completion or authorizes repeat',async()=>{
 for(const list of [async()=>[],async()=>{throw Error('unavailable');},async()=>[{...parts[0],ETag:'"wrong"'},parts[1]]]){
  const h=harness();let calls=0;h.service.directV2Complete=async()=>{calls++;throw Error('lost');};
  assert.equal((await h.run()).status,'pending');h.service.directV2List=list;
  assert.equal((await h.run(owner,true,180100)).status,'completion_unconfirmed');
  assert.equal(calls,1);assert.equal(h.counts().registered,0);assert.equal(h.kv.get(DRIME_RESERVATION_KEY),size+42);assert.equal(h.kv.get(journalKey).stage,'completing');
 }
});
test('second ambiguous completion retains original journal and never permits third mutation',async()=>{
 const h=harness();let calls=0;h.service.directV2Complete=async()=>{calls++;throw Error('lost');};
 await h.run();await h.run(owner,true,180100);
 assert.equal((await h.run(owner,true,360100)).status,'completion_unconfirmed');assert.equal(calls,2);
 assert.equal(h.kv.get(journalKey).completionAttempts,2);assert.equal(h.counts().registered,0);assert.equal(h.kv.get(DRIME_RESERVATION_KEY),size+42);
});


test('a missing or unavailable remote proof uses a durable cooldown and never repeats registration',async()=>{
 const h=harness();let calls=0;const original=h.service.findRegisteredMultipart;
 h.service.findRegisteredMultipart=async()=>{calls++;return null;};
 assert.equal((await h.run()).status,'pending');
 assert.equal(h.kv.get(journalKey).stage,'remote_saved');
 assert.equal(h.kv.get(journalKey).proofRetryAt,30100);
 assert.equal((await h.run(owner,true,30099)).status,'pending');assert.equal(calls,1);
 h.service.findRegisteredMultipart=async()=>{calls++;return original();};
 assert.equal((await h.run(owner,true,30100)).status,'catalogued');assert.equal(calls,2);
 assert.equal(h.counts().registered,1);assert.equal(h.kv.get(DRIME_RESERVATION_KEY),42);
});
test('concurrent verification retry claims one durable proof lease',async()=>{
 const h=harness();let release,entered;const gate=new Promise(r=>{release=r;});const started=new Promise(r=>{entered=r;});
 const original=h.service.findRegisteredMultipart;let calls=0;
 h.service.findRegisteredMultipart=async()=>{calls++;entered();await gate;return original();};
 const first=h.run();await started;
 const second=await h.run(owner,true,101);assert.equal(second.status,'pending');assert.equal(calls,1);
 release();assert.equal((await first).status,'catalogued');assert.equal(h.counts().registered,1);
});

const jpeg=new Uint8Array([255,216,255,217]).buffer;
function derivative(h){
 let writes=0;
 h.service.getQuota=async()=>({connected:true,availableBytes:1024*1024});
 h.service.storeSmall=async(f,b)=>{writes++;assert.equal(f.name,'HAVANA-DRIME-THUMB-123.jpg');assert.equal(f.size,b.byteLength);return {remoteId:'124',remoteHash:'private-thumb',name:f.name,mimeType:'image/jpeg',size:b.byteLength,privateEntry:true};};
 h.service.readStoredThumbnail=async(o,t)=>{assert.equal(o.remoteId,'123');assert.equal(t.remoteId,'124');return new Response(jpeg,{headers:{'content-length':'4'}});};
 return ()=>writes;
}
test('post-DONE optional private thumbnail attaches once, keeps original and releases only its own reservation',async()=>{
 const h=harness(),writes=derivative(h);assert.equal((await h.attach(jpeg)).status,'rejected');assert.equal(writes(),0);
 const original=await h.run();assert.equal(original.status,'catalogued');
 assert.equal((await h.attach(jpeg,'d'.repeat(64))).status,'rejected');
 const both=await Promise.all([h.attach(jpeg),h.attach(jpeg)]);assert.ok(both.some(x=>x.status==='attached'));assert.equal(writes(),1);
 assert.equal(h.kv.get('media:drime:'+id).drimeThumbnail.remoteId,'124');
 assert.equal(h.kv.get('media:drime:'+id).sha256Checksum,sourceHash);
 assert.equal(h.kv.get(DRIME_RESERVATION_KEY),42);assert.deepEqual(await h.run(),original);
 assert.equal((await h.attach(jpeg)).status,'already');assert.equal(writes(),1);assert.equal(h.counts().registered,1);
});
test('lost derivative receipt never repeats storage or blocks the catalogued master',async()=>{
 const h=harness();derivative(h);let writes=0;h.service.storeSmall=async()=>{writes++;throw Error('lost');};
 const original=await h.run();assert.equal((await h.attach(jpeg)).status,'pending');assert.equal((await h.attach(jpeg)).status,'pending');
 assert.equal(writes,1);assert.equal(h.kv.get(journalKey).directThumbnail.stage,'creating');assert.equal(h.kv.get(DRIME_RESERVATION_KEY),46);
 assert.deepEqual(await h.run(),original);assert.equal(h.counts().registered,1);
});
test('saved derivative is reverified without a second write and delete intent prevents attachment',async()=>{
 const h=harness(),writes=derivative(h);await h.run();const verify=h.service.readStoredThumbnail;
 h.service.readStoredThumbnail=async()=>new Response(null,{status:503});
 assert.equal((await h.attach(jpeg)).status,'pending');assert.equal(h.kv.get(journalKey).directThumbnail.stage,'saved');
 h.service.readStoredThumbnail=verify;h.kv.set('drime-delete:drime:'+id,{});
 assert.equal((await h.attach(jpeg)).status,'rejected');assert.equal(writes(),1);
 h.kv.delete('drime-delete:drime:'+id);assert.equal((await h.attach(jpeg)).status,'attached');assert.equal(writes(),1);
});

test('direct HD admission needs catalogued exact image identity, correct owner and no deletion',async()=>{
 const h=harness();
 assert.equal(await h.source(),null);
 await h.run();
 assert.equal(await h.source(),null); // fixture is video
 const journal=h.kv.get(journalKey),record=h.kv.get('media:drime:'+id);
 const photo={...record,mimeType:'image/jpeg',name:'fixture.jpg'};
 const imageJournal={...journal,spec:{...journal.spec,mime:'image/jpeg',name:'fixture.jpg'},providerSession:{...journal.providerSession,file:{...journal.providerSession.file,mime:'image/jpeg',filename:'fixture.jpg',extension:'jpg'}},registered:{...journal.registered,name:'fixture.jpg',mimeType:'image/jpeg'},item:photo};
 h.kv.set(journalKey,imageJournal);h.kv.set('media:drime:'+id,photo);
 assert.deepEqual(await h.source(),{key:'drime:'+id,sha256:sourceHash});
 assert.equal(await h.source('d'.repeat(64)),null);
 h.kv.set('media:drime:'+id,{...photo,remoteHash:'unrelated'});
 assert.equal(await h.source(),null);
 h.kv.set('media:drime:'+id,photo);h.kv.set('drime-delete:drime:'+id,{});
 assert.equal(await h.source(),null);
});

test('thumbnail recovery needs no bytes, preserves original, and never repeats a lost write',async()=>{
 const h=harness();derivative(h);let writes=0,lookups=0;
 h.service.storeSmall=async()=>{writes++;throw Error('lost');};
 const original=await h.run();await h.attach(jpeg);
 h.service.findThumbnailReceipt=async(o,t)=>{
  lookups++;assert.equal(o.remoteId,'123');assert.equal(t.size,4);
  return {remoteId:'124',remoteHash:'private-thumb',name:'HAVANA-DRIME-THUMB-123.jpg',mimeType:'image/jpeg',size:4};
 };
 assert.equal((await h.attach(null,'d'.repeat(64),1030000)).status,'rejected');
 assert.equal((await h.attach(null,owner,1029999)).status,'pending');assert.equal(lookups,0);
 const results=await Promise.all([h.attach(null,owner,1030000),h.attach(null,owner,1030000)]);
 assert.ok(results.some(x=>x.status==='attached'));assert.equal(lookups,1);assert.equal(writes,1);
 assert.equal(h.kv.get(DRIME_RESERVATION_KEY),42);assert.deepEqual(await h.run(),original);
 assert.equal((await h.attach(null,owner,1200000)).status,'already');
});
test('inconclusive thumbnail lookup retains quota and respects durable cooldown and deletion',async()=>{
 const h=harness();derivative(h);let writes=0,lookups=0;
 h.service.storeSmall=async()=>{writes++;throw Error('lost');};await h.run();await h.attach(jpeg);
 h.service.findThumbnailReceipt=async()=>{lookups++;return null;};
 assert.equal((await h.attach(null,owner,1030000)).status,'pending');
 assert.equal((await h.attach(null,owner,1149999)).status,'pending');assert.equal(lookups,1);
 assert.equal((await h.attach(null,owner,1150000)).status,'pending');
 assert.equal((await h.attach(null,owner,1270000)).status,'pending');assert.equal(lookups,2);
 assert.equal(writes,1);assert.equal(h.kv.get(DRIME_RESERVATION_KEY),46);
 h.kv.set('drime-delete:drime:'+id,{});
 assert.equal((await h.attach(null,owner,1390000)).status,'rejected');
});
test('known saved thumbnail recovers without bytes or a new storage mutation',async()=>{
 const h=harness(),writes=derivative(h);await h.run();const verify=h.service.readStoredThumbnail;
 h.service.readStoredThumbnail=async()=>new Response(null,{status:503});
 await h.attach(jpeg);h.service.readStoredThumbnail=verify;
 assert.equal((await h.attach(null)).status,'attached');assert.equal(writes(),1);
 assert.equal(h.kv.get(DRIME_RESERVATION_KEY),42);
});

test('incomplete listing before final completion is retryable, not permanent conflict',async()=>{
 const h=harness(),prior=structuredClone(h.kv.get(journalKey)),originalList=h.service.directV2List;
 for(const listing of [[],[parts[0]],[parts[1]],null]){
  h.service.directV2List=async()=>listing;
  assert.deepEqual(await h.run(),{status:'pending',phase:'list_incomplete'});
  assert.deepEqual(h.kv.get(journalKey),prior);
 }
 assert.equal(h.kv.get(DRIME_RESERVATION_KEY),size+42);
 h.service.directV2List=originalList;
 assert.equal((await h.run()).status,'catalogued');
});

test('B3 durable registration identity is passed to proof; lost registration still uses discovery',async()=>{
 const h=harness();let seen;
 h.service.findRegisteredMultipart=async(s,hash,known)=>{seen=known;return proof;};
 assert.equal((await h.run()).status,'catalogued');assert.deepEqual(seen,proof);
 const lost=harness();lost.service.registerMultipart=async()=>{throw Error('lost');};
 lost.service.findRegisteredMultipart=async(s,hash,known)=>{assert.equal(known,undefined);return proof;};
 assert.equal((await lost.run()).status,'pending');assert.equal((await lost.run()).status,'catalogued');
});

test('checked completion uses only bridge fresh list, one claim and final proof; legacy path unchanged',async()=>{
 const h=harness();h.kv.get(journalKey).providerSession.checkedCompletion='v1';
 let outerLists=0,closes=0;h.service.directV2List=async()=>{outerLists++;return parts;};
 const original=h.service.directV2Complete;
 h.service.directV2Complete=async(s,p,mode)=>{closes++;assert.equal(mode,'checked-v1');assert.match(h.kv.get(journalKey).completionClaim,/^[a-f0-9-]{36}$/);return original(s,p);};
 await Promise.all([h.run(),h.run()]);
 assert.equal((await h.run()).status,'catalogued');assert.equal(outerLists,0);assert.equal(closes,1);
 assert.deepEqual(h.counts(),{completed:1,registered:1,verified:1,changed:1});
});
test('checked completion explicit no-POST response restores only its claim; unknown response retains recovery',async()=>{
 for(const reason of ['list_incomplete','list_unavailable','conflict']){
  const h=harness();h.kv.get(journalKey).providerSession.checkedCompletion='v1';
  const original=h.service.directV2Complete;
  h.service.directV2Complete=async()=>({bytesComplete:false,notStarted:reason});
  const result=await h.run();
  assert.equal(result.status,reason==='conflict'?'conflict':'pending');
  assert.equal(h.kv.get(journalKey).stage,reason==='conflict'?'conflict':'parts');
  assert.equal(h.kv.get(journalKey).completionAttempts,undefined);
  assert.equal(h.kv.get(journalKey).completionClaim,undefined);
  assert.equal(h.kv.get(DRIME_RESERVATION_KEY),size+42);
  if(reason!=='conflict'){h.service.directV2Complete=original;assert.equal((await h.run()).status,'catalogued');}
 }
 const h=harness();h.kv.get(journalKey).providerSession.checkedCompletion='v1';
 h.service.directV2Complete=async()=>{throw Error('lost response');};
 assert.equal((await h.run()).status,'pending');assert.equal(h.kv.get(journalKey).stage,'completing');
 assert.equal(h.kv.get(journalKey).completionAttempts,1);assert.equal(h.counts().registered,0);
});
test('late pre-mutation reply cannot reset a newer completion claim',async()=>{
 const h=harness();h.kv.get(journalKey).providerSession.checkedCompletion='v1';
 let enter,release;const started=new Promise(r=>{enter=r;}),held=new Promise(r=>{release=r;});let calls=0;
 h.service.directV2Complete=async()=>{if(++calls===1){enter();await held;return {bytesComplete:false,notStarted:'list_incomplete'};}throw Error('lost second reply');};
 const first=h.run();await started;const second=await h.run(owner,true,180100);
 assert.equal(second.status,'pending');release();await first;
 assert.equal(h.kv.get(journalKey).stage,'completing');assert.equal(h.kv.get(journalKey).completionAttempts,2);
 assert.equal(h.counts().registered,0);
});


test('CAT02C2C direct finish writes history atomically only with optional gate and never on replay',async()=>{
 const h=harness(true);const out=await h.run();assert.equal(out.status,'catalogued');const rev=h.kv.get('revision');const history=h.kv.get(CATALOG_HISTORY_KEY);assert.deepEqual(collectHistory(history,'r0',rev),{media:['drime:'+id],accounts:[]});
 assert.deepEqual(await h.run(),out);assert.deepEqual(h.kv.get(CATALOG_HISTORY_KEY),history);assert.equal(h.counts().changed,1);
 const plain=harness();await plain.run();assert.equal(plain.kv.has(CATALOG_HISTORY_KEY),false);
});
