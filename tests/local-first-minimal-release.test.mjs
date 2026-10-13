import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const offline = readFileSync(new URL('../src/offline.ts', import.meta.url), 'utf8');
test('partial sync is never marked completed', () => assert.match(offline, /const completed = !outOfSpace && !signal\.aborted && errors === 0;/));
test('catalog read guards remain present', () => {
 assert.match(main, /readVersion === privateDataReadVersionRef\.current/);
 assert.equal((main.match(/privateDataReadVersionRef\.current \+= 1/g) ?? []).length, 8);
});
test('visibility coalescing is limited to duplicate resume events', () => assert.match(main, /now - lastVisibleCatalogRefreshAt < 2_000/));
test('experimental network coalescer is not activated', () => assert.doesNotMatch(main, /from ['"]\.\/catalog-request-coalescer['"]/));
