import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('worker/catalog-views.ts');
const { projectVisibleCatalogMedia, projectTrashedCatalogMedia, projectCatalogRepairEntries } = await import(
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
  const worker=read('worker/index.ts');
  const mediaStart=worker.indexOf('  async listMedia():');
  const mediaEnd=worker.indexOf('  async getMedia(',mediaStart);
  const section=worker.slice(mediaStart,mediaEnd);
  assert.ok(mediaStart>0&&mediaEnd>mediaStart);
  assert.match(section,/this\.ctx\.storage\.list\(\{ prefix: MEDIA_PREFIX \}\)/);
  assert.match(section,/this\.ctx\.storage\.list\(\{ prefix: FOLDER_PREFIX \}\)/);
  assert.match(section,/projectVisibleCatalogMedia\(records, validFolderKeys\)/);
  assert.match(section,/projectCatalogRepairEntries\(repairRecords, MEDIA_PREFIX\)/);
  assert.match(section,/repairEntries\.slice\(index, index \+ 100\)/);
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
