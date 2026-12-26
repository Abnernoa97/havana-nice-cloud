import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source=read('worker/upload-request-projections.ts');
const {
  normalizeDriveUploadName,normalizeDriveUploadSize,normalizeDriveUploadMimeType,
  normalizeDriveUploadFolderKey,normalizeDriveUploadEventName,isValidDriveUploadInput,
  eligibleDriveUploadAccounts,projectDriveUploadAccountSummary,
  projectDriveChunkResumeOffset,projectDriveUploadMediaRecord,
  needsNativeGoogleQuotaPreflight,parseNativeGoogleQuotaObservation,NATIVE_GOOGLE_QUOTA_GUARD_BYTES,
}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));

test('cleanup 01: upload name keeps optional trim semantics',()=>{
  assert.equal(normalizeDriveUploadName('  a.jpg  '),'a.jpg');
  assert.equal(normalizeDriveUploadName('  '),'');
  assert.equal(normalizeDriveUploadName(undefined),undefined);
});
test('cleanup 02: all upload routes keep Number coercion',()=>{
  assert.equal(normalizeDriveUploadSize('100'),100);
  assert.equal(normalizeDriveUploadSize(undefined),0);
  assert.equal(normalizeDriveUploadSize(null),0);
  assert.ok(Number.isNaN(normalizeDriveUploadSize('bad')));
  assert.equal(normalizeDriveUploadSize(-5),-5);
});
test('cleanup 03: MIME fallback remains exact',()=>{
  assert.equal(normalizeDriveUploadMimeType(' image/jpeg '),'image/jpeg');
  assert.equal(normalizeDriveUploadMimeType(''),'application/octet-stream');
  assert.equal(normalizeDriveUploadMimeType(null),'application/octet-stream');
});
test('cleanup 04: empty target folder means root',()=>{
  assert.equal(normalizeDriveUploadFolderKey(' a '),'a');
  assert.equal(normalizeDriveUploadFolderKey('  '),null);
  assert.equal(normalizeDriveUploadFolderKey(undefined),null);
});
test('cleanup 05: upload event default remains RAÍZ',()=>{
  assert.equal(normalizeDriveUploadEventName(' Event '),'Event');
  assert.equal(normalizeDriveUploadEventName(' '),'RAÍZ');
  assert.equal(normalizeDriveUploadEventName(undefined),'RAÍZ');
});
test('cleanup 06: positive finite size and nonempty name are required',()=>{
  assert.equal(isValidDriveUploadInput('x',1),true);
  for(const size of [0,-1,NaN,Infinity])assert.equal(isValidDriveUploadInput('x',size),false);
  assert.equal(isValidDriveUploadInput(undefined,1),false);
  assert.equal(isValidDriveUploadInput('',1),false);
});
test('cleanup 07: identical quota ranking for fast, native and session uploads',()=>{
  const items=[
    {id:'unknown',quotaLimit:null,quotaUsage:null},
    {id:'first',quotaLimit:100,quotaUsage:10},
    {id:'second',quotaLimit:120,quotaUsage:30},
    {id:'short',quotaLimit:100,quotaUsage:99},
  ];
  const before=JSON.stringify(items);
  const ranked=eligibleDriveUploadAccounts(items,90);
  assert.deepEqual(ranked.map(x=>x.account.id),['first','second']);
  assert.deepEqual(ranked.map(x=>x.freeBytes),[90,90]);
  assert.strictEqual(ranked[0].account,items[1]);
  assert.deepEqual(eligibleDriveUploadAccounts(items,91),[]);
  assert.equal(JSON.stringify(items),before);
});
test('cleanup 08: shared account response never exposes refresh token',()=>{
  const account={id:'a',email:'a@example.test',displayName:'A',refreshToken:'secret'};
  assert.deepEqual(projectDriveUploadAccountSummary(account,123),{
    id:'a',email:'a@example.test',displayName:'A',freeBytes:123,
  });
});
test('cleanup 09: Google 308 with missing or partial Range',()=>{
  assert.equal(projectDriveChunkResumeOffset(null),0);
  assert.equal(projectDriveChunkResumeOffset(''),0);
  assert.equal(projectDriveChunkResumeOffset('bytes=0-0'),1);
  assert.equal(projectDriveChunkResumeOffset('bytes=0-1048575'),1048576);
  assert.equal(projectDriveChunkResumeOffset('BYTES=0-41'),42);
  assert.equal(projectDriveChunkResumeOffset('invalid'),0);
});
test('cleanup 10: upload recovery and fresh completion preserve different metadata',()=>{
  const upload={accountId:'acct',accountEmail:'x@example.test',fileName:'old.jpg',
    size:150,mimeType:'image/jpeg',eventName:'RAÍZ',folderKey:null,
    remoteId:'remote',remoteName:'new.jpg',remoteSize:170,remoteMimeType:'image/png'};
  const before=JSON.stringify(upload);
  const resumed=projectDriveUploadMediaRecord(upload,'key','date',null);
  assert.deepEqual(resumed,{
    key:'key',remoteId:'remote',accountId:'acct',accountEmail:'x@example.test',
    name:'new.jpg',size:170,mimeType:'image/png',eventName:'RAÍZ',
    folderKey:null,uploadedAt:'date',source:'app',
  });
  assert.equal(Object.hasOwn(resumed,'md5Checksum'),false);
  const file={id:'new-id',name:'newer.jpg',size:'202',mimeType:'image/webp',md5Checksum:'hash'};
  const completed=projectDriveUploadMediaRecord(upload,'new-key','new-date',file);
  assert.deepEqual(completed,{
    key:'new-key',remoteId:'new-id',accountId:'acct',accountEmail:'x@example.test',
    name:'newer.jpg',size:202,mimeType:'image/webp',eventName:'RAÍZ',
    folderKey:null,uploadedAt:'new-date',source:'app',
    md5Checksum:'hash',sha256Checksum:null,
  });
  assert.equal(JSON.stringify(upload),before);
});
test('Worker retains Google network calls, durable upload sessions and catalog ownership',()=>{
  const w=readWorkerImplementation();
  const start=w.indexOf("if (url.pathname === '/api/google/upload/fast'");
  const end=w.indexOf("if (url.pathname === '/api/oauth/google/start'",start);
  assert.ok(start>0&&end>start);
  const region=w.slice(start,end);
  assert.equal(region.split('eligibleDriveUploadAccounts(accounts, size)').length,4);
  assert.equal(region.split('projectDriveUploadAccountSummary(selected, eligible[0].freeBytes)').length,3);
  assert.equal(region.split('projectDriveUploadAccountSummary(selected, selectedFreeBytes)').length,2);
  assert.equal(region.split('isValidDriveUploadInput(name, size)').length,4);
  assert.equal(region.split('projectDriveUploadMediaRecord(').length,3);
  for(const required of [
    "const name = rawName ? decodeURIComponent(rawName) : '';",
    'await refreshGoogleAccessToken(selected.refreshToken, env)',
    'await initiateDriveUpload(accessToken, name, type, size)',
    'await store.registerUploadSession(completedUpload)',
    'await store.registerMediaIdempotent(record)',
    'await store.deleteUploadSession(uploadKey)',
    'projectDriveChunkResumeOffset(committedRange)',
  ]) assert.ok(region.includes(required),'lost upload contract: '+required);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
});


// Exercise the actual candidate Durable Object methods against a counted
// transactional storage fixture, not a reimplementation of the algorithm.
const catalogSource=read('worker/catalog-views.ts');
const {validMediaProviderIdentity, projectMediaRegistrationWrites, projectTrashedMediaRecord, projectProviderRemoteIndexKey}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(catalogSource,{mode:'strip'})).toString('base64'));
const workerSource=readWorkerImplementation();
const first=workerSource.indexOf('  async reserveFreshNativeGoogleIdentity(');
const last=workerSource.indexOf('  async registerNativeMediaRecoverable(',first);
assert.ok(first>0&&last>first);
const methods=stripTypeScriptTypes('class Candidate {\n'+workerSource.slice(first,last)+'\n}',{mode:'strip'});
const {writeTrackedCatalogRevision,CATALOG_HISTORY_KEY,emptyHistory,collectHistory}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('worker/catalog-durable-history.ts'),{mode:'strip'})).toString('base64'));
const Candidate=new Function('writeTrackedCatalogRevision','NATIVE_FRESH_PREFIX','NATIVE_FRESH_TTL_MS','MEDIA_PREFIX','FOLDER_PREFIX','CATALOG_REVISION_KEY','remoteMediaIndexKey','validMediaProviderIdentity','projectMediaRegistrationWrites','projectTrashedMediaRecord',methods+'\nreturn Candidate;')(writeTrackedCatalogRevision,'native-fresh-google:',604800000,'media:','folder:','meta:catalog-revision',(a,r)=>projectProviderRemoteIndexKey(a,r,'remote-media:'),validMediaProviderIdentity,projectMediaRegistrationWrites,projectTrashedMediaRecord);
function fixture(count){
 const data=new Map(Array.from({length:count},(_,i)=>['media:historical-'+i,{key:'historical-'+i,accountId:'acct',remoteId:'old-'+i}]));
 const cost={get:0,put:0,del:0,list:0,notify:0};
 const store=new Candidate();
 const tx={
  get:async key=>{cost.get++;return data.get(key);},
  put:async(key,value)=>{if(typeof key==='string'){cost.put++;data.set(key,value);}else{for(const [k,v] of Object.entries(key)){cost.put++;data.set(k,v);}}},
  delete:async key=>{cost.del++;data.delete(key);},
  list:async()=>{cost.list++;throw Error('global catalog read forbidden');},
 };
 store.ctx={storage:{transaction:async fn=>fn(tx)}};
 store.driveRunCache={clear(){}};
 store.legacyMediaAbsence={noteIndexedWrite(){}};
 store.catalogRevisionJournal={record(){}};
 store.notifyCatalogChanged=()=>{cost.notify++;};
 return {store,data,cost};
}
const media=(i,folderKey=null)=>({key:'new-'+i,accountId:'acct',remoteId:'fresh-'+i,size:20,name:i+'.jpg',mimeType:'image/jpeg',eventName:'ROOT',folderKey,uploadedAt:'2026-12-04T12:00:00Z',source:'app'});
const verified=i=>({id:'fresh-'+i,size:'20',trashed:false});

test('six native uploads use identical bounded storage work with 1k, 6k and 12k existing media',async()=>{
 let baseline;
 for(const n of [1000,6000,12000]){
  const {store,data,cost}=fixture(n);
  for(let i=0;i<6;i++){
   assert.equal(await store.reserveFreshNativeGoogleIdentity('acct','fresh-'+i,20),true);
   const result=await store.registerFreshNativeGoogleMedia(media(i),verified(i));
   assert.equal(result.kind,'registered');
   assert.equal(data.get('remote-media:acct:fresh-'+i),'new-'+i);
   assert.equal(data.has('native-fresh-google:remote-media:acct:fresh-'+i),false);
  }
  assert.equal(cost.list,0);
  assert.equal(cost.notify,6);
  if(baseline)assert.deepEqual(cost,baseline);else baseline={...cost};
 }
 assert.deepEqual(baseline,{get:36,put:24,del:6,list:0,notify:6});
});
test('receipt admits only exact provider identity and size; pending registration does not consume it',async()=>{
 const {store,data,cost}=fixture(1000);
 assert.equal(await store.reserveFreshNativeGoogleIdentity('acct','fresh-1',20),true);
 for(const proof of [null,{...verified(1),id:'other'},{...verified(1),size:'21'},{...verified(1),trashed:true}]){
  assert.equal((await store.registerFreshNativeGoogleMedia(media(1),proof)).kind,'pending');
  assert.equal(data.has('media:new-1'),false);
 }
 assert.equal((await store.registerFreshNativeGoogleMedia(media(1),verified(1))).kind,'registered');
 assert.equal(cost.list,0);
 assert.equal((await store.registerFreshNativeGoogleMedia(media(1),verified(1))).kind,'legacy','consumed receipt is never a new creation grant');
 assert.equal((await store.registerFreshNativeGoogleMedia(media(2),verified(2))).kind,'legacy','old sessions keep recovery');
});
test('fresh path respects deleted album and does not overwrite concurrent Drive import',async()=>{
 const {store,data,cost}=fixture(1000);
 assert.equal(await store.reserveFreshNativeGoogleIdentity('acct','fresh-1',20),true);
 const deletedFolder=await store.registerFreshNativeGoogleMedia(media(1,'removed-folder'),verified(1));
 assert.equal(deletedFolder.item.folderKey,null);
 assert.ok(deletedFolder.item.trashedAt);
 assert.equal(await store.reserveFreshNativeGoogleIdentity('acct','fresh-2',20),true);
 const imported={...media(2),key:'already-imported',source:'google-drive'};
 data.set('remote-media:acct:fresh-2',imported.key);data.set('media:'+imported.key,imported);
 assert.deepEqual((await store.registerFreshNativeGoogleMedia(media(2),verified(2))).item,imported);
 assert.equal(data.has('media:new-2'),false);
 assert.equal(cost.list,0);
});
test('fresh registration cannot overwrite stale pointer, and admission is native visual only',async()=>{
 const {store,data}=fixture(1000);
 assert.equal(await store.reserveFreshNativeGoogleIdentity('acct','fresh-3',20),true);
 data.set('remote-media:acct:fresh-3','missing-target');
 assert.equal((await store.registerFreshNativeGoogleMedia(media(3),verified(3))).kind,'pending');
 assert.equal(data.get('remote-media:acct:fresh-3'),'missing-target');
 assert.equal(data.has('media:new-3'),false);
 const s=workerSource.slice(workerSource.indexOf("if (url.pathname === '/api/google/upload/native-session'"),workerSource.indexOf("if ((url.pathname === '/api/google/upload/session'"));
 assert.match(s,/NATIVE_GOOGLE_DIRECT_INDEX_ENABLED === '1'/);
 assert.match(s,/generateFreshNativeGoogleId\(accessToken\)/);
 assert.ok(s.indexOf('reserveFreshNativeGoogleIdentity')<s.indexOf('return json({\n          sessionUrl'));
 assert.doesNotMatch(read('wrangler.jsonc'),/NATIVE_GOOGLE_DIRECT_INDEX_ENABLED/);
});


test('native quota boundary has conservative 128 MiB margin and rejects unknown quota',()=>{
 const guard=NATIVE_GOOGLE_QUOTA_GUARD_BYTES;
 assert.equal(guard,128*1024*1024);
 assert.equal(needsNativeGoogleQuotaPreflight(guard+1001,1000),false);
 assert.equal(needsNativeGoogleQuotaPreflight(guard+1000,1000),true);
 assert.equal(needsNativeGoogleQuotaPreflight(1000,1000),true);
 assert.equal(needsNativeGoogleQuotaPreflight(Infinity,1000),true);
 assert.deepEqual(parseNativeGoogleQuotaObservation({limit:'100',usage:'90'}),{quotaLimit:100,quotaUsage:90,freeBytes:10});
 assert.deepEqual(parseNativeGoogleQuotaObservation({limit:'100',usage:'101'}),{quotaLimit:100,quotaUsage:101,freeBytes:0});
 for(const q of [undefined,{}, {limit:'100'},{limit:'100',usage:'-1'},{limit:'100',usage:'1e2'},{limit:'9007199254740992',usage:'1'}])assert.equal(parseNativeGoogleQuotaObservation(q),null);
});

test('native admission checks live quota only near capacity, moves to a verified available account and does not start an unsafe session',async()=>{
 const w=readWorkerImplementation();
 const begin=w.indexOf("if (url.pathname === '/api/google/upload/native-session'");
 const end=w.indexOf("if ((url.pathname === '/api/google/upload/session'",begin);
 const route=w.slice(begin,end);
 const code=stripTypeScriptTypes('(async()=>{'+route+'})()',{mode:'strip'});
 const run=new Function('url','request','env','json','googleStore','normalizeDriveUploadName','normalizeDriveUploadSize','normalizeDriveUploadMimeType','isValidDriveUploadInput','normalizeDriveUploadFolderKey','eligibleDriveUploadAccounts','needsNativeGoogleQuotaPreflight','parseNativeGoogleQuotaObservation','refreshGoogleAccessToken','getDriveAccount','googleQuotaChanged','initiateDriveUpload','projectDriveUploadAccountSummary','console',
 'return '+code);
 const size=1024;
 const account=(id,free)=>({id,email:id+'@test.invalid',displayName:id,refreshToken:id,quotaLimit:1024*1024*1024,quotaUsage:1024*1024*1024-free});
 async function simulate(accounts,quotas) {
  const checks=[],sessions=[],observations=[];
  const store={listStoredGoogleAccounts:async()=>accounts,getFolder:async()=>({key:'f'}),applyGoogleQuotaObservations:async o=>observations.push(...o)};
  const res=await run({pathname:'/api/google/upload/native-session'},{method:'POST',json:async()=>({name:'x.jpg',size,type:'image/jpeg',folderKey:'f'})},{},(body,opts={})=>({body,status:opts.status??200}),()=>store,normalizeDriveUploadName,normalizeDriveUploadSize,normalizeDriveUploadMimeType,isValidDriveUploadInput,normalizeDriveUploadFolderKey,eligibleDriveUploadAccounts,needsNativeGoogleQuotaPreflight,parseNativeGoogleQuotaObservation,async t=>t,async t=>{checks.push(t);return {storageQuota:quotas[t]};},(prev,next)=>prev.quotaLimit!==next.quotaLimit||prev.quotaUsage!==next.quotaUsage,async t=>{sessions.push(t);return 'fake-session';},projectDriveUploadAccountSummary,{error(){}});
  return {res,checks,sessions,observations};
 }
 const ample=await simulate([account('a',512*1024*1024)],{});
 assert.equal(ample.res.status,200);assert.deepEqual(ample.checks,[]);assert.deepEqual(ample.sessions,['a']);
 const moved=await simulate([account('a',10000),account('b',9000)],{a:{limit:'10000',usage:'9900'},b:{limit:'10000',usage:'5000'}});
 assert.deepEqual(moved.checks,['a','b']);assert.deepEqual(moved.sessions,['b']);assert.equal(moved.res.body.account.id,'b');assert.equal(moved.res.body.account.freeBytes,5000);assert.equal(moved.observations.length,2);
 const full=await simulate([account('a',10000)],{a:{limit:'10000',usage:'9999'}});
 assert.equal(full.res.status,413);assert.deepEqual(full.sessions,[]);assert.equal(full.observations.length,1);
 const unknown=await simulate([account('a',10000)],{a:{limit:'10000'}});
 assert.equal(unknown.res.status,503);assert.deepEqual(unknown.sessions,[]);
});


test('CAT02C2B native registration with history gate retains bounded work and canonical identity',async()=>{
 const {store,data,cost}=fixture(12000);store.env={CATALOG_DURABLE_HISTORY_WRITE_ENABLED:'1'};data.set('meta:catalog-revision','r0');data.set(CATALOG_HISTORY_KEY,emptyHistory('r0'));
 for(let i=0;i<6;i++){
  assert.equal(await store.reserveFreshNativeGoogleIdentity('acct','fresh-'+i,20),true);
  assert.equal((await store.registerFreshNativeGoogleMedia(media(i),verified(i))).kind,'registered');
 }
 assert.deepEqual(cost,{get:42,put:30,del:6,list:0,notify:6});
 assert.deepEqual(collectHistory(data.get(CATALOG_HISTORY_KEY),'r0',data.get('meta:catalog-revision')),{media:Array.from({length:6},(_,i)=>'new-'+i),accounts:[]});
 const before=data.get(CATALOG_HISTORY_KEY);assert.equal((await store.registerFreshNativeGoogleMedia(media(0),verified(0))).kind,'legacy');assert.equal(data.get(CATALOG_HISTORY_KEY),before);
});
