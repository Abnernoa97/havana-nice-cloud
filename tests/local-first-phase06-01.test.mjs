import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const start = source.indexOf('let lastVisibleCatalogRefreshAt = 0;');
const end = source.indexOf("window.addEventListener('hn-native-upload-status', handleNativeStatus);", start);
const segment = source.slice(start, end);

test('deduplicates repeated Android visible events within two seconds', () => {
  assert.ok(start >= 0 && end > start);
  assert.match(segment, /now - lastVisibleCatalogRefreshAt < 2_000/);
  assert.match(segment, /lastVisibleCatalogRefreshAt = now;/);
});

test('native status keeps refreshing on each visible event', () => {
  assert.match(segment, /if \(document\.visibilityState === 'visible'\) \{\s*readNativeStatus\(\);/);
});

test('still refreshes catalog after debounce on visible event', () => {
  assert.match(segment, /lastVisibleCatalogRefreshAt = now;\s*void loadPrivateData\(\);/);
});
