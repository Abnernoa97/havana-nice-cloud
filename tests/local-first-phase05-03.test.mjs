import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Regression guard for a subtle data-integrity bug: the UI must not say a
// partially failed download completed, nor stamp a false lastSyncedAt.
const source = readFileSync(new URL('../src/offline.ts', import.meta.url), 'utf8');

test('offline synchronization requires zero errors to be complete', () => {
  assert.match(source, /const completed = !outOfSpace && !signal\.aborted && errors === 0;/);
});

test('last successful synchronization timestamp is only updated on complete passes', () => {
  assert.match(source, /if \(completed\) \{\s*const fresh = await offlineSettings\(\);\s*await setRecord\('meta', \{ id: 'settings', \.\.\.fresh, lastSyncedAt:/);
});

test('existing verified copies continue to be reused on retries', () => {
  assert.match(source, /Confirmed existing entry\. No repeat Google Drive download/);
});
