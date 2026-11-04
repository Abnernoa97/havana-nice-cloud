import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { retainUnchangedCatalogRecords, compareFolderDisplayOrder } from '../src/gallery-catalog-pure-test-build.mjs';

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
