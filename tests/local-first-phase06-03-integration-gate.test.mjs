import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const gallery = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const helper = readFileSync(new URL('../src/catalog-request-coalescer.ts', import.meta.url), 'utf8');

test('experimental coalescer remains disconnected until invalidation audit is complete', () => {
  assert.doesNotMatch(gallery, /from ['"]\.\/catalog-request-coalescer['"]/);
});

test('existing gallery rejects catalog data from obsolete local read versions', () => {
  assert.match(gallery, /const readVersion = \+\+privateDataReadVersionRef\.current;/);
  assert.match(gallery, /readVersion === privateDataReadVersionRef\.current/);
});

test('shared requests remain invalidatable and responses are cloned', () => {
  assert.match(helper, /invalidate\(\): void/);
  assert.match(helper, /return response\.clone\(\)/);
  assert.match(helper, /throw new Error\('catalog_request_invalidated'\)/);
});
