import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8');
const app = readAppImplementation();
const offlineCoordinator = read('src/features/offline/runPhotoSync.ts');
const offlineEngine = read('src/features/offline/engine.ts');
const drive = read('src/features/drive/runDriveSync.ts');
const driveTransport = read('src/features/drive/fetchSyncPage.ts');
const nativeStatus = read('src/features/media/useNativeUploadStatus.ts');

test('Offline photo sync keeps one coordinator, engine and destructive prune guard', () => {
  assert.equal((app.match(/runPhotoSync\(automatic, \{/g) ?? []).length, 1);
  assert.equal((offlineCoordinator.match(/\brunOfflinePhotoSync\(/g) ?? []).length, 1);
  assert.equal((offlineCoordinator.match(/\bpruneOfflineFiles\(/g) ?? []).length, 1);
  assert.match(offlineCoordinator, /result\.completed && result\.errors === 0 && isCurrentSyncCatalog\(\)/);
  assert.match(offlineCoordinator, /controller\.signal\.aborted/);
  assert.doesNotMatch(app, /\bpruneOfflineFiles\(/);
  assert.match(offlineEngine, /export async function runOfflinePhotoSync\(/);
});

test('Drive keeps one paginated coordinator with one fetch transport and busy guards', () => {
  assert.equal((app.match(/runDriveSync\(accountIds, automatic, \{/g) ?? []).length, 1);
  assert.equal((drive.match(/fetchDriveSyncPage\(/g) ?? []).length, 1);
  assert.match(driveTransport, /\/api\/google\/sync/);
  assert.match(drive, /driveSyncInFlightRef\.current/);
  assert.match(app, /offlineSyncActiveRef\.current \|\|/);
  assert.match(app, /nativeUploadStatus\?\.active/);
});

test('Offline reconnect aborts its own in-flight auth probe on cleanup', () => {
  const begin = app.indexOf('if (!auth?.authenticated || awaitingOnlineSession || !catalogReadOnly) return;');
  const end = app.indexOf('async function logout()', begin);
  assert.ok(begin !== -1 && end > begin);
  const effect = app.slice(begin, end);
  assert.match(effect, /activeReconnectController = controller/);
  assert.match(effect, /activeReconnectController\?\.abort\(\)/);
  assert.match(effect, /activeReconnectController = null/);
  for (const event of ["online", "focus", "pageshow"]) {
    assert.ok(effect.includes(`addEventListener('${event}', reconnect)`), 'register ' + event);
    assert.ok(effect.includes(`removeEventListener('${event}', reconnect)`), 'release ' + event);
  }
  assert.match(effect, /document\.removeEventListener\('visibilitychange', onVisible\)/);
});

test('Native status keeps original 1000ms poll and cleanup without adding a second bridge', () => {
  assert.equal((nativeStatus.match(/window\.setInterval\(readNativeStatus, 1000\)/g) ?? []).length, 1);
  assert.match(nativeStatus, /window\.clearInterval\(timer\)/);
  assert.equal((app.match(/useNativeUploadStatus\(/g) ?? []).length, 1);
  assert.doesNotMatch(app, /const readNativeStatus =/);
});

const offlineRuntime = read('src/features/offline/useOfflineRuntimeState.ts');
const offlineProfile = read('src/features/offline/OfflineProfileSection.tsx');

test('Smart Offline Sync: cold start rechecks actual local counters when catalog items arrive', () => {
  assert.match(app, /\[auth\?\.authenticated, showStorageInfo, mediaItems, catalogReadOnly, refreshOfflineOverview, onlineCatalogVerified\]/);
  assert.match(app, /window\.requestIdleCallback\(check, \{timeout: 4000\}\)/);
  assert.match(app, /if \(showStorageInfo \|\| catalogReadOnly\)/);
  assert.match(offlineRuntime, /const readId = \+\+offlineOverviewReadRef\.current/);
  assert.match(offlineRuntime, /readId !== offlineOverviewReadRef\.current/);
  assert.match(offlineRuntime, /offlineProgressFromInventory\(items, settings, inventory\)/);
  assert.match(offlineEngine, /const cachedUrls = new Set\(\(await cache\.keys\(\)\)/);
  assert.match(offlineEngine, /export function offlineProgressFromInventory\(/);
  assert.match(offlineRuntime, /offlineCopyInventoryRef = useRef/);
  assert.match(offlineRuntime, /Date\.now\(\) - offlineInventoryVerifiedAtRef\.current > 60_000/);
  assert.match(offlineProfile, /verifiedOverview = offlineStats\?\.photoCount === photoCount/);
  assert.match(offlineProfile, /thumbnailCount \?\? '—'/);
  assert.match(offlineProfile, /previewCount \?\? '—'/);
  assert.doesNotMatch(offlineProfile, /offlineStats\?\.thumbnailsReady \?\? 0/);
  assert.doesNotMatch(offlineProfile, /offlineStats\?\.previewsReady \?\? 0/);
});

test('G4/G5 keep manual sync and invalidations fresh while sharing only overlapping automatic reads',()=>{
 assert.match(offlineCoordinator,/liveItems.some\(item=>item.mimeType.startsWith\('video\/'\)\)/);
 assert.match(app,/pending.version===privateDataReadVersionRef.current\) return pending.task/);
 assert.match(app,/loadPrivateData: automatic \? loadAutomaticPrivateData : loadPrivateData/);
 assert.match(app,/fresh \? loadPrivateData\(\) : loadAutomaticPrivateData\(\)/);
 assert.match(app,/owner.pendingFresh=true;queueRefresh\(\)/);
 assert.match(app,/if \(offlineSyncActiveRef.current \|\| offlineClearTaskRef.current\) return;\s*const work/);
});

test('Drime offline photo sources prefer a verified HD preview only for missing copies; Google stays canonical',()=>{
 assert.match(offlineCoordinator,/function resolveOfflinePhotoSource/);
 assert.match(offlineCoordinator,/if\(media.storageProvider!=='drime'\)return \{url:canonical\}/);
 assert.match(offlineCoordinator,/drimeCachedSnapshotHint\(media,true\)/);
 assert.match(offlineCoordinator,/expected:\{size:media.drimeDisplayPreview.size,sha256:media.drimeDisplayPreview.sha256\},fallback:small/);
 assert.match(offlineCoordinator,/resolveOfflinePhotoSource\(item as MediaRecord,kind,canonical\)/);
 assert.match(read('src/features/offline/opfs-compress-upload-batch.ts'),/url: originalMediaContentUrl\(item\)/);
});


test('SO-A02 Android catalog confirmation precedes inventory and writer; an unknown scan clears misleading counts',()=>{
  assert.match(offlineCoordinator,/import\('\.\/native-catalog-admission'\)/);
  const confirm=read('src/features/offline/native-catalog-admission.ts');
  assert.match(confirm,/context.offlineCatalogSaveRef.current.catch/);
  assert.match(confirm,/context.offlineCatalogSaveRef.current=task.then/);
  assert.match(confirm,/hasNativePhotoCatalog\(etag\)/);
  assert.match(confirm,/hasVerifiedBootstrapCatalog\(catalog.data,catalog.etag\)/);
  assert.match(confirm,/await saveOfflineCatalog\(catalog.data,catalog.etag\?\?undefined,undefined,etag\)/);
  assert.ok(offlineCoordinator.indexOf('confirmNativeCatalog(context,liveItems,isCurrentSyncCatalog)')<offlineCoordinator.indexOf('let verifiedPreflight:'));
  assert.match(offlineRuntime,/setOfflineStats\(null\);\s*setOfflineNote\('Inventario offline no confirmado/);
});


 test('SO-A03 profile retries an unconfirmed native inventory with authenticated metadata only',()=>{
   assert.match(app,/showStorageInfo && !catalogReadOnly \? \(\) => confirmedOnlineCatalogRef.current : undefined/);
   assert.match(offlineRuntime,/inventoryPromise.catch\(async error =>/);
   assert.match(offlineRuntime,/!settings.enabled \|\| !authorized\?\.\(\)/);
   assert.match(offlineRuntime,/recoverProfileInventory\(\{liveCatalogRef,offlineCatalogSaveRef\}/);
   assert.match(offlineRuntime,/prewarmOfflineCopyInventory,error/);
   assert.doesNotMatch(offlineRuntime,/\b(fetch|runOfflinePhotoSync|pruneOfflineFiles)\(/);
 });
