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
  assert.match(worker, /engine: 'google-drive-checksum',\s*\.\.\.buildExactDuplicateCatalogProjection\(items, enriched\)/);
  assert.match(worker, /const accessToken = await refreshGoogleAccessToken\(account\.refreshToken, env\)/);
  assert.match(worker, /const metadata = await getDriveFileMetadata\(accessToken, item\.remoteId\)/);
  assert.match(worker, /await store\.updateMedia\(updated\)/);
  assert.match(worker, /if \(!authenticated\) \{/);
  assert.doesNotMatch(pureSource, /\bfetch\(|\bindexedDB\b|\bcaches\.|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
});
