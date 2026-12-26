import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canSkipPreparedAutoPhotoSync } from '../src/offline-sync-guard-test-build.mjs';

// No private photos, actual browser cache, network, Google Drive or SQL.
// The canonical offlineProgressFromInventory validator is unchanged. These
// cases model physically verified receipt/version + Cache Storage counters.
const full = Object.freeze({
  enabled: true, photoCount: 3200, thumbnailsReady: 3200,
  previewsReady: 3200, storedBytes: 480_000_000,
  maxBytes: 2 * 1024 ** 3, lastSyncedAt: '2026-11-03T20:00:00.000Z',
});
const cases = [
  ['all local thumbnails + previews current with completed cleanup', {}, true],
  ['unfinalized previous sync has no stamp', {lastSyncedAt:null}, false],
  ['legacy settings lack the completion stamp', {lastSyncedAt:undefined}, false],
  ['corrupt completion stamp never authorizes skipping', {lastSyncedAt:'not-a-timestamp'}, false],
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
const main=readAppImplementation();
const entry=main.indexOf('async function synchronizeOfflinePhotos(automatic = false, nativeVideoOnly = false)');
const exit=main.indexOf('function queueOfflinePhotoSync(automatic = false, nativeVideoOnly = false)',entry);
assert(entry!==-1 && exit>entry,'the original Smart Offline Sync entrypoint must remain');
const flow=readFileSync('src/features/offline/runPhotoSync.ts','utf8');
assert(main.slice(entry,exit).includes('runPhotoSync(automatic, {'), 'original App entry delegates to Offline owner');
assert(flow.includes('const liveItems = await loadPrivateData();'), 'remote authoritative catalog must be checked first');
assert(flow.indexOf('const liveItems = await loadPrivateData();') <
  flow.indexOf('offlineProgressFromInventory(liveItems, settings, inventory)'),
  'no local cache shortcut before server validation');
assert(flow.includes('if (automatic) {'), 'manual sync must NEVER be skipped');
assert(main.includes('function queueOfflinePhotoSync(automatic = false, nativeVideoOnly = false)'), 'ordinary/manual caller defaults to established photo preparation');
const videoOnly=flow.slice(flow.indexOf('if(context.nativeVideoOnly) {'),flow.indexOf('let verifiedPreflight'));
assert.match(videoOnly,/if\(!controller.signal.aborted && privateDataReadVersionRef.current===syncCatalogVersion\)\s*await syncVideoCopies\?\.\(controller.signal\);\s*return;/);
assert.doesNotMatch(videoOnly,/runOfflinePhotoSync|pruneOfflineFiles|readOfflineCopyInventory/);
assert(flow.indexOf('const liveItems = await loadPrivateData();')<flow.indexOf('if(context.nativeVideoOnly) {'),'native-only pass still requires authenticated catalog');
assert(flow.includes('catch { verifiedPreflight = undefined; }'),
  'unreadable preflight must fall back to an independent physical writer scan');
assert(flow.includes('readOfflineCopyInventory()'),
  'only the canonical receipt and cache-key scanner is allowed');
assert(flow.includes('if (controller.signal.aborted) return;'),
  'cancelled work must not skip or start more synchronization');
assert(flow.includes("recordDiagnosticAction('offlineAutoSyncSkippedReady')"),
  'record anonymous local skip without network telemetry');
assert(flow.includes('const result = await runOfflinePhotoSync(liveItems, setOfflineSyncDetail, controller.signal, verifiedPreflight,'),
  'one original engine still downloads missing/stale copies after guarded preflight');
const engine=readFileSync('src/features/offline/engine.ts','utf8');
const run=engine.slice(engine.indexOf('export async function runOfflinePhotoSync('),
  engine.indexOf('export async function clearOfflinePhotoCopies('));
assert(run.includes('lastSyncedAt: null'), 'new sync attempt must invalidate old completion stamp');
assert(run.indexOf('lastSyncedAt: null') > run.indexOf('if (planOfflineReconciliation(photos, [...entries.values()]).hold)'),
  'a rejected empty catalog must preserve the last completed sync timestamp');
assert(run.indexOf('lastSyncedAt: null') < run.lastIndexOf('for (const task of tasks) {'),
  'revoke old completion before a valid new photo download loop starts');
assert(run.includes('if (signal.aborted) return { completed: false, errors: 0 };'),
  'an already cancelled attempt cannot clear the prior completion');
assert(!run.includes("lastSyncedAt: new Date().toISOString()"),
  'download pass may never declare cleanup completed');
const finalizer=engine.slice(engine.indexOf('export async function pruneOfflineFiles('),
  engine.indexOf('export async function removeConfirmedDeletedOfflineCopies('));
assert(finalizer.indexOf('await removePlannedOfflineReceipts(') <
  finalizer.indexOf('lastSyncedAt: new Date().toISOString()'),
  'timestamp only after existing canonical cleanup');

assert(flow.includes('const finalized = result.completed && result.errors === 0 && isCurrentSyncCatalog()'),
  'cleanup must require fully downloaded media and an authoritative catalog');
assert(flow.includes('await pruneOfflineFiles(liveItems, isCurrentSyncCatalog)'),
  'the existing cleanup now verifies catalog freshness and commits completion');
assert(flow.includes('privateDataReadVersionRef.current === syncCatalogVersion'),
  'a superseded server catalog must not authorize cleanup');
assert(!flow.includes('await pruneOfflineFiles(liveItems);'),
  'obsolete unguarded cleanup path must be removed');
const diag=readFileSync('src/services/cloud-diagnostics.ts','utf8');
assert(diag.includes('"offlineAutoSyncSkippedReady"'),'runtime counter must remain registered');
const diagPanel=readFileSync('src/features/profile/UnifiedCloudDiagnostics.tsx','utf8');
assert(diagPanel.includes("offlineAutoSyncSkippedReady: 'Revisiones automáticas de fotos ya preparadas evitadas'"),'lazy monitor must retain the existing label');
const guard=readFileSync('src/features/offline/guard.ts','utf8');
assert(!/fetch\s*\(|caches\.delete|cache\.put|indexedDB|googleStore|ctx\.storage/.test(guard),
  'ready guard must not access remote or mutable storage');
console.log('PASS Local First 05.1: 15 synthetic scenarios, authorization-before-gate, auto-only, fallback to unchanged sync, local telemetry and no I/O.');
