import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const s = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const all = [...s.matchAll(/privateDataReadVersionRef\.current \+= 1/g)];

test('catalog read invalidations include optimistic trash and confirmed trash completion', () => {
  assert.match(s, /An earlier network read must not undo new optimistic deletions\.\s*privateDataReadVersionRef\.current \+= 1;/);
  assert.match(s, /A late \/api\/bootstrap response must never resurrect a completed job\.\s*privateDataReadVersionRef\.current \+= 1;/);
});

test('catalog read invalidations include reconciliation and logout', () => {
  assert.match(s, /mediaTrashReconcileTimerRef\.current = null;\s*if \(mediaTrashJobsRef\.current !== 0\) return;\s*privateDataReadVersionRef\.current \+= 1;/);
  assert.match(s, /async function logout\(\) \{[\s\S]*?offlineAbortRef\.current\?\.abort\(\);\s*privateDataReadVersionRef\.current \+= 1;/);
});

test('snapshot of four explicit invalidation sites; review if this count changes', () => {
  assert.equal(all.length, 4);
});

test('catalog 304 and responses still use latest-read guard', () => {
  assert.match(s, /const isLatestRead = \(\) => readVersion === privateDataReadVersionRef\.current/);
  assert.match(s, /bootstrapResponse\?\.status === 304 && localCatalog/);
});
