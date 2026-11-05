import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8');
const app = read('src/app/App.tsx');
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
  assert.match(driveTransport, /\/api\/google\/auto-sync/);
  assert.match(drive, /driveSyncInFlightRef\.current/);
  assert.match(app, /offlineSyncActiveRef\.current \|\|/);
  assert.match(app, /nativeUploadStatus\?\.active/);
});

test('Offline reconnect aborts its own in-flight auth probe on cleanup', () => {
  const begin = app.indexOf('if (!auth?.authenticated || !offlineMode) return;');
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
