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
    item('sha-only', { sha256Checksum: 'ABCDEF', uploadedAt: '2026-11-08T00:00:00Z' }),
    item('sha-and-md5', { sha256Checksum: 'abcdef', md5Checksum: 'FEED', uploadedAt: '2026-11-08T00:00:01Z' }),
    item('md5-only', { md5Checksum: 'feed', uploadedAt: '2026-11-08T00:00:02Z' }),
    item('same-hash-different-size', { sha256Checksum: 'abcdef', size: 3000 }),
    item('same-name-no-hash'),
  ];
  const before = JSON.stringify(data);
  const r = buildExactDuplicateCatalogProjection(data, 2);
  assert.equal(r.groups.length, 1);
  assert.equal(r.groups[0].kind, 'exact');
  assert.equal(r.groups[0].id, 'sha256:abcdef');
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
    item('one'), item('two'), item('sha1', { sha256Checksum: 'aa' }),
    item('sha2', { sha256Checksum: 'bb' }),
    item('md5', { md5Checksum: 'cc' }), item('other-size', { md5Checksum: 'cc', size: 4000 }),
    item('nonpositive', { md5Checksum: 'cc', size: 0 }),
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
    item('later', { name:'a', size:2000, md5Checksum:'ONE', uploadedAt:'2026-11-08T10:00:00Z' }),
    item('earlier', { name:'b', size:2000, md5Checksum:'one', uploadedAt:'2026-11-07T10:00:00Z' }),
    item('tiny-a', { name:'c', size:500, sha256Checksum:'TWO' }),
    item('tiny-b', { name:'d', size:500, sha256Checksum:'two' }),
  ];
  const r = buildExactDuplicateCatalogProjection(input, 0);
  assert.deepEqual(r.groups.map(x=>x.id),['md5:one','sha256:two']);
  assert.deepEqual(r.groups[0].items.map(x=>x.key),['earlier','later']);
  assert.deepEqual(r.groups.map(x=>x.reclaimableBytes),[2000,500]);
});

test('retains the unchanged production JSON response contract without new storage or network owners', () => {
  const worker = read('worker/index.ts');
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
 const worker=read('worker/index.ts');
 const start=worker.indexOf('  async trashExactDuplicateCopies('),end=worker.indexOf('  async moveMedia(',start);
 assert.ok(start>0&&end>start);
 const {sameExactDuplicate,duplicateProvider}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(pureSource,{mode:'strip'})).toString('base64'));
 const source=stripTypeScriptTypes('class Store {\n'+worker.slice(start,end)+'\n}',{mode:'strip'});
 const Store=new Function('MEDIA_PREFIX','DRIME_DELETE_PREFIX','duplicateProvider','catalogDrimeIdentity','sameExactDuplicate','projectMediaMutationKeys','projectTrashedMediaRecord','CATALOG_REVISION_KEY',source+'\nreturn Store;')('media:','delete:',duplicateProvider,()=>true,sameExactDuplicate,x=>x,(r,t)=>({...r,trashedAt:t}),'revision');
 const store=new Store(),hash='a'.repeat(64),rows=new Map([['media:a',item('a',{sha256Checksum:hash})],['media:b',item('b',{accountId:'drime:primary',storageProvider:'drime',sha256Checksum:hash})]]);
 let tail=Promise.resolve();
 store.ctx={storage:{transaction:fn=>{const task=tail.then(()=>fn({get:async k=>rows.get(k),put:async(k,v)=>rows.set(k,v)}));tail=task.catch(()=>{});return task;}}};
 store.catalogRevisionJournal={beginUntrackedMutation:()=>()=>{}};
 store.withLegacyMediaMutation=fn=>fn();store.driveRunCache={clear(){}};store.notifyCatalogChanged=()=>{};
 const [one,two]=await Promise.all([store.trashExactDuplicateCopies(['b'],'a','now'),store.trashExactDuplicateCopies(['a'],'b','now')]);
 assert.equal(one.length+two.length,1);
 assert.equal([rows.get('media:a'),rows.get('media:b')].filter(x=>!x.trashedAt).length,1);
 assert.equal(await store.trashExactDuplicateCopies(['a'],'b','later').then(x=>x.length),0);
});
