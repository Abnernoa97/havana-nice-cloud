import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('worker/catalog-views.ts');
const { projectVisibleCatalogMedia, projectTrashedCatalogMedia, projectCatalogRepairEntries, mergeIdempotentMediaRecord, findLegacyMediaByRemoteId, projectMediaMutationKeys, projectTrashedMediaRecord, projectMovedMediaRecord, projectMediaRegistrationWrites, projectMediaIndexedDeleteKeys, projectProviderRemoteIndexKey, isDrimeCatalogAccount, validMediaProviderIdentity } = await import(
  'data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(source, { mode: 'strip' })).toString('base64')
);
const media = (key, folderKey, uploadedAt, trashedAt = null) => ({
  key, remoteId: 'remote-' + key, name: key + '.jpg',
  accountId: 'main', accountEmail: 'test@example.invalid', mimeType:'image/jpeg',
  size: 1024, folderKey, uploadedAt, trashedAt, source:'app',
});

test('visible catalog retains live files and repairs only missing local folders', () => {
  const items = [
    media('newer','existing','2026-11-08T11:00:00Z'),
    media('orphan','deleted-local','2026-11-08T10:00:00Z'),
    media('drive-pending','gdrive-folder:account:123','2026-11-08T09:00:00Z'),
    media('root',null,'2026-11-08T08:00:00Z'),
    media('trashed','deleted-local','2026-11-08T12:00:00Z','2026-11-09'),
  ];
  const old = JSON.stringify(items);
  const out = projectVisibleCatalogMedia(items,new Set(['existing']));
  assert.deepEqual(out.visible.map(x=>x.key),['newer','orphan','drive-pending','root']);
  assert.equal(out.visible[1].folderKey,null);
  assert.equal(out.visible[2].folderKey,'gdrive-folder:account:123');
  assert.deepEqual(out.repairRecords.map(x=>x.key),['orphan']);
  assert.notStrictEqual(out.visible[1],items[1],'repair must be copied, not mutated');
  assert.strictEqual(out.visible[0],items[0],'valid record must keep reference');
  assert.equal(JSON.stringify(items),old);
});

test('repair proposal retains insertion-order and last-wins behavior of duplicate catalog keys', () => {
  const items = [
    media('same','old-local','2026-11-08T08:00:00Z'),
    media('same','another-old-local','2026-11-08T09:00:00Z'),
  ];
  const result=projectVisibleCatalogMedia(items,new Set());
  const repairEntries=projectCatalogRepairEntries(result.repairRecords,'media:');
  assert.deepEqual(repairEntries.map(([key])=>key),['media:same']);
  assert.equal(repairEntries[0][1].uploadedAt,'2026-11-08T09:00:00Z');
  assert.deepEqual(result.visible.map(x=>x.uploadedAt),[
    '2026-11-08T09:00:00Z','2026-11-08T08:00:00Z',
  ]);
  assert.equal(items.every(x=>x.folderKey!==null),true);
});

test('empty and repaired catalog preserves exact ordering including tied dates', () => {
  assert.deepEqual(projectVisibleCatalogMedia([],new Set()),{visible:[],repairRecords:[]});
  const items=[
    media('a','removed','2026-11-09T00:00:00Z'),
    media('b','removed','2026-11-09T00:00:00Z'),
  ];
  const out=projectVisibleCatalogMedia(items,new Set());
  assert.deepEqual(out.visible.map(x=>x.key),['a','b']);
  assert.deepEqual(out.repairRecords.map(x=>x.key),['a','b']);
});

test('trash view keeps the original descending trashedAt order without repairing folders', () => {
  const records=[
    media('old','missing','2026-11-08T00:00:00Z','2026-11-01'),
    media('live','missing','2026-11-08T00:00:00Z'),
    media('recent','missing','2026-11-05T00:00:00Z','2026-11-09'),
    media('middle',null,'2026-11-02T00:00:00Z','2026-11-05'),
  ];
  const old=JSON.stringify(records);
  const out=projectTrashedCatalogMedia(records);
  assert.deepEqual(out.map(x=>x.key),['recent','middle','old']);
  assert.equal(out[0].folderKey,'missing','trash never repairs location');
  assert.equal(JSON.stringify(records),old);
  assert.deepEqual(projectTrashedCatalogMedia([]),[]);
});

test('Durable Object still owns all reads, batches, catalog revision and persistence', () => {
  const worker=readWorkerImplementation();
  const mediaStart=worker.indexOf('  async listMedia(');
  const mediaEnd=worker.indexOf('  async getMedia(',mediaStart);
  const section=worker.slice(mediaStart,mediaEnd);
  assert.ok(mediaStart>0&&mediaEnd>mediaStart);
  assert.match(section,/this\.ctx\.storage\.list\(\{ prefix: MEDIA_PREFIX \}\)/);
  assert.match(section,/this\.ctx\.storage\.list\(\{ prefix: FOLDER_PREFIX \}\)/);
  assert.match(section,/projectVisibleCatalogMedia\(records, validFolderKeys\)/);
  assert.match(section,/projectCatalogRepairEntries\(repairRecords, MEDIA_PREFIX\)/);
  assert.match(section,/repairEntries\.slice\(index, index \+ 100\)/);
  assert.match(section,/if\(this.historyEnabled\(\)\)\{this.driveRunCache.clear\(\);await this.writeFolderCatalog\(writes\);\}\s+else await this.ctx.storage.put\(writes\)/);
  assert.match(section,/if\(!this.historyEnabled\(\)\)await this.catalogChanged\(\)/);
  assert.match(section,/await this\.catalogChanged\(\)/);
  assert.match(section,/projectTrashedCatalogMedia\(records\)/);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
  assert.match(worker,/if \(!authenticated\) \{/);
});


test('repair write projection preserves duplicate keys and legacy insertion order', () => {
  const records=[
    {key:'first',folderKey:null,uploadedAt:'2026-11-01'},
    {key:'second',folderKey:null,uploadedAt:'2026-11-02'},
    {key:'first',folderKey:null,uploadedAt:'2026-11-03'},
  ];
  const before=JSON.stringify(records);
  const entries=projectCatalogRepairEntries(records,'media:');
  assert.deepEqual(entries.map(([key])=>key),['media:first','media:second']);
  assert.strictEqual(entries[0][1],records[2],'latest duplicate wins');
  assert.strictEqual(entries[1][1],records[1],'untouched object identity');
  assert.equal(JSON.stringify(records),before);
  assert.deepEqual(projectCatalogRepairEntries([],'media:'),[]);
});

test('over 200 orphan repairs preserve exact 100-entry batching without lost records', () => {
  const records=Array.from({length:205},(_,i)=>({key:'id-'+i,folderKey:null}));
  const entries=projectCatalogRepairEntries(records,'media:');
  const batches=[];
  for(let index=0;index<entries.length;index+=100) {
    batches.push(Object.fromEntries(entries.slice(index,index+100)));
  }
  assert.deepEqual(batches.map(b=>Object.keys(b).length),[100,100,5]);
  assert.equal(Object.keys(Object.assign({},...batches)).length,205);
  assert.strictEqual(batches[2]['media:id-204'],records[204]);
});

test('idempotent media registration retains existing identity and unknown metadata', () => {
  const existing = {
    ...media('old','existing','2026-11-01T00:00:00Z'),
    name: 'original.jpg', eventName: 'Prior event',
    size: 4096, md5Checksum: 'old-md5', sha256Checksum: 'old-sha',
    source: 'google-drive', driveSyncRunId: 'run-7', manualExtra: { keep: true },
  };
  const incoming = {
    ...media('new',null,'2026-11-09T00:00:00Z'),
    name: '', size: 0, mimeType: '', eventName: '',
    source: 'app', md5Checksum: null, sha256Checksum: 'new-sha',
  };
  const beforeExisting=JSON.stringify(existing);
  const beforeIncoming=JSON.stringify(incoming);
  const merged=mergeIdempotentMediaRecord(existing,incoming);
  assert.deepEqual(merged,{
    ...existing, name:'original.jpg',size:4096,mimeType:'image/jpeg',
    eventName:'Prior event',folderKey:'existing',source:'google-drive',
    md5Checksum:'old-md5',sha256Checksum:'new-sha',
  });
  assert.notStrictEqual(merged,existing,'merged registration never mutates the stored record');
  assert.strictEqual(merged.manualExtra,existing.manualExtra,'unknown metadata is preserved');
  assert.equal(JSON.stringify(existing),beforeExisting);
  assert.equal(JSON.stringify(incoming),beforeIncoming);
});

test('idempotent media registration accepts nonblank metadata and explicit folder', () => {
  const existing={
    ...media('same',null,'2026-11-01T00:00:00Z'),
    source:undefined,md5Checksum:undefined,sha256Checksum:undefined,
    name:'old.jpg',size:12,mimeType:'image/jpeg',eventName:'old',
  };
  const incoming={
    ...existing,name:'new.mp4',size:512,mimeType:'video/mp4',
    eventName:'new event',folderKey:'album-2',source:undefined,
    md5Checksum:'new-md5',sha256Checksum:undefined,
  };
  const merged=mergeIdempotentMediaRecord(existing,incoming);
  assert.equal(merged.key,existing.key);
  assert.equal(merged.remoteId,existing.remoteId);
  assert.equal(merged.accountId,existing.accountId);
  assert.equal(merged.name,'new.mp4');
  assert.equal(merged.size,512);
  assert.equal(merged.mimeType,'video/mp4');
  assert.equal(merged.eventName,'new event');
  assert.equal(merged.folderKey,'album-2');
  assert.equal(merged.source,'app');
  assert.equal(merged.md5Checksum,'new-md5');
  assert.equal(merged.sha256Checksum,null);
});

test('Durable Object still owns idempotent remote lookup, write and revision', () => {
  const worker=readWorkerImplementation();
  const start=worker.indexOf('  async registerMediaIdempotent(');
  const end=worker.indexOf('  async listMedia(',start);
  assert.ok(start>0&&end>start);
  const route=worker.slice(start,end);
  assert.match(route,/await this\.getMediaByRemoteId\(record\.accountId, record\.remoteId\)/);
  assert.match(route,/if \(!existing\) \{\s*await this\.registerMedia\(record\);\s*return record;/);
  assert.match(route,/const merged = mergeIdempotentMediaRecord\(existing, record\)/);
  assert.match(route,/await this\.registerMedia\(merged\)/);
  assert.match(route,/return merged;/);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
});

test('legacy remote-id lookup is first-match, exact and account scoped', () => {
  const first = {...media('same','album','2026-11-01'),accountId:'A',remoteId:'id:123'};
  const other = {...media('other','album','2026-11-02'),accountId:'B',remoteId:'id:123'};
  const later = {...media('later',null,'2026-11-03','2026-11-04'),accountId:'A',remoteId:'id:123'};
  const records=[other,first,later];
  const prior=JSON.stringify(records);
  assert.strictEqual(findLegacyMediaByRemoteId(records,'A','id:123'),first);
  assert.strictEqual(findLegacyMediaByRemoteId(records,'B','id:123'),other);
  assert.strictEqual(findLegacyMediaByRemoteId(records,'A','ID:123'),null);
  assert.strictEqual(findLegacyMediaByRemoteId(records,'missing','id:123'),null);
  assert.equal(JSON.stringify(records),prior,'index lookup does not modify the catalog');
  assert.strictEqual(findLegacyMediaByRemoteId([],'A','id:123'),null);
});

test('legacy remote-id lookup preserves first matching trashed record and lazy iteration', () => {
  const trashed={...media('trash',null,'2026-11-01','2026-11-02'),accountId:'acc',remoteId:'file'};
  const live={...media('live',null,'2026-11-04'),accountId:'acc',remoteId:'file'};
  let yielded=0;
  function* records() {
    yielded++;yield {...live,accountId:'different'};
    yielded++;yield trashed;
    yielded++;yield live;
  }
  assert.strictEqual(findLegacyMediaByRemoteId(records(),'acc','file'),trashed);
  assert.equal(yielded,2,'do not scan records after the first exact match');
});

test('Durable Object still owns indexed reads, stale-key cleanup and legacy backfill', () => {
  const worker=readWorkerImplementation();
  const start=worker.indexOf('  async getMediaByRemoteId(');
  const end=worker.indexOf('  async registerMediaIdempotent(',start);
  assert.ok(start>0&&end>start);
  const route=worker.slice(start,end);
  assert.match(route,/const indexKey = remoteMediaIndexKey\(accountId, remoteId\)/);
  assert.match(route,/const indexedMediaKey = await this\.ctx\.storage\.get<string>\(indexKey\)/);
  assert.match(route,/if \(indexed && indexed\.accountId === accountId && indexed\.remoteId === remoteId && validMediaProviderIdentity\(indexed\)\) return indexed;/);
  assert.match(route,/await this\.ctx\.storage\.delete\(indexKey\)/);
  assert.match(route,/this\.ctx\.storage\.list\(\{ prefix: MEDIA_PREFIX \}\)/);
  assert.match(route,/findLegacyMediaByRemoteId\(/);
  assert.match(route,/await this\.ctx\.storage\.put\(indexKey, legacy\.key\)/);
  assert.match(route,/return legacy;/);
  assert.match(route,/return null;/);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
});

test('media mutation keys keep deduplication before 500 cap without normalization', () => {
  const keys=['a','a',' b ','','b',' b ','','c'];
  const before=JSON.stringify(keys);
  assert.deepEqual(projectMediaMutationKeys(keys),['a',' b ','','b','c']);
  assert.equal(JSON.stringify(keys),before);
  const many=Array.from({length:502},(_,i)=>'key-'+i);
  const first500=projectMediaMutationKeys(many);
  assert.equal(first500.length,500);
  assert.equal(first500[499],'key-499');
  assert.deepEqual(projectMediaMutationKeys(Array.from({length:600},()=> 'same')),['same']);
  assert.deepEqual(projectMediaMutationKeys([]),[]);
});

test('trash projection keeps Drive metadata and exact legacy folder policy', () => {
  const existing={
    ...media('id','album','2026-11-01'),
    trashedAt:null,driveTrashed:true,driveParentId:'drive-parent',
    source:'google-drive',custom:{keep:true},
  };
  const before=JSON.stringify(existing);
  const updated=projectTrashedMediaRecord(existing,'2026-11-09',false);
  assert.deepEqual(updated,{...existing,folderKey:'album',trashedAt:'2026-11-09',driveTrashed:false});
  assert.notStrictEqual(updated,existing);
  assert.strictEqual(updated.custom,existing.custom);
  const cleared=projectTrashedMediaRecord(existing,'2026-11-09',true);
  assert.equal(cleared.folderKey,null);
  assert.equal(cleared.driveParentId,'drive-parent');
  assert.equal(JSON.stringify(existing),before);
});

test('media move projection changes folder only including on trashed media', () => {
  const original={
    ...media('id','album','2026-11-01','2026-11-02'),
    source:'google-drive',driveTrashed:true,extraMetadata:42,
  };
  const before=JSON.stringify(original);
  const moved=projectMovedMediaRecord(original,null);
  assert.deepEqual(moved,{...original,folderKey:null});
  assert.notStrictEqual(moved,original);
  assert.equal(moved.trashedAt,'2026-11-02');
  assert.equal(moved.driveTrashed,true);
  assert.equal(moved.extraMetadata,42);
  assert.equal(JSON.stringify(original),before);
  assert.deepEqual(projectMovedMediaRecord(original,'new-album'),{...original,folderKey:'new-album'});
});

test('Durable Object still owns media trash/move reads, writes and revision updates', () => {
  const worker=readWorkerImplementation();
  const start=worker.indexOf('  async trashMediaFast(');
  const end=worker.indexOf('  async syncDriveBatch(',start);
  assert.ok(start>0&&end>start);
  const duplicateStart=worker.indexOf('  async trashExactDuplicateCopies(',start);
  const moveStart=worker.indexOf('  async moveMedia(',duplicateStart);
  assert.ok(duplicateStart>start&&moveStart>duplicateStart&&end>moveStart);
  const duplicate=worker.slice(duplicateStart,moveStart);
  // The new transactional duplicate path is an additional owner only within
  // the same Durable Object. Keep all original trash/move assertions intact.
  assert.match(duplicate,/this\.ctx\.storage\.transaction\(/);
  assert.match(duplicate,/sameExactDuplicate\(keep,item\)/);
  assert.match(duplicate,/if\(result.length\)await this.atomicMediaRevision\(tx,result.map\(item=>item.key\)\)/);
  assert.match(duplicate,/this\.notifyCatalogChanged\(\)/);
  const section=worker.slice(start,duplicateStart)+worker.slice(moveStart,end);
  const owner=worker.slice(worker.indexOf('  private async changeMediaRows('),start);
  assert.equal(owner.split('this.driveRunCache.clear()').length,2);
  assert.equal(owner.split('projectMediaMutationKeys(keys)').length,2);
  assert.equal(section.split('return await this.changeMediaRows(keys,').length,3);
  assert.match(section,/projectTrashedMediaRecord\(record, trashedAt, clearFolderOnRestore\)/);
  assert.match(section,/projectMovedMediaRecord\(record, folderKey\)/);
  assert.equal(owner.split('await this.ctx.storage.put(storageKey, updated)').length,2);
  assert.equal(owner.split('await this.catalogChanged()').length,2);
  assert.match(owner,/if\(this.env\?\.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1'\)return this.withLegacyMediaMutation\(\(\)=>applyTrackedMediaProjection/);
  assert.match(owner,/!drime\(r\)\|\|!!catalogDrimeIdentity\(r\)&&!await tx.get\(DRIME_DELETE_PREFIX\+key\)/);
  assert.match(owner,/if\(!current\|\|!catalogDrimeIdentity\(current\)\|\|await tx.get\(DRIME_DELETE_PREFIX\+key\)\)return null/);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
});

test('media registration write projection retains exact record and remote-id index pairing', () => {
  const record={
    ...media('file1',null,'2026-11-09T06:30:00Z'),
    remoteId:'remote:123',accountId:'acc1',
    driveSyncRunId:'sync-2',privateMetadata:{unchanged:true},
  };
  const original=JSON.stringify(record);
  const writes=projectMediaRegistrationWrites(record,'media:','remote-media:acc1:remote:123');
  assert.deepEqual(Object.keys(writes),['media:file1','remote-media:acc1:remote:123']);
  assert.strictEqual(writes['media:file1'],record);
  assert.equal(writes['remote-media:acc1:remote:123'],'file1');
  assert.equal(JSON.stringify(record),original);
  assert.deepEqual(projectMediaRegistrationWrites({key:''},'media:','remote-media:acc:'),{
    'media:':{key:''},
    'remote-media:acc:':'',
  });
});

test('registration write projection keeps original computed-key overwrite semantics', () => {
  const record={key:'collision',other:'metadata'};
  const writes=projectMediaRegistrationWrites(record,'media:','media:collision');
  assert.deepEqual(writes,{'media:collision':'collision'});
  assert.equal(Object.keys(writes).length,1);
});

test('indexed delete key projection retains exact pair order and unexpected key bytes', () => {
  const pair=projectMediaIndexedDeleteKeys('media:file1','remote-media:acc1:remote:123');
  assert.deepEqual(pair,['media:file1','remote-media:acc1:remote:123']);
  assert.deepEqual(projectMediaIndexedDeleteKeys('',''),['','']);
  pair[0]='changed';
  assert.deepEqual(projectMediaIndexedDeleteKeys('media:file1','remote-media:acc1:remote:123'),[
    'media:file1','remote-media:acc1:remote:123',
  ]);
});

test('Durable Object still owns media registration and deletion I/O, indexes and revisions', () => {
  const worker=readWorkerImplementation();
  const register=worker.slice(
    worker.indexOf('  async registerMedia('),
    worker.indexOf('  async getMediaByRemoteId('),
  );
  const remove=worker.slice(
    worker.indexOf('  async deleteMedia('),
    worker.indexOf('  private async changeMediaRows('),
  );
  assert.match(register,/this\.driveRunCache\.clear\(\)/);
  assert.match(register,/projectMediaRegistrationWrites\(/);
  assert.match(register,/remoteMediaIndexKey\(record\.accountId, record\.remoteId\)/);
  assert.match(register,/this\.ctx\.storage\.transaction\(async tx =>/);
  assert.match(register,/await tx\.put\(writes\);\s+if\(this.env\?\.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1'\)await writeTrackedCatalogRevision\(tx,CATALOG_REVISION_KEY,from,to,\{media:\[record.key\],accounts:\[\]\}\);\s+else await tx\.put\(CATALOG_REVISION_KEY, to\)/);
  assert.match(register,/this\.catalogRevisionJournal\.record\(transition\.from, transition\.to, \{ media: \[record.key\], accounts: \[\] \}\)/);
  assert.match(register,/this\.notifyCatalogChanged\(\)/);
  const update=worker.slice(worker.indexOf('  async updateMedia('),worker.indexOf('  async deleteMedia('));
  assert.match(update,/commitTrackedMediaChange\(this.ctx.storage,CATALOG_REVISION_KEY,\[record.key\],tx=>tx.put\(key,record\)\)/);
  assert.match(update,/else await this.ctx.storage.put\(key,record\)/);
  assert.match(remove,/commitTrackedMediaChange\(this.ctx.storage,CATALOG_REVISION_KEY,null,async tx=>/);
  assert.match(remove,/await tx.delete\(r\?projectMediaIndexedDeleteKeys\(storageKey,remoteMediaIndexKey\(r.accountId,r.remoteId\)\):\[storageKey\]\)/);
  assert.match(remove,/const record = await this.ctx.storage.get<MediaRecord>\(storageKey\)/);
  assert.match(remove,/projectMediaIndexedDeleteKeys\(/);
  assert.match(remove,/await this\.ctx\.storage\.delete\(keys\)/);
  assert.match(remove,/await this\.ctx\.storage\.delete\(storageKey\)/);
  assert.equal(remove.split('await this.catalogChanged()').length,3);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
});

test('provider identities preserve Google indexes and isolate Drime accounts without legacy scans',()=>{
  assert.equal(projectProviderRemoteIndexKey('123','same','remote-media:'),'remote-media:123:same');
  assert.equal(projectProviderRemoteIndexKey('drime:primary','123','remote-media:'),'drime-remote-media:drime%3Aprimary:123');
  assert.notEqual(projectProviderRemoteIndexKey('drime:primary','123','remote-media:'),projectProviderRemoteIndexKey('drime:secondary','123','remote-media:'));
  const old={accountId:'123',remoteId:'abc'};
  assert.equal(validMediaProviderIdentity(old),true);
  const d={accountId:'drime:primary',remoteId:'123',storageProvider:'drime',remoteHash:'Abc_123'};
  assert.equal(validMediaProviderIdentity(d),true);
  for(const r of [{...d,storageProvider:undefined},{...d,accountId:'123'},{...d,remoteHash:'https://example.invalid'},{...d,remoteId:'9007199254740992'},{...d,remoteHash:undefined},{...d,storageProvider:'unknown'}])assert.equal(validMediaProviderIdentity(r),false);
  assert.equal(isDrimeCatalogAccount('drime:primary'),true);
  assert.equal(isDrimeCatalogAccount('drime:'),false);
  const worker=readWorkerImplementation();
  const route=worker.slice(worker.indexOf('  async getMediaByRemoteId('),worker.indexOf('  async registerMediaIdempotent('));
  assert.ok(route.indexOf('if (isDrimeCatalogAccount(accountId)) return null;')>=0);
  assert.ok(route.indexOf('if (isDrimeCatalogAccount(accountId)) return null;')<route.indexOf('this.ctx.storage.list('));
});


const absenceSource=read('worker/legacy-media-lookup.ts');
const { LegacyMediaAbsenceCache } = await import('data:text/javascript;base64,'+
 Buffer.from(stripTypeScriptTypes(absenceSource,{mode:'strip'})).toString('base64'));

test('complete scan handles 100 new identities without repeating the legacy scan',()=>{
 const c=new LegacyMediaAbsenceCache();
 const rows=Array.from({length:10000},(_,i)=>({accountId:'A',remoteId:'old-'+i}));
 assert.equal(c.definitelyAbsent('A','new-0',0),false);
 c.rememberCompleteScan(c.generation,rows,0);
 for(let i=0;i<100;i++){
   assert.equal(c.definitelyAbsent('A','new-'+i,1000+i),true);
   c.noteIndexedWrite('A','new-'+i);
   assert.equal(c.definitelyAbsent('A','new-'+i,1000+i),false);
 }
 assert.equal(c.definitelyAbsent('A','old-9999',2000),false);
 assert.equal(c.definitelyAbsent('B','old-9999',2000),true);
 assert.equal(c.definitelyAbsent('A','new-101',120000),false);
});

test('identity tuples remain exact and include trashed legacy entries',()=>{
 const c=new LegacyMediaAbsenceCache();
 c.rememberCompleteScan(c.generation,[{accountId:'a:b',remoteId:'c',trashedAt:'yesterday'},{accountId:'A',remoteId:'X'}],0);
 assert.equal(c.definitelyAbsent('a:b','c',1),false);
 assert.equal(c.definitelyAbsent('a','b:c',1),true);
 assert.equal(c.definitelyAbsent('A','x',1),true);
});

test('overlapping unindexed writes reject old or incomplete absence proofs',()=>{
 const c=new LegacyMediaAbsenceCache(), initial=c.generation;
 c.rememberCompleteScan(initial,[],0);
 assert.equal(c.definitelyAbsent('A','new',1),true);
 const endA=c.beginUnindexedWrite(),endB=c.beginUnindexedWrite();
 c.rememberCompleteScan(initial,[],2);
 c.rememberCompleteScan(c.generation,[],2);
 assert.equal(c.definitelyAbsent('A','new',3),false);
 endA();endA();
 c.rememberCompleteScan(c.generation,[],4);
 assert.equal(c.definitelyAbsent('A','new',5),false);
 const beforeEnd=c.generation;endB();
 c.rememberCompleteScan(beforeEnd,[],6);
 assert.equal(c.definitelyAbsent('A','new',7),false);
 c.rememberCompleteScan(c.generation,[{accountId:'A',remoteId:'new'}],8);
 assert.equal(c.definitelyAbsent('A','new',9),false);
 assert.equal(c.definitelyAbsent('A','other',9),true);
});

test('indexed writes invalidate in-flight scans; malformed or oversized scans fail closed',()=>{
 const c=new LegacyMediaAbsenceCache(),initial=c.generation;
 c.noteIndexedWrite('A','new');c.rememberCompleteScan(initial,[],0);
 assert.equal(c.definitelyAbsent('A','new',1),false);
 c.rememberCompleteScan(c.generation,[{accountId:'A'}],1);
 assert.equal(c.definitelyAbsent('A','other',2),false);
 c.rememberCompleteScan(c.generation,Array.from({length:50001},(_,i)=>({accountId:'A',remoteId:String(i)})),2);
 assert.equal(c.definitelyAbsent('A','other',3),false);
 c.rememberCompleteScan(c.generation,[{accountId:'A',remoteId:'x'.repeat(2000001)}],3);
 assert.equal(c.definitelyAbsent('A','other',4),false);
});

test('only absent persistent indexes use the accelerator and unindexed writes remain guarded',()=>{
 const worker=readWorkerImplementation();
 const route=worker.slice(worker.indexOf('  async getMediaByRemoteId('),worker.indexOf('  async registerMediaIdempotent('));
 assert.ok(route.indexOf('await this.ctx.storage.get<string>(indexKey)')<route.indexOf('definitelyAbsent'));
 assert.match(route,/if \(!indexedMediaKey && this.legacyMediaAbsence.definitelyAbsent\(accountId, remoteId\)\) return null/);
 assert.ok(route.indexOf('if (isDrimeCatalogAccount(accountId)) return null')<route.indexOf('definitelyAbsent'));
 assert.match(route,/rememberCompleteScan\(generation, entries.values\(\) as Iterable<MediaRecord>\)/);
 assert.match(worker,/noteIndexedWrite\(record.accountId, record.remoteId\);[\s\S]*?const transition = await this\.ctx\.storage\.transaction\(async tx =>/);
 assert.equal((worker.match(/await this.withLegacyMediaMutation\(async \(\) => \{/g)||[]).length,4);
 assert.match(worker,/try \{ return await write\(\); \} finally \{ end\(\); \}/);
});


const {classifyGoogleRemoteIndex}=await import('data:text/javascript;base64,'+
 Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));

test('remote index diagnostics identify missing, valid, conflicting and stale references without choosing a winner',()=>{
 const a={key:'a',accountId:'google-1',remoteId:'r',trashedAt:'2026-01-01'};
 const b={...a,key:'b'};
 const before=JSON.stringify([a,b]);
 const classify=(pointer,target)=>classifyGoogleRemoteIndex(a,'media:a','media:',pointer,target);
 assert.equal(classify(undefined,undefined),'missing');
 assert.equal(classify('a',undefined),'valid');
 assert.equal(classify('b',b),'conflict');
 assert.equal(classify('b',undefined),'stale');
 assert.equal(classify('b',{...b,accountId:'other'}),'stale');
 assert.equal(classify('b',{...b,remoteId:'other'}),'stale');
 assert.equal(classify(null,undefined),'stale');
 assert.equal(classifyGoogleRemoteIndex({...a,storageProvider:'drime'},'media:a','media:',undefined,undefined),'excluded');
 assert.equal(classifyGoogleRemoteIndex({...a,accountId:'drime:test'},'media:a','media:',undefined,undefined),'excluded');
 assert.equal(classifyGoogleRemoteIndex({...a,remoteId:''},'media:a','media:',undefined,undefined),'invalid');
 assert.equal(classifyGoogleRemoteIndex(a,'media:wrong','media:',undefined,undefined),'invalid');
 assert.equal(JSON.stringify([a,b]),before);
});

test('migration inspection stays internal, bounded and read-only; cursor requires revision',()=>{
 const w=readWorkerImplementation();
 const start=w.indexOf('  async auditGoogleRemoteIndexes(');
 const end=w.indexOf('  async getMediaByRemoteId(',start);
 assert.ok(start>0&&end>start);
 const s=w.slice(start,end);
 assert.match(s,/const pageSize = 64/);
 assert.match(s,/limit: pageSize \+ 1/);
 assert.match(s,/startAfter: cursor/);
 assert.match(s,/expectedRevision === null/);
 assert.match(s,/expectedRevision !== revision/);
 assert.match(s,/this.ctx.storage.transaction\(async tx =>/);
 assert.match(s,/tx.get<string>\(\[...indexKeys\]\)/);
 assert.match(s,/tx.get<MediaRecord>\(\[...targetKeys\]\)/);
 assert.match(s,/rows\[rows.length - 1\]\[0\]/);
 assert.doesNotMatch(s,/\.put\(|\.delete\(|catalogChanged\(|fetch\(|notifyCatalogChanged/);
 assert.equal((w.match(/auditGoogleRemoteIndexes\(/g)||[]).length,1);
});


const {planGoogleIndexBackfill}=await import('data:text/javascript;base64,'+
 Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));

test('historical backfill plans only unique Google identities across the complete snapshot',()=>{
 const row=(key,accountId,remoteId,extra={})=>['media:'+key,{key,accountId,remoteId,...extra}];
 const rows=[
  row('a','google','unique',{trashedAt:'yesterday'}),
  row('b','google','duplicate'),row('z','google','duplicate'),
  row('c','a:b','c'),row('d','a','b:c'),
  row('e','google','invalid',{storageProvider:'unknown'}),
  row('f','google','invalid'),
  row('g','drime:main','123',{storageProvider:'drime'}),
  row('h','google','other'),
 ];
 const before=JSON.stringify(rows);
 const plan=planGoogleIndexBackfill(rows,'media:','remote-media:');
 assert.equal(plan.scanned,9);
 assert.equal(plan.ambiguousGroups,3);
 assert.equal(plan.invalid,1);
 assert.equal(plan.excluded,1);
 assert.deepEqual(plan.candidates.map(r=>r.key),['a','h']);
 assert.equal(JSON.stringify(rows),before);
});

test('backfill preparation refuses oversized snapshots and identity storage budgets',()=>{
 function* tooMany(){for(let i=0;i<20001;i++)yield ['media:'+i,{key:String(i),accountId:'a',remoteId:String(i)}];}
 assert.equal(planGoogleIndexBackfill(tooMany(),'media:','remote-media:'),null);
 assert.equal(planGoogleIndexBackfill([['media:a',{key:'a',accountId:'x',remoteId:'x'.repeat(2000001)}]],'media:','remote-media:'),null);
});

test('identity generation rejects active and completed unindexed mutation',()=>{
 const c=new LegacyMediaAbsenceCache();
 const g=c.generation;
 assert.equal(c.isQuiescentGeneration(g),true);
 const finish=c.beginUnindexedWrite();
 assert.equal(c.isQuiescentGeneration(c.generation),false);
 finish();
 assert.equal(c.isQuiescentGeneration(g),false);
 assert.equal(c.isQuiescentGeneration(c.generation),true);
});

test('backfill is gated, internal, bounded, read once and writes only missing pointers',()=>{
 const w=readWorkerImplementation();
 const a=w.indexOf('  async prepareGoogleIndexBackfill(');
 const b=w.indexOf('  async applyGoogleIndexBackfillPage(',a);
 const c=w.indexOf('  async auditGoogleRemoteIndexes(',b);
 assert.ok(a>0&&b>a&&c>b);
 const prepare=w.slice(a,b),apply=w.slice(b,c);
 assert.match(prepare,/GOOGLE_INDEX_BACKFILL_ENABLED !== '1'/);
 assert.match(apply,/GOOGLE_INDEX_BACKFILL_ENABLED !== '1'/);
 assert.match(prepare,/limit: 20_001/);
 assert.match(prepare,/planGoogleIndexBackfill\(rows.entries\(\), MEDIA_PREFIX, REMOTE_MEDIA_PREFIX\)/);
 assert.doesNotMatch(prepare,/\.put\(|\.delete\(/);
 assert.match(apply,/session.candidates.slice\(session.offset, session.offset \+ 64\)/);
 assert.match(apply,/session.token !== token/);
 assert.match(apply,/isQuiescentGeneration\(session.generation\)/);
 assert.match(apply,/!== session.revision/);
 assert.match(apply,/!indexes.has\(record.indexKey\)/);
 assert.match(apply,/current.remoteId !== candidate.remoteId/);
 assert.match(apply,/writes\[candidate.indexKey\] = candidate.key/);
 assert.match(apply,/await tx.put\(writes\)/);
 assert.doesNotMatch(apply,/\.list\(|\.delete\(|catalogChanged\(|notifyCatalogChanged\(/);
 assert.equal((w.match(/prepareGoogleIndexBackfill\(/g)||[]).length,1);
 assert.equal((w.match(/applyGoogleIndexBackfillPage\(/g)||[]).length,1);
});


test('reuse already-read complete catalog for upload lookup; identical retries do not publish new revisions',async()=>{
 const w=readWorkerImplementation();
 const readStart=w.indexOf('  async listMedia(');
 const readEnd=w.indexOf('  async listTrashedMedia(',readStart);
 const lookupStart=w.indexOf('  async getMediaByRemoteId(');
 const lookupEnd=w.indexOf('  /** Reserve a provider-generated unused identity',lookupStart);
 assert.ok(readStart>=0&&readEnd>readStart&&lookupStart>=0&&lookupEnd>lookupStart);
 const methods=stripTypeScriptTypes('class Store {\n'+w.slice(readStart,readEnd)+'\n'+w.slice(lookupStart,lookupEnd)+'\n}',{mode:'strip'});
 const Store=new Function('MEDIA_PREFIX','FOLDER_PREFIX','remoteMediaIndexKey','isDrimeCatalogAccount','validMediaProviderIdentity','findLegacyMediaByRemoteId','mergeIdempotentMediaRecord','projectVisibleCatalogMedia','projectCatalogRepairEntries',methods+'\nreturn Store;')('media:','folder:',(a,r)=>projectProviderRemoteIndexKey(a,r,'remote-media:'),isDrimeCatalogAccount,validMediaProviderIdentity,findLegacyMediaByRemoteId,mergeIdempotentMediaRecord,projectVisibleCatalogMedia,projectCatalogRepairEntries);
 const rows=new Map();
 const old={...media('old',null,'2026-12-03T00:00:00Z'),source:'app',md5Checksum:null,sha256Checksum:null,eventName:'ROOT'};
 const trash=media('trash',null,'2026-12-03T00:00:00Z','2026-12-04T00:00:00Z');
 rows.set('media:old',old);rows.set('media:trash',trash);rows.set('remote-media:'+old.accountId+':'+old.remoteId,'old');
 let scans=0,writes=0,registrations=0;
 const store=new Store();
 store.legacyMediaAbsence=new LegacyMediaAbsenceCache();
 const auditScans=[],auditPoints=[];
 store.auditScan=(scope,operation,entries,bounded,media)=>auditScans.push({scope,operation,records:entries.size,bounded,media});
 store.auditPoint=(scope,operation,kind,count=1)=>auditPoints.push({scope,operation,kind,count});
 store.ctx={storage:{
  get:async k=>rows.get(k),
  put:async(k,v)=>{writes++;rows.set(k,v);},
  delete:async k=>rows.delete(k),
  list:async({prefix})=>{if(prefix==='media:')scans++;return new Map([...rows].filter(([k])=>k.startsWith(prefix)));},
 }};
 store.ctx.storage.transaction=async fn=>fn(store.ctx.storage);
 store.registerMedia=async r=>{registrations++;rows.set('media:'+r.key,r);};
 const visible=await store.listMedia();
 assert.equal(visible.some(r=>r.key==='trash'),false);
 assert.equal(scans,1);
 for(let i=0;i<6;i++)assert.equal(await store.getMediaByRemoteId(old.accountId,'brand-new-'+i),null);
 assert.equal(scans,1,'no second complete scan for new identities while the proof is valid');
 assert.equal(store.legacyMediaAbsence.definitelyAbsent(trash.accountId,trash.remoteId),false,'hidden trash remains part of identity coverage');
 assert.deepEqual(await store.getMediaByRemoteId(trash.accountId,trash.remoteId),trash);
 assert.equal(scans,1,'known historical key is verified and recovered without a second full scan');
 assert.equal(writes,1,'legacy pointer recovered');
 assert.equal(auditScans.filter(x=>x.operation==='catalog-media-list').length,1);
 assert.equal(auditScans.find(x=>x.operation==='catalog-media-list').records,2);
 assert.equal(auditScans.filter(x=>x.operation==='legacy-remote-lookup').length,0);
 assert.equal(auditPoints.filter(x=>x.operation==='legacy-known-key'&&x.kind==='writeKeys').length,1);
 assert.deepEqual(await store.registerMediaIdempotent({...old,key:'retry',uploadedAt:'later'}),old);
 assert.equal(registrations,0);
 assert.equal((await store.registerMediaIdempotent({...old,name:'corrected.jpg'})).name,'corrected.jpg');
 assert.equal(registrations,1);
});

test('historical locator hints preserve first match, expire and invalidate on mutations',()=>{
 const c=new LegacyMediaAbsenceCache();
 c.rememberCompleteScan(c.generation,[{accountId:'A',remoteId:'x',key:'first'},{accountId:'A',remoteId:'x',key:'second'},{accountId:'B',remoteId:'x',key:'other'}],0);
 assert.equal(c.firstKnownKey('A','x',1),'first');
 assert.equal(c.firstKnownKey('B','x',1),'other');
 assert.equal(c.firstKnownKey('A','x',120000),undefined);
 c.noteIndexedWrite('A','x');
 assert.equal(c.firstKnownKey('A','x',2),undefined);
 assert.equal(c.firstKnownKey('B','x',2),'other');
 const end=c.beginUnindexedWrite();end();
 assert.equal(c.firstKnownKey('B','x',3),undefined);
});

test('E: folder creation scans once and Google restoration reads only referenced folders',()=>{
 const w=readWorkerImplementation();
 const create=w.slice(w.indexOf("if (url.pathname === '/api/folders')"),w.indexOf("if (url.pathname === '/api/folders/update'"));
 assert.equal((create.match(/const folders = await store\.listFolders\(\)/g)||[]).length,1);
 assert.ok(create.includes("nextFolderSiblingOrder(folders, parentKey)"));
 const restore=w.slice(w.indexOf("if (url.pathname === '/api/trash/restore'"),w.indexOf("if (url.pathname === '/api/trash/delete'"));
 assert.doesNotMatch(restore,/store\.listFolders\(/);
 assert.match(restore,/folderChecks\.set\(key, Boolean\(await store\.getFolder\(key\)\)\)/);
 assert.equal((restore.match(/await restoreFolderKey\(media\)/g)||[]).length,3);
 assert.ok(restore.includes('await store.restoreDrimeMedia(key)'));
});

test('E: trash coalescing retains only a bounded certified unchanged projection',()=>{
 const w=readWorkerImplementation();
 const trash=w.slice(w.indexOf('  async listTrashedMedia('),w.indexOf('  async restoreDrimeMedia('));
 assert.ok(trash.includes('this.trashReads.run(JSON.stringify([generation, revision]), async () =>'));
 assert.match(trash,/this\.catalogRevisionJournal\.collect\(from, revision\)/);
 assert.match(trash,/keys\.map\(key => MEDIA_PREFIX \+ key\)/);
 assert.ok(trash.indexOf('this.trashSnapshot.remember(')>trash.indexOf('await this.getCatalogRevision() !== revision'));
 assert.ok(trash.includes('await this.getCatalogRevision() !== revision'));
 assert.doesNotMatch(trash,/rememberVerified|getVerified/);
 assert.ok(trash.includes('projectTrashedCatalogMedia(records)'));
 const audio=w.slice(w.indexOf('  async restoreAudio('),w.indexOf('  async listAudioFolders('));
 assert.ok(audio.includes('folderChecks.has(folderKey)'));
 assert.ok(audio.includes('tx.get<AudioFolderRecord>(AUDIO_FOLDER_PREFIX + folderKey)'));
 assert.ok(audio.includes('await tx.put(storageKey, restored)'));
});

test('SQL-03 actual trash read shares verified projection during ordinary uploads, refreshes on real trash changes',async()=>{
 const cacheJs=stripTypeScriptTypes(read('worker/catalog-read-coalescer.ts'),{mode:'strip'});
 const {CatalogReadCoalescer,TrashSnapshotCache}=await import('data:text/javascript;base64,'+Buffer.from(cacheJs).toString('base64'));
 const journalJs=stripTypeScriptTypes(read('worker/catalog-revision-journal.ts'),{mode:'strip'});
 const {CatalogRevisionJournal}=await import('data:text/javascript;base64,'+Buffer.from(journalJs).toString('base64'));
 const w=readWorkerImplementation();
 const start=w.indexOf('  async listTrashedMedia('),end=w.indexOf('  // Drime-specific transactional journal.',start);
 assert.ok(start>=0&&end>start);
 const js=stripTypeScriptTypes('class Store {\n'+w.slice(start,end)+'\n}',{mode:'strip'});
 const Store=new Function('MEDIA_PREFIX','projectTrashedCatalogMedia',js+';return Store;')('media:',projectTrashedCatalogMedia);
 const store=new Store(),rows=new Map();
 for(let i=0;i<9100;i++)rows.set('media:live'+i,{key:'live'+i,trashedAt:null});
 rows.set('media:old',{key:'old',trashedAt:'2026-12-10T00:00:00Z'});
 store.catalogRevisionJournal=new CatalogRevisionJournal();
 store.trashReads=new CatalogReadCoalescer();
 store.trashSnapshot=new TrashSnapshotCache();
 store.auditScan=()=>{};
 let revision='r0',scans=0,points=0,fail=false,changeDuringRead=false;
 store.getCatalogRevision=async()=>revision;
 store.ctx={storage:{
  list:async()=>{scans++;return new Map(rows);},
  get:async keys=>{points+=keys.length;if(fail)throw Error('quota');
    const result=new Map(keys.filter(k=>rows.has(k)).map(k=>[k,rows.get(k)]));
    if(changeDuringRead){changeDuringRead=false;revision='r-race';rows.set('media:live4',{key:'live4',trashedAt:'2026-12-12T00:00:00Z'});}
    return result;}
 }};
 const record=(to,media=[],accounts=[])=>{store.catalogRevisionJournal.record(revision,to,{media,accounts});revision=to;};
 assert.deepEqual((await store.listTrashedMedia()).map(x=>x.key),['old']);
 assert.equal(scans,1);
 for(let i=0;i<20;i++){
  record('upload'+i,['live'+i]);
  assert.deepEqual((await store.listTrashedMedia()).map(x=>x.key),['old']);
 }
 assert.equal(scans,1);assert.equal(points,20);
 record('quota',[],['account']);
 await store.listTrashedMedia();assert.equal(scans,1);assert.equal(points,20);
 rows.set('media:live1',{key:'live1',trashedAt:'2026-12-11T00:00:00Z'});
 record('trashed',['live1']);
 assert.deepEqual((await store.listTrashedMedia()).map(x=>x.key),['live1','old']);
 assert.equal(scans,2);
 rows.set('media:old',{key:'old',trashedAt:null});
 record('restored',['old']);
 assert.deepEqual((await store.listTrashedMedia()).map(x=>x.key),['live1']);
 assert.equal(scans,3);
 const finish=store.catalogRevisionJournal.beginUntrackedMutation();finish();
 revision='untracked';
 rows.delete('media:live1');
 assert.deepEqual(await store.listTrashedMedia(),[]);assert.equal(scans,4);
 record('failure',['live2']);fail=true;
 await assert.rejects(store.listTrashedMedia(),/quota/);assert.equal(scans,4);
 fail=false;changeDuringRead=true;record('race',['live3']);
 assert.deepEqual((await store.listTrashedMedia()).map(x=>x.key),['live4']);
 assert.equal(scans,5);
});

test('SQL-03 trash cache rejects gaps, stale time, oversized or ambiguous rows and generations',async()=>{
 const js=stripTypeScriptTypes(read('worker/catalog-read-coalescer.ts'),{mode:'strip'});
 const {TrashSnapshotCache}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 const cache=new TrashSnapshotCache();
 const rows=[{key:'trash',trashedAt:'2026-12-11T00:00:00Z'}];
 const none=()=>{throw Error('unexpected point read');};
 cache.remember(1,'r0',rows,1000);
 assert.strictEqual(await cache.reuse(1,'r0',none,none,1001),rows);
 assert.equal(await cache.reuse(2,'r0',none,none,1001),null);
 assert.strictEqual(await cache.reuse(1,'r0',none,none,31000),rows);
 assert.equal(await cache.reuse(1,'r1',none,none,31000),null);
 assert.equal(await cache.reuse(1,'r0',none,none,999),null);
 assert.equal(await cache.reuse(1,'r1',()=>null,none,1001),null);
 assert.equal(await cache.reuse(1,'r1',()=>['trash'],none,1001),null);
 for(const invalid of [[],[undefined],[{key:'wrong'}],[{key:'live',trashedAt:'now'}]]){
  assert.equal(await cache.reuse(1,'r1',()=>['live'],async()=>invalid,1001),null);
 }
 cache.remember(1,'r0',[{key:'large',name:'x'.repeat(2_000_001)}],1000);
 assert.equal(await cache.reuse(1,'r0',none,none,1001),null);
});

/** NAT-SQL-03A: run the existing, disabled provider-reserved registration
 * methods against transactional synthetic storage. No production accounts. */
async function nativeFreshRegistrationFixture(){
  const worker=readWorkerImplementation();
  const start=worker.indexOf('  async getMediaByRemoteId(');
  const lookupEnd=worker.indexOf('  async registerMediaIdempotent(',start);
  const freshStart=worker.indexOf('  async reserveFreshNativeGoogleIdentity(');
  const end=worker.indexOf('  /** Late native uploads',freshStart);
  assert.ok(start>=0&&lookupEnd>start&&freshStart>lookupEnd&&end>freshStart);
  const code=stripTypeScriptTypes('class Store {\n'+worker.slice(start,lookupEnd)+worker.slice(freshStart,end)+'\n}',{mode:'strip'});
  const history=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('worker/catalog-durable-history.ts'),{mode:'strip'})).toString('base64'));
  const deps={validMediaProviderIdentity,projectTrashedMediaRecord,projectMediaRegistrationWrites,isDrimeCatalogAccount,findLegacyMediaByRemoteId,
    remoteMediaIndexKey:(a,r)=>projectProviderRemoteIndexKey(a,r,'remote:'),MEDIA_PREFIX:'media:',FOLDER_PREFIX:'folder:',NATIVE_FRESH_PREFIX:'fresh:',NATIVE_FRESH_TTL_MS:7*24*60*60_000,CATALOG_REVISION_KEY:'revision',
    writeTrackedCatalogRevision:history.writeTrackedCatalogRevision};
  const Store=new Function(...Object.keys(deps),code+';return Store;')(...Object.values(deps));
  const store=new Store(), counts={reads:0,writes:0,deletes:0,scans:0,events:0};
  let disk=new Map([['revision','r0'],[history.CATALOG_HISTORY_KEY,history.emptyHistory('r0')]]);
  let failHistory=false;
  for(let i=0;i<9166;i++){const item=media('old-'+i,null,'2026-12-01T00:00:00Z');disk.set('media:'+item.key,item);}
  const port=map=>({
    get:async k=>{counts.reads++;return map.get(k);},
    list:async()=>{counts.scans++;throw Error('unexpected full scan');},
    put:async(k,v)=>{const entries=typeof k==='string'?[[k,v]]:Object.entries(k);for(const [key,value] of entries){if(failHistory&&key===history.CATALOG_HISTORY_KEY)throw Error('synthetic history failure');counts.writes++;map.set(key,value);}},
    delete:async k=>{counts.deletes++;return map.delete(k);}
  });
  store.ctx={storage:{get:k=>port(disk).get(k),list:()=>port(disk).list(),transaction:async fn=>{const copy=new Map(disk);const result=await fn(port(copy));disk=copy;return result;}}};
  store.env={CATALOG_DURABLE_HISTORY_WRITE_ENABLED:'1'};
  store.driveRunCache={clear(){}};
  store.legacyMediaAbsence={noteIndexedWrite(){}};
  store.catalogRevisionJournal={record(){}};
  store.notifyCatalogChanged=()=>counts.events++;
  store.auditPoint=()=>{};store.auditScan=()=>{};
  return {store,counts,get disk(){return disk;},fail:v=>{failHistory=v;}};
}

test('NAT-SQL-03A 400 provider-reserved Google media registrations: bounded point reads, no legacy scan, safe indexed retry',async()=>{
  const f=await nativeFreshRegistrationFixture(),{store,counts}=f;
  for(let i=0;i<400;i++){
    const item=media('new-'+i,null,'2026-12-13T00:00:00Z');
    assert.equal(await store.reserveFreshNativeGoogleIdentity(item.accountId,item.remoteId,item.size),true);
    const result=await store.registerFreshNativeGoogleMedia(item,{id:item.remoteId,size:String(item.size),trashed:false});
    assert.equal(result.kind,'registered');assert.equal(result.item.key,item.key);
  }
  assert.equal(counts.scans,0);assert.equal(counts.reads,2800);assert.equal(counts.writes,2000);assert.equal(counts.deletes,400);assert.equal(counts.events,400);
  const item=media('new-0',null,'2026-12-13T00:00:00Z');
  assert.equal((await store.registerFreshNativeGoogleMedia(item,{id:item.remoteId,size:String(item.size),trashed:false})).kind,'legacy');
  assert.equal((await store.getMediaByRemoteId(item.accountId,item.remoteId)).key,item.key);
  assert.equal(counts.scans,0);assert.equal(counts.writes,2000);
  assert.equal([...f.disk.keys()].filter(k=>k.startsWith('fresh:')).length,0);
  console.info('NAT-SQL-03A simulated 400 fresh registrations: 2800 point reads, 2000 key writes, 400 receipt deletes, zero full scans; excludes quota/account/provider operations');
});

test('NAT-SQL-03A fresh registration preserves receipt on uncertain metadata or atomic failure and never recreates deleted folder',async()=>{
  const f=await nativeFreshRegistrationFixture(),{store,counts}=f;
  const item=media('new-failed','deleted-folder','2026-12-13T00:00:00Z');
  const confirmed={id:item.remoteId,size:String(item.size),trashed:false};
  assert.equal(await store.reserveFreshNativeGoogleIdentity(item.accountId,item.remoteId,item.size),true);
  assert.equal(await store.reserveFreshNativeGoogleIdentity(item.accountId,item.remoteId,item.size),false);
  for(const metadata of [null,{...confirmed,id:'wrong'},{...confirmed,size:'9'},{...confirmed,trashed:true}]){
    assert.equal((await store.registerFreshNativeGoogleMedia(item,metadata)).kind,'pending');
    assert.equal(f.disk.has('media:'+item.key),false);
  }
  const before=new Map(f.disk);
  f.fail(true);
  await assert.rejects(store.registerFreshNativeGoogleMedia(item,confirmed),/synthetic history failure/);
  assert.deepEqual(f.disk,before);assert.equal(counts.events,0);
  f.fail(false);
  const result=await store.registerFreshNativeGoogleMedia(item,confirmed);
  assert.equal(result.kind,'registered');assert.ok(result.item.trashedAt);assert.equal(result.item.folderKey,null);
  assert.equal(f.disk.has('folder:deleted-folder'),false);assert.equal(counts.events,1);assert.equal(counts.scans,0);
});

test('SQL07D1 only move opts into bounded 32-row transactions; trash retains default',()=>{
 const worker=readWorkerImplementation();
 const owner=worker.slice(worker.indexOf('  private async changeMediaRows('),worker.indexOf('  async trashMediaFast('));
 const move=worker.slice(worker.indexOf('  async moveMedia('),worker.indexOf('  async syncDriveBatch('));
 const trash=worker.slice(worker.indexOf('  async trashMediaFast('),worker.indexOf('  async trashExactDuplicateCopies('));
 assert.match(owner,/batch=1\):Promise/);
 assert.match(owner,/this.notifyCatalogChanged\(\),batch\)\)/);
 assert.match(move,/projectMovedMediaRecord\(record, folderKey\),32\)/);
 assert.match(trash,/projectTrashedMediaRecord\(record, trashedAt, clearFolderOnRestore\)\)/);
});
