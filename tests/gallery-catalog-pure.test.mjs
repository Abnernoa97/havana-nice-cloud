import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { retainUnchangedCatalogRecords, compareFolderDisplayOrder, getFolderDescendantKeys, getFolderStats, buildAlbumCoverIndex } from '../src/gallery-catalog-pure-test-build.mjs';

test('unchanged catalog uses the identical list and record references', () => {
  const previous = [{ key: 'a', name: 'A', size: 100 }, { key: 'b', name: 'B', size: 200 }];
  const incoming = [{ key: 'a', name: 'A', size: 100 }, { key: 'b', name: 'B', size: 200 }];
  const result = retainUnchangedCatalogRecords(previous, incoming);
  assert.equal(result, previous);
  assert.equal(result[0], previous[0]);
  assert.equal(result[1], previous[1]);
  assert.notEqual(incoming, previous);
  assert.equal(retainUnchangedCatalogRecords(previous, previous), previous);
  const empty = [];
  assert.equal(retainUnchangedCatalogRecords(empty, []), empty);
});

test('catalog changes are immutable and reuse unchanged objects', () => {
  const a = { key: 'a', name: 'A', size: 10 };
  const b = { key: 'b', name: 'B', size: 20 };
  const old = [a, b];
  const changed = retainUnchangedCatalogRecords(old, [
    { ...a }, { key: 'b', name: 'B+', size: 20 },
  ]);
  assert.notEqual(changed, old);
  assert.equal(changed[0], a);
  assert.equal(changed[1].name, 'B+');
  assert.equal(old[1], b);
  const reordered = retainUnchangedCatalogRecords(old, [{ ...b }, { ...a }]);
  assert.notEqual(reordered, old);
  assert.equal(reordered[0], b);
  assert.equal(reordered[1], a);
  const removed = retainUnchangedCatalogRecords(old, [{ ...a }]);
  assert.deepEqual(removed, [a]);
  assert.equal(retainUnchangedCatalogRecords([], [a])[0], a);
});

test('catalog only reuses records with exactly matching fields', () => {
  const previous = [{ key: 'a', name: 'A', size: 10 }];
  const changed = retainUnchangedCatalogRecords(previous, [{ key: 'a', name: 'A', size: 10, modified: false }]);
  assert.notEqual(changed[0], previous[0]);
  assert.equal(changed[0].modified, false);
});

test('album display order respects numeric positions and falls back to names', () => {
  const folders = [
    { name: 'Zulu' },
    { name: 'Alpha', sortOrder: 2 },
    { name: 'Bravo', sortOrder: 1 },
    { name: 'Delta', sortOrder: null },
  ];
  const sorted = [...folders].sort(compareFolderDisplayOrder);
  assert.deepEqual(sorted.map(f => f.name), ['Bravo', 'Alpha', 'Delta', 'Zulu']);
  assert.deepEqual(folders.map(f => f.name), ['Zulu', 'Alpha', 'Bravo', 'Delta']);
  assert.equal(compareFolderDisplayOrder({ name: 'Beta', sortOrder: 1 }, { name: 'Alpha', sortOrder: 1 }) > 0, true);
  assert.equal(compareFolderDisplayOrder({ name: 'A', sortOrder: NaN }, { name: 'B', sortOrder: 0 }) > 0, true);
});

test('catalog pure functions remain separated from private or network services', () => {
  const source = readFileSync(new URL('../src/features/gallery/catalog.ts', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');
  assert.match(main, /from '\.\.\/features\/gallery\/catalog';/);
  assert.doesNotMatch(main, /function retainUnchangedCatalogRecords|function compareFolderDisplayOrder/);
  assert.match(source, /export function retainUnchangedCatalogRecords/);
  assert.match(source, /export function compareFolderDisplayOrder/);
  assert.doesNotMatch(source, /(?:fetch\(|localStorage|HavanaNative|\/api\/|setInterval|document\.)/);
});


test('nested album descendant and size selectors keep exact original BFS behavior and do not mutate', () => {
  const folders = [
    { key:'parent', parentKey:null, name:'Parent' },
    { key:'child', parentKey:'parent', name:'Child' },
    { key:'grand', parentKey:'child', name:'Grandchild' },
    { key:'other', parentKey:null, name:'Other' },
  ];
  const media = [
    { key:'a', folderKey:'parent', size:4 },
    { key:'b', folderKey:'child', size:7 },
    { key:'c', folderKey:'grand', size:9 },
    { key:'d', folderKey:'other', size:100 },
    { key:'e', folderKey:null, size:100 },
  ];
  assert.deepEqual([...getFolderDescendantKeys('parent',folders)],['child','grand']);
  assert.deepEqual(getFolderStats('parent',folders,media), {files:3,bytes:20,subfolders:2});
  assert.deepEqual(getFolderStats('missing',folders,media), {files:0,bytes:0,subfolders:0});
  assert.deepEqual(folders.map(f=>f.key),['parent','child','grand','other']);
  assert.equal(media[0].size,4);
});

test('album cover index still keeps only four newest direct and inherited covers, counts and cycle guard', () => {
  const folders=[{key:'root',parentKey:null},{key:'child',parentKey:'root'},{key:'leaf',parentKey:'child'}];
  const records=[1,2,3,4,5].map(i=>({key:'p'+i,folderKey:'leaf',size:i,uploadedAt:'2026-01-0'+i+'T12:00:00Z'}));
  const result=buildAlbumCoverIndex(folders,records);
  assert.deepEqual(result.directCovers.get('leaf').map(x=>x.key),['p5','p4','p3','p2']);
  assert.deepEqual(result.descendantCovers.get('root').map(x=>x.key),['p5','p4','p3','p2']);
  assert.deepEqual(result.descendantCovers.get('child').map(x=>x.key),['p5','p4','p3','p2']);
  assert.equal(result.directCounts.get('leaf'),5);
  assert.equal(result.childCounts.get('root'),1);
  assert.equal(result.childCounts.get('child'),1);
  const cyclic=[{key:'a',parentKey:'b'},{key:'b',parentKey:'a'}];
  const cycle=buildAlbumCoverIndex(cyclic,[{key:'q',folderKey:'a',uploadedAt:'2026-01-01T00:00:00Z'}]);
  assert.deepEqual(cycle.descendantCovers.get('b').map(x=>x.key),['q']);
  assert.equal(cycle.descendantCovers.has('a'),false);
  assert.deepEqual(records.map(x=>x.key),['p1','p2','p3','p4','p5']);
});

test('single owner for album aggregation and folder size in catalog, not App', () => {
  const app=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
  const catalog=readFileSync(new URL('../src/features/gallery/catalog.ts',import.meta.url),'utf8');
  for(const name of ['getFolderDescendantKeys','getFolderStats','buildAlbumCoverIndex']) {
    assert.match(catalog,new RegExp('export function '+name+'\\('));
    assert.doesNotMatch(app,new RegExp('function '+name+'\\('));
  }
  assert.match(app,/buildAlbumCoverIndex\\(folders, mediaItems\\)/);
  assert.doesNotMatch(catalog,/\\bfetch\\(|\\blocalStorage\\b|\\bindexedDB\\b|\\bwindow\\./);
});
