import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const source = readFileSync(new URL('../src/features/trash/prependMissingTrashItems.ts', import.meta.url), 'utf8');
const js = stripTypeScriptTypes(source, { mode: 'strip' });
const { prependMissingTrashItems } = await import(
  'data:text/javascript;base64,' + Buffer.from(js).toString('base64')
);

test('failed Trash mutations restore missing items before current list without changing references', () => {
  const a = { key: 'a', title: 'A' };
  const b = { key: 'b', title: 'B' };
  const c = { key: 'c', title: 'C' };
  const current = [b, c];
  const failed = [a, b];
  const next = prependMissingTrashItems(current, failed);
  assert.deepEqual(next, [a, b, c]);
  assert.equal(next[0], a);
  assert.equal(next[1], b);
  assert.equal(next[2], c);
  assert.deepEqual(current, [b, c], 'original list must not be mutated');
  assert.deepEqual(failed, [a, b], 'original failure list must not be mutated');
});

test('repeated rollback does not duplicate existing keys and handles empty sets', () => {
  const a = { key: 'a' }, b = { key: 'b' };
  assert.deepEqual(prependMissingTrashItems([], [a, b]), [a, b]);
  const once = prependMissingTrashItems([b], [a, b]);
  assert.deepEqual(once, [a, b]);
  assert.deepEqual(prependMissingTrashItems(once, [a]), [a, b]);
  assert.deepEqual(prependMissingTrashItems(once, []), [a, b]);
});

test('single pure Trash owner is used by BOTH restore and permanent-delete rollback paths', () => {
  const main = readAppImplementation();
  assert.match(main, /from '\.\.\/features\/trash\/prependMissingTrashItems'/);
  assert.equal((main.match(/setTrashItems\(\(current\) => prependMissingTrashItems\(current, failedOriginals\)\)/g) || []).length, 2);
  assert.equal((main.match(/const failedOriginals = originals\.filter\(\(item\) => failedKeys\.has\(item\.key\)\)/g) || []).length, 2);
  assert.doesNotMatch(main, /\.\.\.failedOriginals\.filter\(/);
  assert.doesNotMatch(source, /\bfetch\(|\bindexedDB\b|\bcaches\.|\blocalStorage\b|\bsetTimeout\(/);
});
