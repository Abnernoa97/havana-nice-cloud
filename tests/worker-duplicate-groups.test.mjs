import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const pureSource = read('worker/duplicate-groups.ts');
const { buildExactDuplicateCatalogProjection } = await import(
  'data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(pureSource, { mode: 'strip' })).toString('base64')
);

const item = (key, extra = {}) => ({
  key, remoteId: 'remote-' + key, accountId: 'primary',
  accountEmail: 'hidden@example.invalid', name: 'same-name.jpg', size: 1000,
  mimeType: 'image/jpeg', folderKey: null,
  uploadedAt: '2026-11-08T00:00:00Z', ...extra,
});

test('exact duplicate grouping only accepts matching verified digests and identical byte sizes', () => {
  const data = [
    item('sha-only', { sha256Checksum: 'A'.repeat(64), uploadedAt: '2026-11-08T00:00:00Z' }),
    item('sha-and-md5', { sha256Checksum: 'a'.repeat(64), md5Checksum: 'B'.repeat(32), uploadedAt: '2026-11-08T00:00:01Z' }),
    item('md5-only', { md5Checksum: 'b'.repeat(32), uploadedAt: '2026-11-08T00:00:02Z' }),
    item('same-hash-different-size', { sha256Checksum: 'a'.repeat(64), size: 3000 }),
    item('same-name-no-hash'),
  ];
  const before = JSON.stringify(data);
  const r = buildExactDuplicateCatalogProjection(data, 2);
  assert.equal(r.groups.length, 1);
  assert.equal(r.groups[0].kind, 'exact');
  assert.equal(r.groups[0].id, 'sha256:'+'a'.repeat(64));
  assert.deepEqual(r.groups[0].items.map(x => x.key), ['sha-only','sha-and-md5','md5-only']);
  assert.equal(r.groups[0].count, 3);
  assert.equal(r.groups[0].reclaimableBytes, 2000);
  assert.equal(r.remaining, 1);
  assert.equal(r.checked, 4);
  assert.equal(r.total, 5);
  assert.equal(r.enriched, 2);
  assert.equal(r.duplicateFiles, 3);
  assert.equal(r.reclaimableBytes, 2000);
  assert.equal(JSON.stringify(data), before, 'projection never mutates source records');
});

test('same name and size without matching hashes never authorize exact-duplicate operations', () => {
  const input = [
    item('one'), item('two'), item('sha1', { sha256Checksum: 'a'.repeat(64) }),
    item('sha2', { sha256Checksum: 'b'.repeat(64) }),
    item('md5', { md5Checksum: 'c'.repeat(32) }), item('other-size', { md5Checksum: 'c'.repeat(32), size: 4000 }),
    item('nonpositive', { md5Checksum: 'c'.repeat(32), size: 0 }),
  ];
  const r = buildExactDuplicateCatalogProjection(input, 0);
  assert.deepEqual(r.groups, []);
  assert.equal(r.duplicateFiles, 0);
  assert.equal(r.reclaimableBytes, 0);
  assert.equal(r.remaining, 2);
  assert.equal(r.checked, 5);
});

test('two groups preserve stable IDs, earliest-first sort, and largest-group savings order', () => {
  const input = [
    item('later', { name:'a', size:2000, md5Checksum:'d'.repeat(32).toUpperCase(), uploadedAt:'2026-11-08T10:00:00Z' }),
    item('earlier', { name:'b', size:2000, md5Checksum:'d'.repeat(32), uploadedAt:'2026-11-07T10:00:00Z' }),
    item('tiny-a', { name:'c', size:500, sha256Checksum:'e'.repeat(64).toUpperCase() }),
    item('tiny-b', { name:'d', size:500, sha256Checksum:'e'.repeat(64) }),
  ];
  const r = buildExactDuplicateCatalogProjection(input, 0);
  assert.deepEqual(r.groups.map(x=>x.id),['md5:'+'d'.repeat(32),'sha256:'+'e'.repeat(64)]);
  assert.deepEqual(r.groups[0].items.map(x=>x.key),['earlier','later']);
  assert.deepEqual(r.groups.map(x=>x.reclaimableBytes),[2000,500]);
});

test('retains the unchanged production JSON response contract without new storage or network owners', () => {
  const worker = readWorkerImplementation();
  assert.match(worker, /engine: 'multi-provider-checksum',\s*\.\.\.buildExactDuplicateCatalogProjection\(items, enriched\)/);
  assert.match(worker, /const accessToken = await refreshGoogleAccessToken\(account\.refreshToken, env\)/);
  assert.match(worker, /const metadata = await getDriveFileMetadata\(accessToken, item\.remoteId\)/);
  assert.match(worker, /await store\.updateMedia\(updated\)/);
  assert.match(worker, /if \(!authenticated\) \{/);
  assert.doesNotMatch(pureSource, /\bfetch\(|\bindexedDB\b|\bcaches\.|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
});

test('cross-provider exact matches require current digest and independent remote identities',async()=>{
 const {sameExactDuplicate}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(pureSource,{mode:'strip'})).toString('base64'));
 const sha='a'.repeat(64),md5='b'.repeat(32);
 const drime=item('drime:a',{accountId:'drime:primary',remoteId:'17',sha256Checksum:sha,storageProvider:'drime'});
 const google=item('g',{sha256Checksum:sha,md5Checksum:md5});
 const other=item('drime:b',{accountId:'drime:primary',remoteId:'18',sha256Checksum:sha});
 assert.equal(sameExactDuplicate(drime,google),true);
 assert.equal(sameExactDuplicate(drime,other),true);
 assert.equal(sameExactDuplicate(google,item('g2',{sha256Checksum:'c'.repeat(64),md5Checksum:md5})),false);
 assert.equal(sameExactDuplicate(google,item('g3',{sha256Checksum:'bad'})),false);
 assert.equal(sameExactDuplicate(drime,{...other,remoteId:drime.remoteId}),false);
 assert.equal(sameExactDuplicate(drime,{...other,size:1001}),false);
 const result=buildExactDuplicateCatalogProjection([drime,google,other],0);
 assert.equal(result.groups.length,1);
 assert.deepEqual(result.groups[0].items.map(x=>x.storageProvider),['drime','google','drime']);
 assert.equal(buildExactDuplicateCatalogProjection([google,item('conflict',{md5Checksum:md5,sha256Checksum:'c'.repeat(64)})],0).groups.length,0);
});
test('two phones cannot trash each other’s selected survivor in an exact duplicate review',async()=>{
 const worker=readWorkerImplementation();
 const start=worker.indexOf('  async trashExactDuplicateCopies('),end=worker.indexOf('  async moveMedia(',start);
 assert.ok(start>0&&end>start);
 const {sameExactDuplicate,duplicateProvider}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(pureSource,{mode:'strip'})).toString('base64'));
 const helper=worker.split('\n').find(line=>line.includes('protected atomicMediaRevision('));
 assert.ok(helper);
 const {writeAtomicMediaRevision,CATALOG_HISTORY_KEY,emptyHistory,collectHistory}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('worker/catalog-durable-history.ts'),{mode:'strip'})).toString('base64'));
 const source=stripTypeScriptTypes('class Store {\n'+helper+'\n'+worker.slice(start,end)+'\n}',{mode:'strip'});
 const Store=new Function('writeAtomicMediaRevision','MEDIA_PREFIX','DRIME_DELETE_PREFIX','duplicateProvider','catalogDrimeIdentity','sameExactDuplicate','projectMediaMutationKeys','projectTrashedMediaRecord','CATALOG_REVISION_KEY',source+'\nreturn Store;')(writeAtomicMediaRevision,'media:','delete:',duplicateProvider,()=>true,sameExactDuplicate,x=>x,(r,t)=>({...r,trashedAt:t}),'revision');
 for(const enabled of [false,true]){
 const store=new Store(),hash='a'.repeat(64),rows=new Map([['media:a',item('a',{sha256Checksum:hash})],['media:b',item('b',{accountId:'drime:primary',storageProvider:'drime',sha256Checksum:hash})]]);
 rows.set('revision','r0');
 if(enabled){store.env={CATALOG_DURABLE_HISTORY_WRITE_ENABLED:'1'};rows.set(CATALOG_HISTORY_KEY,emptyHistory('r0'));}
 let tail=Promise.resolve(),historyReads=0;
 store.ctx={storage:{transaction:fn=>{const task=tail.then(async()=>{const copy=new Map(rows);const result=await fn({get:async k=>{if(k===CATALOG_HISTORY_KEY)historyReads++;return copy.get(k);},put:async(k,v)=>{if(typeof k==='string')copy.set(k,v);else for(const [key,value] of Object.entries(k))copy.set(key,value);}});rows.clear();for(const [key,value] of copy)rows.set(key,value);return result;});tail=task.catch(()=>{});return task;}}};
 store.catalogRevisionJournal={beginUntrackedMutation:()=>()=>{}};
 store.withLegacyMediaMutation=fn=>fn();store.driveRunCache={clear(){}};store.notifyCatalogChanged=()=>{};
 const [one,two]=await Promise.all([store.trashExactDuplicateCopies(['b'],'a','now'),store.trashExactDuplicateCopies(['a'],'b','now')]);
 assert.equal(one.length+two.length,1);
 assert.equal([rows.get('media:a'),rows.get('media:b')].filter(x=>!x.trashedAt).length,1);
 const revision=rows.get('revision');
 assert.notEqual(revision,'r0');
 const trashed=[rows.get('media:a'),rows.get('media:b')].find(x=>x.trashedAt);
 if(enabled){assert.deepEqual(collectHistory(rows.get(CATALOG_HISTORY_KEY),'r0',revision),{media:[trashed.key],accounts:[]});assert.equal(historyReads,1);}
 else{assert.equal(rows.has(CATALOG_HISTORY_KEY),false);assert.equal(historyReads,0);}
 assert.equal(await store.trashExactDuplicateCopies(['a'],'b','later').then(x=>x.length),0);
 assert.equal(rows.get('revision'),revision);
 }

});

test('F1 malformed hashes, aliases and noninteger sizes cannot inflate exact duplicate groups',()=>{
 const sha='a'.repeat(64);
 const malformed=[item('a',{sha256Checksum:'bad'}),item('b',{sha256Checksum:'BAD'}),item('c',{md5Checksum:'z'.repeat(32)}),item('d',{md5Checksum:'z'.repeat(32)})];
 const r=buildExactDuplicateCatalogProjection(malformed,0);
 assert.deepEqual(r.groups,[]);assert.equal(r.remaining,4);assert.equal(r.checked,0);
 const original=item('original',{sha256Checksum:sha,remoteId:'same'});
 const alias=item('alias',{sha256Checksum:sha,remoteId:'same'});
 assert.deepEqual(buildExactDuplicateCatalogProjection([original,alias],0).groups,[]);
 assert.deepEqual(buildExactDuplicateCatalogProjection([original,{...original,remoteId:'other'}],0).groups,[]);
 assert.deepEqual(buildExactDuplicateCatalogProjection([{...original,size:1.5},{...alias,size:1.5}],0).groups,[]);
 assert.deepEqual(buildExactDuplicateCatalogProjection([original,{...alias,accountId:'drime:primary',storageProvider:'drime'}],0).groups[0].items.map(x=>x.storageProvider),['google','drime']);
 assert.equal(buildExactDuplicateCatalogProjection([original,item('valid',{sha256Checksum:sha,md5Checksum:'bad'})],0).groups.length,1);
});

test('F2 size collisions never share review IDs or survivor selections',async()=>{
 const sha='a'.repeat(64);
 const data=[item('a',{sha256Checksum:sha,size:100}),item('b',{sha256Checksum:sha,size:100}),item('c',{sha256Checksum:sha,size:200}),item('d',{sha256Checksum:sha,size:200})];
 const result=buildExactDuplicateCatalogProjection(data,0);
 assert.deepEqual(result.groups.map(g=>g.id),['sha256:'+sha+':size:200','sha256:'+sha+':size:100']);
 assert.deepEqual(buildExactDuplicateCatalogProjection([...data].reverse(),0).groups.map(g=>g.id),result.groups.map(g=>g.id));
 assert.equal(buildExactDuplicateCatalogProjection(data.slice(0,2),0).groups[0].id,'sha256:'+sha);
 const {sameExactDuplicate}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(pureSource,{mode:'strip'})).toString('base64'));
 assert.equal(sameExactDuplicate(data[0],data[1]),true);
 assert.equal(sameExactDuplicate(data[0],data[2]),false);
 for(const field of ['key','accountId','remoteId'])assert.equal(sameExactDuplicate(data[0],{...data[1],[field]:''}),false);
});
