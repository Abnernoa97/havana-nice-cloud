import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (path) => readFileSync(path, 'utf8');
const scheduler = read('android/app/src/main/java/com/havananice/cloud/UploadScheduler.kt');
const store = read('android/app/src/main/java/com/havananice/cloud/UploadStore.kt');
const worker = read('android/app/src/main/java/com/havananice/cloud/UploadWorker.kt');
const bridge = read('android/app/src/main/java/com/havananice/cloud/NativeUploadBridge.kt');
const activity = read('android/app/src/main/java/com/havananice/cloud/MainActivity.kt');
const web = read('src/main.tsx');
const manifest = read('android/app/src/main/AndroidManifest.xml');

test('real WorkManager states distinguish running, enqueued and stopped queue', () => {
  assert.match(scheduler, /getWorkInfosForUniqueWorkLiveData/);
  for (const kind of ['RUNNING', 'ENQUEUED', 'BLOCKED', 'FAILED', 'CANCELLED']) {
    assert.ok(scheduler.includes('WorkInfo.State.' + kind), 'missing state: ' + kind);
  }
  assert.match(scheduler, /lastProgressAt/);
  assert.match(bridge, /UploadScheduler\.status\(activity\)/);
  assert.match(activity, /UploadScheduler\.observe\(this, this\)/);
  assert.match(scheduler, /data\.put\("transferring", pending && state == "RUNNING"\)/);
});

test('original resumable queue and Google-confirmed bytes are preserved', () => {
  assert.match(scheduler, /ExistingWorkPolicy\.KEEP/);
  assert.match(scheduler, /ExistingWorkPolicy\.APPEND_OR_REPLACE/);
  assert.match(worker, /queryResumeStatus\(item, sessionUrl\)/);
  assert.match(worker, /status\.committedBytes/);
  assert.match(worker, /item\.remoteId/);
  assert.match(worker, /persistCompletedFile/);
  assert.match(worker, /registerMedia\(item, cookie\)/);
  assert.match(store, /readAll\(context\)\.filter \{ it\.state != "DONE" \}/);
  assert.doesNotMatch(scheduler, /cancelUniqueWork/);
  assert.doesNotMatch(worker, /cancelAllWork/);
});

test('foreground startup errors can retry without swallowing Android cancellation', () => {
  assert.match(worker, /try \{\s*\/\/ A foreground-service start can fail/);
  assert.match(worker, /setForeground\(createForegroundInfo\(\)\)/);
  assert.match(worker, /if \(error is CancellationException\) throw error/);
  assert.match(worker, /Result\.retry\(\)/);
  assert.match(manifest, /FOREGROUND_SERVICE_DATA_SYNC/);
});

test('queue persistence is throttled but all confirmed chunks persist', () => {
  assert.match(worker, /lastPersistedBytes/);
  assert.match(worker, /now - lastPersistedAt >= 1200L/);
  assert.match(worker, /now - lastNotification >= 1200L/);
  assert.match(worker, /uploadedBytes = offset/);
  assert.match(store, /LAST_PROGRESS_AT/);
});

test('gallery avoids stale active labels and reopening-induced catalog reload', () => {
  assert.match(web, /workerState\?: string/);
  assert.match(web, /stalled\?: boolean/);
  assert.match(web, /old\.workerState === status\.workerState/);
  assert.match(web, /previous !== null\s*&& status\.current > previous\.current/);
  assert.match(web, /if \(batchJustCompleted\)/);
  assert.doesNotMatch(web, /if \(advancedToNextFile \|\| batchJustCompleted\)/);
});
