import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  formatStorage,
  formatFileSize,
  formatReclaimableSpace,
  formatDuration,
  validateMediaMutationBatch,
} from '../src/media-utilities-test-build.mjs';

test('original storage, media size and duration labels stay byte-for-byte compatible', () => {
  const KiB = 1024;
  const MiB = KiB * KiB;
  const GiB = MiB * KiB;
  assert.equal(formatStorage(null), '—');
  assert.equal(formatStorage(0), '0.000 GB');
  assert.equal(formatStorage(GiB), '1.00 GB');
  assert.equal(formatStorage(GiB / 2), '0.500 GB');
  assert.equal(formatFileSize(0), '0 B');
  assert.equal(formatFileSize(KiB - 1), '1023 B');
  assert.equal(formatFileSize(KiB), '1 KB');
  assert.equal(formatFileSize(MiB), '1.0 MB');
  assert.equal(formatFileSize(GiB), '1.0 GB');
  assert.equal(formatReclaimableSpace(0), '0 B');
  assert.equal(formatReclaimableSpace(KiB), '1 KB');
  assert.equal(formatReclaimableSpace(MiB), '1.0 MB');
  assert.equal(formatReclaimableSpace(GiB), '1.00 GB');
  assert.equal(formatDuration(undefined), '');
  assert.equal(formatDuration(0), '');
  assert.equal(formatDuration(Number.NaN), '');
  assert.equal(formatDuration(65.6), '1:06');
  assert.equal(formatDuration(3600), '60:00');
});

test('server acknowledgements for trash and permanent deletion stay strict', () => {
  assert.deepEqual(
    validateMediaMutationBatch({ trashedKeys: ['a'], failed: [{ key: 'b', error: 'blocked' }] }, ['a', 'b'], 'trashedKeys'),
    { succeeded: ['a'], failed: [{ key: 'b', error: 'blocked' }] },
  );
  assert.deepEqual(
    validateMediaMutationBatch({ deletedKeys: ['a'], failed: [] }, ['a'], 'deletedKeys'),
    { succeeded: ['a'], failed: [] },
  );
  assert.deepEqual(
    validateMediaMutationBatch({ trashedKeys: ['a'], failed: [] }, ['a', 'b'], 'trashedKeys'),
    { succeeded: ['a'], failed: [{ key: 'b', error: 'unconfirmed_server_result' }] },
  );
  assert.deepEqual(
    validateMediaMutationBatch({ trashedKeys: [], failed: [{ key: 'a' }] }, ['a'], 'trashedKeys'),
    { succeeded: [], failed: [{ key: 'a', error: 'operation_failed' }] },
  );
});

test('missing, malformed, duplicate and foreign server keys never count as success', () => {
  const keys = ['a', 'b'];
  const expected = {
    succeeded: [],
    failed: keys.map((key) => ({ key, error: 'unconfirmed_server_response' })),
  };
  for (const payload of [
    null, false, 123, {}, { trashedKeys: ['a'] },
    { trashedKeys: ['a'], failed: {} },
    { trashedKeys: ['a', 'a'], failed: [] },
    { trashedKeys: ['a', 'not-ours'], failed: [] },
    { trashedKeys: ['a'], failed: [{ key: 'a' }] },
    { trashedKeys: ['a'], failed: [null] },
  ]) {
    assert.deepEqual(validateMediaMutationBatch(payload, keys, 'trashedKeys'), expected);
  }
});

test('extracted media utilities remain synchronous and have no private side effects', () => {
  const src = readFileSync(new URL('../src/features/media/utilities.ts', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /from '\.\.\/features\/media\/utilities';/);
  assert.doesNotMatch(src, /fetch\(|localStorage|sessionStorage|setInterval|HavanaNative|\/api\//);
  for (const fn of ['formatStorage', 'formatFileSize', 'formatReclaimableSpace', 'formatDuration', 'validateMediaMutationBatch']) {
    assert.match(src, new RegExp('export function ' + fn + '\\('));
    assert.doesNotMatch(app, new RegExp('function ' + fn + '\\('));
  }
});
