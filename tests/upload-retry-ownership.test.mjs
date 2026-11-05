import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const source = readFileSync(new URL('../src/features/media/uploadRetryDelay.ts', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');
const { uploadRetryDelayMs } = await import(
  'data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(source, { mode: 'strip' })).toString('base64')
);

test('one unchanged retry delay sequence is shared by chunk upload and registration', () => {
  assert.deepEqual([0,1,2,3].map(uploadRetryDelayMs), [500,1000,1500,2000]);
  assert.equal((app.match(/uploadRetryDelayMs\(attempt\)/g) || []).length, 2);
  assert.doesNotMatch(app, /500 \* \(attempt \+ 1\)/);
  assert.match(app, /from '\.\.\/features\/media\/uploadRetryDelay'/);
});

test('the pure retry calculation leaves upload concurrency and IO ownership in App', () => {
  assert.equal((app.match(/for \(let attempt = 0; attempt < 4; attempt \+= 1\)/g) || []).length, 2);
  assert.match(app, /fetch\('\/api\/google\/upload\/chunk'/);
  assert.match(app, /fetch\('\/api\/media\/register'/);
  assert.doesNotMatch(source, /fetch\(|setTimeout\(|indexedDB|localStorage|\bcaches\./);
});
