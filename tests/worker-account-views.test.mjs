import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('worker/account-views.ts');
const { projectPublicGoogleAccounts, projectSortedStoredGoogleAccounts } = await import(
  'data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(source, { mode: 'strip' })).toString('base64')
);
const account = (email, suffix) => ({
  id: 'account-' + suffix, email, displayName: 'Person ' + suffix,
  refreshToken: 'SECRET-' + suffix, connectedAt: '2026-10-01T00:00:00Z',
  quotaLimit: null, quotaUsage: null, driveScope: 'https://www.googleapis.com/auth/drive',
  lastSyncAt: null, customLegacyMetadata: { preserved: suffix },
});

test('public account projection strips refreshToken from all returned records', () => {
  const records = [
    account('zoe@example.test', 'z'),
    account('alice@example.test', 'a'),
    account('alice@example.test', 'a2'),
  ];
  const original=JSON.stringify(records);
  const publicRecords=projectPublicGoogleAccounts(records);
  assert.deepEqual(publicRecords.map(x=>x.id),['account-a','account-a2','account-z']);
  for(const exposed of publicRecords) {
    assert.equal(Object.hasOwn(exposed,'refreshToken'),false);
    assert.equal(JSON.stringify(exposed).includes('SECRET-'),false);
    assert.equal(exposed.driveScope,'https://www.googleapis.com/auth/drive');
    assert.ok(exposed.customLegacyMetadata,'do not drop non-token fields');
  }
  assert.notStrictEqual(publicRecords[0],records[1], 'public records are fresh copies');
  assert.equal(JSON.stringify(records),original,'original stored records are untouched');
});

test('internal stored account sorting keeps tokens and record identities without mutation', () => {
  const records=[account('z@example.test','z'),account('a@example.test','a')];
  const original=JSON.stringify(records);
  const sorted=projectSortedStoredGoogleAccounts(records);
  assert.deepEqual(sorted.map(x=>x.email),['a@example.test','z@example.test']);
  assert.strictEqual(sorted[0],records[1], 'internal projection preserves original objects');
  assert.equal(sorted[0].refreshToken,'SECRET-a');
  assert.equal(JSON.stringify(records),original);
});

test('account projections support empty and one-shot storage iterables', () => {
  assert.deepEqual(projectPublicGoogleAccounts([]),[]);
  assert.deepEqual(projectSortedStoredGoogleAccounts([]),[]);
  const first=account('first@example.test','f');
  const second=account('second@example.test','s');
  function* oneShot(){yield second;yield first;}
  assert.deepEqual(projectPublicGoogleAccounts(oneShot()).map(x=>x.id),['account-f','account-s']);
  assert.deepEqual(projectSortedStoredGoogleAccounts(oneShot()).map(x=>x.id),['account-f','account-s']);
});

test('Durable Object retains account storage reads, public redaction, and authentication boundary', () => {
  const worker=readWorkerImplementation();
  const a=worker.indexOf('  async listGoogleAccounts(');
  const b=worker.indexOf('  async getStoredGoogleAccount(',a);
  const section=worker.slice(a,b);
  assert.ok(a>0&&b>a);
  assert.equal((section.match(/this\.ctx\.storage\.list\(\{ prefix: ACCOUNT_PREFIX \}\)/g)||[]).length,2);
  assert.match(section,/return projectPublicGoogleAccounts\(records\)/);
  assert.match(section,/return projectSortedStoredGoogleAccounts\(records\)/);
  assert.doesNotMatch(section,/await this\.ctx\.storage\.(?:put|delete)\(/);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
  assert.match(source,/\{ refreshToken: _refreshToken, \.\.\.account \}/);
  assert.match(worker,/if \(!authenticated\) \{/);
});
