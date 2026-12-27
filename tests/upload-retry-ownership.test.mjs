import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const source = readFileSync(new URL('../src/features/media/uploadRetryDelay.ts', import.meta.url), 'utf8');
const app = readAppImplementation();
const batch = readFileSync(new URL('../src/features/media/runWebUploadBatch.ts', import.meta.url), 'utf8');
const { uploadRetryDelayMs } = await import(
  'data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(source, { mode: 'strip' })).toString('base64')
);

test('one unchanged retry delay sequence is shared by chunk upload and registration', () => {
  assert.deepEqual([0,1,2,3].map(uploadRetryDelayMs), [500,1000,1500,2000]);
  assert.equal((batch.match(/uploadRetryDelayMs\(attempt\)/g) || []).length, 2);
  assert.doesNotMatch(batch, /500 \* \(attempt \+ 1\)/);
  assert.match(batch, /from '\.\/uploadRetryDelay'/);
  assert.match(app, /await import\('\.\.\/features\/media\/runWebUploadBatch'\)/);
});

test('the pure retry calculation leaves upload concurrency and IO in the single media batch module', () => {
  assert.equal((batch.match(/for \(let attempt = 0; attempt < 4; attempt \+= 1\)/g) || []).length, 2);
  assert.match(batch, /fetch\('\/api\/google\/upload\/chunk'/);
  assert.match(batch, /fetch\('\/api\/media\/register'/);
  assert.doesNotMatch(source, /fetch\(|setTimeout\(|indexedDB|localStorage|\bcaches\./);
  assert.doesNotMatch(batch, /\bindexedDB\b|\blocalStorage\b|\bcaches\./);
  assert.doesNotMatch(app, /fetch\('\/api\/google\/upload\/(?:session|chunk)'/);
});
