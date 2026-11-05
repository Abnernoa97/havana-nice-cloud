import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const engine = read('src/features/offline/engine.ts');
const owner = read('src/features/offline/useOfflineRuntimeState.ts');
const app = read('src/app/App.tsx');

test('cold-start Cache Storage key scan runs once for multiple catalog hydrations', () => {
  assert.match(owner, /if \(forcePhysicalRead \|\| !offlineCopyInventoryRef\.current \|\| expired\)/);
  assert.match(owner, /offlineCopyInventoryRef\.current = promise/);
  assert.match(owner, /offlineProgressFromInventory\(items, settings, inventory\)/);
  assert.match(owner, /if \(readId !== offlineOverviewReadRef\.current\) return/);
  assert.match(owner, /offlineInventoryVerifiedAtRef\.current = Date\.now\(\)/);
  assert.match(owner, /Date\.now\(\) - offlineInventoryVerifiedAtRef\.current > 60_000/);
  assert.match(app, /\[auth\?\.authenticated, showStorageInfo, mediaItems, refreshOfflineOverview\]/);
});
test('inventory is physically read concurrently and projections reuse the one validator', () => {
  assert.match(engine, /export async function readOfflineCopyInventory\(/);
  assert.match(engine, /const \[all, cachedUrls\] = await Promise\.all\(\[/);
  assert.match(engine, /allEntries\(\)/);
  assert.match(engine, /const cachedUrls = new Set\(\(await cache\.keys\(\)\)\.map/);
  assert.match(engine, /export function offlineProgressFromInventory\(/);
  assert.match(engine, /isPreparedOfflineReceipt\(target\.item, target\.kind, record, cachedUrls, location\.href\)/);
  assert.match(engine, /const \[settings, inventory\] = await Promise\.all\(\[/);
});
test('no new fake counters, no extra online calls or destructive actions in overview', () => {
  assert.doesNotMatch(owner, /localStorage|sessionStorage|\.put\(|\.delete\(|fetch\(/);
  assert.doesNotMatch(owner, /caches\.open\(|indexedDB\.open\(/);
  assert.match(owner, /const invalidateOfflineOverview = useCallback/);
  assert.match(owner, /offlineCopyInventoryRef\.current = null/);
  assert.match(engine, /accountedOfflineReceiptBytes\(receipt, cachedUrls, baseHref\) > 0/);
});

test('actual offline writes invalidate the recent verified inventory before showing fresh numbers', () => {
  const coordinator = read('src/features/offline/runPhotoSync.ts');
  assert.match(coordinator, /await refreshOfflineOverview\(catalogForSync, true\)/);
  assert.match(app, /if \(removed\) void refreshOfflineOverview\(mediaItems, true\)/);
  assert.match(app, /clearOfflinePhotoCopies\(\)[\s\S]*?refreshOfflineOverview\(mediaItems, true\)/);
  assert.match(app, /await clearAllOfflineData\(\);\s*invalidateOfflineOverview\(\)/);
  assert.match(app, /await refreshOfflineOverview\(mediaItems, true\)/);
});
