import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const engine = read('src/features/offline/engine.ts');
const receiptPolicy = read('src/features/offline/receipt-policy.ts');
const owner = read('src/features/offline/useOfflineRuntimeState.ts');
const app = readAppImplementation();

test('cold-start Cache Storage key scan runs once for multiple catalog hydrations', () => {
  assert.match(owner, /const prewarmOfflineCopyInventory = useCallback/);
  assert.match(owner, /if \(offlineCopyInventoryRef\.current\) return offlineCopyInventoryRef\.current/);
  assert.match(owner, /const inventoryPromise = prewarmOfflineCopyInventory\(\)/);
  assert.match(owner, /offlineCopyInventoryRef\.current = promise/);
  assert.doesNotMatch(app, /void prewarmOfflineCopyInventory\(\)\.catch\(\(\) => undefined\)/);
  assert.match(app, /window\.requestIdleCallback\(check, \{timeout: 4000\}\)/);
  assert.match(owner, /offlineProgressFromInventory\(items, settings, inventory\)/);
  assert.match(owner, /if \(readId !== offlineOverviewReadRef\.current\) return/);
  assert.match(owner, /if \(forcePhysicalRead \|\| expired\)/);
  assert.match(owner, /offlineInventoryVerifiedAtRef\.current = Date\.now\(\)/);
  assert.match(owner, /Date\.now\(\) - offlineInventoryVerifiedAtRef\.current > 60_000/);
  assert.match(app, /\[auth\?\.authenticated, showStorageInfo, mediaItems, offlineMode, refreshOfflineOverview\]/);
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
  assert.match(receiptPolicy, /accountedOfflineReceiptBytes\(receipt, cachedUrls, baseHref\) > 0/);
});

test('actual offline writes invalidate the recent verified inventory before showing fresh numbers', () => {
  const coordinator = read('src/features/offline/runPhotoSync.ts');
  assert.match(coordinator, /await refreshOfflineOverview\(catalogForSync, true\)/);
  assert.match(app, /if \(removed\) void refreshOfflineOverview\(mediaItems, true\)/);
  assert.match(app, /clearOfflinePhotoCopies\(\)[\s\S]*?refreshOfflineOverview\(mediaItems, true\)/);
  assert.match(app, /await clearAllOfflineData\(\);\s*invalidateOfflineOverview\(\)/);
  assert.match(app, /await refreshOfflineOverview\(mediaItems, true\)/);
});

test('prewarming is read-only and yields to the online gallery first paint', () => {
  const cached = app.indexOf('if (cached && hasReadableCatalogShape(cached)) {');
  const auth = app.indexOf('setAuth({ configured: true, authenticated: true });',cached);
  assert.ok(cached > 0 && auth > cached);
  assert.doesNotMatch(app.slice(cached,auth), /prewarmOfflineCopyInventory\(\)/);
  assert.match(app, /if \(showStorageInfo \|\| offlineMode\) \{\s*check\(\)/);
  assert.match(app, /requestIdleCallback\(check, \{timeout: 4000\}\)/);
  const begin = owner.indexOf('const prewarmOfflineCopyInventory = useCallback');
  const end = owner.indexOf('const refreshOfflineOverview',begin);
  const prewarm = owner.slice(begin,end);
  assert.doesNotMatch(prewarm, /setOfflineStats\(|setOfflinePrefs\(|setAuth\(|fetch\(|localStorage|sessionStorage/);
  assert.match(prewarm, /readOfflineCopyInventory\(\)/);
  assert.match(owner, /if \(offlineCopyInventoryRef\.current === promise\)/);
});

test('automatic sync reuses one verified physical inventory for skip decision and writer', () => {
  const coordinator = read('src/features/offline/runPhotoSync.ts');
  assert.match(coordinator, /const \[settings, inventory\] = await Promise\.all\(\[/);
  assert.match(coordinator, /offlineProgressFromInventory\(liveItems, settings, inventory\)/);
  assert.match(coordinator, /runOfflinePhotoSync\(liveItems, setOfflineSyncDetail, controller\.signal, verifiedPreflight\)/);
  assert.doesNotMatch(coordinator, /offlineProgress\(liveItems\)/);
  const sync = engine.slice(engine.indexOf('export async function runOfflinePhotoSync('));
  assert.match(sync, /verifiedPreflight \? Promise\.resolve\(verifiedPreflight\.inventory\) : readOfflineCopyInventory\(\)/);
  assert.match(sync, /const entries = new Map\(inventory\.all\.map/);
  assert.match(sync, /isPreparedOfflineReceipt\(task\.item, task\.kind, receipt, cachedUrls, location\.href\)/);
});
