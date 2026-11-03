import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canSkipPreparedAutoPhotoSync } from '../src/offline-sync-guard-test-build.mjs';

// No private photos, actual browser cache, network, Google Drive or SQL.
// The real offlineProgress reader is unchanged. These cases model its
// independently verified receipt/version + Cache Storage presence counters.
const full = Object.freeze({
  enabled: true, photoCount: 3200, thumbnailsReady: 3200,
  previewsReady: 3200, storedBytes: 480_000_000,
  maxBytes: 2 * 1024 ** 3,
});
const cases = [
  ['all local thumbnails + previews current', {}, true],
  ['one new photo needs both copies', {photoCount:3201}, false],
  ['one thumbnail missing or evicted', {thumbnailsReady:3199}, false],
  ['one preview missing or stale', {previewsReady:3199}, false],
  ['new version invalidates a receipt', {previewsReady:3198}, false],
  ['opt-in disabled', {enabled:false}, false],
  ['storage limit below prepared bytes', {maxBytes:400_000_000}, false],
  ['zero-photo catalog still follows existing cleanup path', {photoCount:0,thumbnailsReady:0,previewsReady:0}, false],
  ['invalid progress missing photo count', {photoCount:NaN}, false],
  ['malformed cache counter', {thumbnailsReady:Infinity}, false],
  ['negative count', {previewsReady:-1}, false],
  ['unknown quota', {maxBytes:NaN}, false],
];
for (const [label, update, expected] of cases) {
  assert.equal(canSkipPreparedAutoPhotoSync({...full,...update}),expected,label);
}

// Keep the safety-critical ordering visible in the integration point.
const main=readFileSync('src/main.tsx','utf8');
const entry=main.indexOf('async function synchronizeOfflinePhotos(automatic = false)');
const exit=main.indexOf('function queueOfflinePhotoSync(automatic = false)',entry);
assert(entry!==-1 && exit>entry,'the original Smart Offline Sync entrypoint must remain');
const flow=main.slice(entry,exit);
assert(flow.includes('const liveItems = await loadPrivateData();'), 'remote authoritative catalog must be checked first');
assert(flow.indexOf('const liveItems = await loadPrivateData();') <
  flow.indexOf('const currentLocal = await offlineProgress(liveItems)'),
  'no local cache shortcut before server validation');
assert(flow.includes('if (automatic) {'), 'manual sync must NEVER be skipped');
assert(flow.includes('const currentLocal = await offlineProgress(liveItems).catch(() => null);'),
  'local index unreadable must fall back to the original sync path');
assert(flow.includes('if (controller.signal.aborted) return;'),
  'cancelled work must not skip or start more synchronization');
assert(flow.includes("recordDiagnosticAction('offlineAutoSyncSkippedReady')"),
  'record anonymous local skip without network telemetry');
assert(flow.includes('const result = await runOfflinePhotoSync(liveItems, setOfflineSyncDetail, controller.signal);'),
  'original engine must remain available for missing/stale copies');
assert(flow.includes('const finalized = result.completed && result.errors === 0 && isCurrentSyncCatalog()'),
  'cleanup must require fully downloaded media and an authoritative catalog');
assert(flow.includes('await pruneOfflineFiles(liveItems, isCurrentSyncCatalog)'),
  'the existing cleanup now verifies catalog freshness and commits completion');
assert(flow.includes('privateDataReadVersionRef.current === syncCatalogVersion'),
  'a superseded server catalog must not authorize cleanup');
assert(!flow.includes('await pruneOfflineFiles(liveItems);'),
  'obsolete unguarded cleanup path must be removed');
const diag=readFileSync('src/cloud-diagnostics.ts','utf8');
assert(diag.includes("offlineAutoSyncSkippedReady: 'Revisiones automáticas de fotos ya preparadas evitadas'"));
const guard=readFileSync('src/offline-sync-guard.ts','utf8');
assert(!/fetch\s*\(|caches\.delete|cache\.put|indexedDB|googleStore|ctx\.storage/.test(guard),
  'ready guard must not access remote or mutable storage');
console.log('PASS Local First 05.1: 12 synthetic scenarios, authorization-before-gate, auto-only, fallback to unchanged sync, local telemetry and no I/O.');
