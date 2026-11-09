import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const policy = read('worker/bootstrap-catalog.ts');
const code = stripTypeScriptTypes(policy, { mode: 'strip' });
const { classifyBootstrapStorageFailure, buildBootstrapCatalogIntegrity } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
);

test('bootstrap error policy preserves all historical safe public categories', () => {
  const cases = [
    [new Error('free tier daily storage quota reached'), 'daily_quota'],
    [new Error('row.read.limit exceeded'), 'daily_quota'],
    [new Error('row.write.limit exceeded'), 'daily_quota'],
    [new Error('too many rows'), 'daily_quota'],
    [new Error('database or disk is full'), 'storage_full'],
    [new Error('SQLITE_FULL'), 'storage_full'],
    [new Error('too many concurrent reads; back off'), 'overloaded'],
    [{ overloaded: true }, 'overloaded'],
    [{ cause: new Error('daily quota') }, 'daily_quota'],
    [new Error('unclassified I/O failure'), 'storage_error'],
    [null, 'storage_error'],
    [undefined, 'storage_error'],
  ];
  for (const [input, expected] of cases) {
    assert.equal(classifyBootstrapStorageFailure(input), expected);
  }
});

test('quota precedence remains higher than overloaded and no internal error text escapes', () => {
  const secret = 'TOKEN_NEVER_RETURN_THIS';
  const error = Object.assign(new Error('quota exceeded ' + secret), {
    overloaded: true, cause: new Error('database or disk is full'),
  });
  assert.equal(classifyBootstrapStorageFailure(error), 'daily_quota');
  assert.equal(classifyBootstrapStorageFailure(new Error('database or disk is full ' + secret)), 'storage_full');
  assert.equal(classifyBootstrapStorageFailure({ overloaded: 1 }), 'overloaded');
  assert.ok(!classifyBootstrapStorageFailure(error).includes(secret));
});

test('catalog attestation retains exact etag slicing and item counts', () => {
  const etag = '"hn-catalog-rev-123"';
  const counts = Object.freeze({ accounts: 3, folders: 62, items: 3302 });
  const result = buildBootstrapCatalogIntegrity(etag, counts);
  assert.deepEqual(result, {
    consistent: true, revision: 'rev-123', accounts: 3, folders: 62, items: 3302,
  });
  assert.equal(Object.isFrozen(counts), true);
  assert.equal(buildBootstrapCatalogIntegrity('', { accounts: 0, folders: 0, items: 0 }).consistent, true);
});

test('worker retains auth, Drive and Durable Object ownership; pure policy has no I/O', () => {
  const worker = read('worker/index.ts');
  const sw = read('public/sw.js');
  const src = read('scripts/production-separation-audit.mjs');
  assert.match(worker, /if \(!authenticated\) \{/);
  assert.match(worker, /const revision = await store\.getCatalogRevision\(\)/);
  assert.match(worker, /if \(await store\.getCatalogRevision\(\) !== revision\)/);
  assert.match(worker, /await store\.listGoogleAccounts\(\)/);
  assert.match(worker, /await store\.listFolders\(\)/);
  assert.match(worker, /await store\.listMedia\(\)/);
  assert.match(worker, /classifyBootstrapStorageFailure\(error\)/);
  assert.match(worker, /buildBootstrapCatalogIntegrity\(etag,/);
  assert.match(worker, /clientHasCurrentCatalogVersion\(request\.headers, etag\)/);
  assert.match(sw, /const PHOTOS = 'hn-cloud-private-photos-v1'/);
  assert.doesNotMatch(policy, /fetch\(|\bindexedDB\b|\bcaches\.|getByName\(|\.storage\.|\.put\(|\.delete\(|localStorage/);
  assert.match(src, /"worker\/bootstrap-catalog\.ts":/);
});
