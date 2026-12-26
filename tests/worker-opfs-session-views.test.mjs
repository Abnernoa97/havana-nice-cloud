import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source=read('worker/opfs-session-views.ts');
const {
  uploadSessionStorageKey, opfsActiveUploadPointerKey, projectSecondaryUploadWrites,
  matchesOpfsIndexedSession, projectLatestLegacyOpfsSession, shouldDeleteOpfsActivePointer,
  opfsVideoStorageKey, projectSortedOpfsVideoRecords,
  opfsUploadInitializationLeaseKey, isActiveOpfsUploadLease,
  projectOpfsUploadLease, isOwnedOpfsUploadLease,
}=await import('data:text/javascript;base64,'+
  Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64')
);

test('cleanup 01: upload record storage key preserves original bytes',()=>{
  assert.equal(uploadSessionStorageKey('abc','upload:'),'upload:abc');
  assert.equal(uploadSessionStorageKey('','upload:'),'upload:');
  assert.equal(uploadSessionStorageKey('a:b','upload:'),'upload:a:b');
});

test('cleanup 02: active OPFS pointer key matches the historical namespace',()=>{
  assert.equal(opfsActiveUploadPointerKey('video:1'),'opfs-upload-active:video:1');
  assert.equal(opfsActiveUploadPointerKey(''),'opfs-upload-active:');
});

test('cleanup 03: secondary record registration retains both keys and no mutation',()=>{
  const upload={key:'u1',createdAt:'2026-11-09',opfsSourceKey:'src1',secret:'private'};
  const prior=JSON.stringify(upload);
  const writes=projectSecondaryUploadWrites(upload,'upload:','src1');
  assert.deepEqual(Object.keys(writes),['upload:u1','opfs-upload-active:src1']);
  assert.strictEqual(writes['upload:u1'],upload);
  assert.equal(writes['opfs-upload-active:src1'],'u1');
  assert.equal(JSON.stringify(upload),prior);
  assert.deepEqual(projectSecondaryUploadWrites({key:'same'},'prefix:','same'),{
    'prefix:same':{key:'same'},'opfs-upload-active:same':'same',
  });
});

test('cleanup 04: indexed active upload must match exact OPFS source',()=>{
  const upload={key:'u',opfsSourceKey:'src',createdAt:'a'};
  assert.equal(matchesOpfsIndexedSession(upload,'src'),true);
  assert.equal(matchesOpfsIndexedSession(upload,'different'),false);
  assert.equal(matchesOpfsIndexedSession(null,'src'),false);
  assert.equal(matchesOpfsIndexedSession(undefined,'src'),false);
  assert.equal(matchesOpfsIndexedSession({key:'u'},'src'),false);
});

test('cleanup 05: legacy session recovery chooses latest matching record stably',()=>{
  const first={key:'a',opfsSourceKey:'src',createdAt:'2026-11-01'};
  const second={key:'b',opfsSourceKey:'src',createdAt:'2026-11-03'};
  const equal={key:'c',opfsSourceKey:'src',createdAt:'2026-11-03'};
  const other={key:'d',opfsSourceKey:'other',createdAt:'2026-11-04'};
  const records=[first,other,second,equal];
  const original=JSON.stringify(records);
  assert.strictEqual(projectLatestLegacyOpfsSession(records,'src'),second);
  assert.strictEqual(projectLatestLegacyOpfsSession(records,'other'),other);
  assert.equal(projectLatestLegacyOpfsSession(records,'missing'),undefined);
  assert.equal(JSON.stringify(records),original);
  function* oneShot(){yield first;yield other;yield second;}
  assert.strictEqual(projectLatestLegacyOpfsSession(oneShot(),'src'),second);
});

test('cleanup 06: deleting a session only drops its own active pointer',()=>{
  assert.equal(shouldDeleteOpfsActivePointer('u1','u1'),true);
  assert.equal(shouldDeleteOpfsActivePointer('u2','u1'),false);
  assert.equal(shouldDeleteOpfsActivePointer(undefined,'u1'),false);
  assert.equal(shouldDeleteOpfsActivePointer('',''),true);
});

test('cleanup 07: video persistence key keeps the separate OPFS namespace',()=>{
  assert.equal(opfsVideoStorageKey('src'),'opfs-video:src');
  assert.equal(opfsVideoStorageKey('a:b'),'opfs-video:a:b');
  assert.equal(opfsVideoStorageKey(''),'opfs-video:');
});

test('cleanup 08: OPFS video listing sorts newest first without changing input',()=>{
  const videos=[
    {sourceKey:'old',storedAt:'2026-11-01'},
    {sourceKey:'new',storedAt:'2026-11-03'},
    {sourceKey:'same',storedAt:'2026-11-03'},
  ];
  const before=JSON.stringify(videos);
  const sorted=projectSortedOpfsVideoRecords(videos);
  assert.deepEqual(sorted.map(x=>x.sourceKey),['new','same','old']);
  assert.strictEqual(sorted[0],videos[1]);
  assert.notStrictEqual(sorted,videos);
  assert.equal(JSON.stringify(videos),before);
  assert.deepEqual(projectSortedOpfsVideoRecords([]),[]);
});

test('cleanup 09: per-source upload initialization lease retains original 180-second expiry',()=>{
  assert.equal(opfsUploadInitializationLeaseKey('src'),'opfs-upload-init:src');
  const lease=projectOpfsUploadLease('token',1000);
  assert.deepEqual(lease,{token:'token',expiresAt:181000});
  assert.equal(isActiveOpfsUploadLease(lease,180999),true);
  assert.equal(isActiveOpfsUploadLease(lease,181000),false);
  assert.equal(isActiveOpfsUploadLease(lease,181001),false);
});

test('cleanup 10: initialization lease may only be released by its owner',()=>{
  assert.equal(isOwnedOpfsUploadLease({token:'t'},'t'),true);
  assert.equal(isOwnedOpfsUploadLease({token:'t'},'other'),false);
  assert.equal(isOwnedOpfsUploadLease(undefined,'t'),false);
});

test('OPFS storage, secondary transaction and primary catalog boundaries remain unchanged',()=>{
  const worker=readWorkerImplementation();
  const start=worker.indexOf('  async registerUploadSession(');
  const end=worker.indexOf('  async canAttemptLogin(',start);
  const route=worker.slice(start,end);
  assert.ok(start>0&&end>start);
  for(const snippet of [
    'projectSecondaryUploadWrites(record, UPLOAD_PREFIX, record.opfsSourceKey)',
    'uploadSessionStorageKey(record.key, UPLOAD_PREFIX)',
    'opfsActiveUploadPointerKey(sourceKey)',
    'matchesOpfsIndexedSession(upload, sourceKey)',
    'projectLatestLegacyOpfsSession(sessions.values(), sourceKey)',
    'shouldDeleteOpfsActivePointer(current, key)',
    'opfsVideoStorageKey(sourceKey)',
    'projectSortedOpfsVideoRecords(records.values())',
    'opfsUploadInitializationLeaseKey(sourceKey)',
    'isActiveOpfsUploadLease(existing, Date.now())',
    'projectOpfsUploadLease(token, Date.now())',
    'isOwnedOpfsUploadLease(existing, token)',
    'this.ctx.storage.transaction(async tx =>',
    'this.ctx.storage.list<UploadSessionRecord>({ prefix: UPLOAD_PREFIX })',
    'await this.ctx.storage.delete(uploadSessionStorageKey(key, UPLOAD_PREFIX))',
  ]) assert.ok(route.includes(snippet),'Durable Object ownership lost: '+snippet);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
});

test('OPFS recovery skips repeated absent sources, but a registered session invalidates absence',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const worker=readWorkerImplementation();
 const code=worker.slice(worker.indexOf('  async registerUploadSession('),worker.indexOf('  /**\n   * AUDIO-only maintenance'))+'\n'+worker.slice(worker.indexOf('  async getUploadSession('),worker.indexOf('  /**\n   * Durable, per-source initialization lease.'));
 const Store=new Function('UPLOAD_PREFIX','projectSecondaryUploadWrites','uploadSessionStorageKey','opfsActiveUploadPointerKey','matchesOpfsIndexedSession','projectLatestLegacyOpfsSession',stripTypeScriptTypes('class Store {\n'+code+'\n}',{mode:'strip'})+';return Store;')('upload:',projectSecondaryUploadWrites,uploadSessionStorageKey,opfsActiveUploadPointerKey,matchesOpfsIndexedSession,projectLatestLegacyOpfsSession);
 const {LegacyMediaAbsenceCache}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('worker/legacy-media-lookup.ts'),{mode:'strip'})).toString('base64'));
 const store=new Store(),rows=new Map();let scans=0;
 store.opfsSessionAbsence=new LegacyMediaAbsenceCache();
 store.auditPoint=()=>{};store.auditScan=()=>{};
 store.ctx={storage:{get:async key=>rows.get(key),list:async({prefix})=>{scans++;return new Map([...rows].filter(([k])=>k.startsWith(prefix)));},put:async(key,value)=>{if(typeof key==='string')rows.set(key,value);else for(const [k,v] of Object.entries(key))rows.set(k,v);}}};
 const legacy={key:'legacy',opfsSourceKey:'older',createdAt:'2026-01-01'};
 rows.set('upload:legacy',legacy);
 assert.equal(await store.getOpfsActiveUpload('new'),null);
 assert.equal(await store.getOpfsActiveUpload('another'),null);
 assert.equal(scans,1);
 assert.deepEqual(await store.getOpfsActiveUpload('older'),legacy);
 assert.equal(scans,2,'existing legacy source still recovers');
 const fresh={key:'fresh',opfsSourceKey:'new',createdAt:'2026-12-09'};
 await store.registerUploadSession(fresh);
 assert.deepEqual(await store.getOpfsActiveUpload('new'),fresh);
 assert.equal(scans,2,'known session uses exact pointer');
 rows.delete('opfs-upload-active:new');
 assert.deepEqual(await store.getOpfsActiveUpload('new'),fresh);
 assert.equal(scans,3,'lost pointer retains recovery');
});
