import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolvedUploadMimeType, isSupportedAudioMime } from '../src/audio-support-test-build.mjs';

const read = (file) => readFileSync(file, 'utf8');
const pwa = read('src/main.tsx');
const worker = read('worker/index.ts');
const scheduler = read('android/app/src/main/java/com/havananice/cloud/UploadScheduler.kt');
const bridge = read('android/app/src/main/java/com/havananice/cloud/NativeUploadBridge.kt');
const native = read('android/app/src/main/java/com/havananice/cloud/MainActivity.kt');
const store = read('android/app/src/main/java/com/havananice/cloud/UploadStore.kt');
const uploader = read('android/app/src/main/java/com/havananice/cloud/UploadWorker.kt');
const build = read('android/app/build.gradle');

test('audio MIME is inferred only for recognized extensions; original bytes unchanged', () => {
  const formats = { 'demo.mp3':'audio/mpeg','concert.WAV':'audio/wav','track.m4a':'audio/mp4','live.aac':'audio/aac','set.flac':'audio/flac','mix.ogg':'audio/ogg','voice.opus':'audio/opus','master.aiff':'audio/aiff' };
  for (const [name, type] of Object.entries(formats)) {
    assert.equal(resolvedUploadMimeType(name, 'application/octet-stream'), type);
    assert.equal(resolvedUploadMimeType(name, ''), type);
    assert.equal(isSupportedAudioMime(type), true);
  }
  assert.equal(resolvedUploadMimeType('camera.jpg', ''), 'application/octet-stream');
  assert.equal(resolvedUploadMimeType('track.mp3','audio/custom'), 'audio/custom');
});

test('single gallery dispatch isolates existing photo/offline thumbnail implementation', () => {
  assert.match(pwa, /function PhotoVideoThumbnail\(/);
  assert.match(pwa, /function GalleryThumbnail\(props:/);
  assert.match(pwa, /if \(props\.item\.mimeType\.startsWith\('audio\/'\)\) return <AudioFileArtwork/);
  assert.match(pwa, /const canReadLocal = !isVideo && !item\.trashedAt/);
  assert.doesNotMatch(pwa, /const canReadLocal = !isVideo && !isAudio/);
  assert.match(pwa, /<PhotoVideoThumbnail \{\.\.\.props\} \/>/);
  assert.match(pwa, /function cloneFolderDragCover\(/);
});

test('audio is available from Google Drive without rewriting photo storage', () => {
  assert.match(worker, /file\.mimeType\.startsWith\('audio\/'\)/);
  assert.match(worker, /mimeType contains 'audio\/'/);
  assert.match(pwa, /resolvedUploadMimeType\(file\.name, file\.type\)/);
  assert.match(pwa, /accept="image\/\*,video\/\*,audio\/\*/);
  assert.match(native, /picker\.launch\(arrayOf\("image\/\*", "video\/\*", "audio\/\*"\)\)/);
  assert.match(store, /resolvedMimeType\(context\.contentResolver\.getType\(uri\), metadata\.first\)/);
});

test('audio player, details and trash have controls without photo thumbnail request', () => {
  assert.match(pwa, /className="hnAudioViewer"/);
  assert.match(pwa, /<audio key=\{item\.key\} src=/);
  assert.match(pwa, /selectedMedia\.mimeType\.startsWith\('audio\/'\)/);
  assert.match(pwa, /trashViewerItem\.mimeType\.startsWith\('audio\/'\)/);
  assert.match(pwa, /if \(!item\.mimeType\.startsWith\('audio\/'\)\) addCover/);
});

test('WorkManager status is observable and original unique scheduling retained', () => {
  assert.match(scheduler, /getWorkInfosForUniqueWorkLiveData/);
  for (const k of ['RUNNING','ENQUEUED','BLOCKED','FAILED','CANCELLED']) assert.match(scheduler, new RegExp('WorkInfo.State.'+k));
  assert.match(scheduler, /ExistingWorkPolicy\.KEEP/);
  assert.match(scheduler, /ExistingWorkPolicy\.APPEND_OR_REPLACE/);
  assert.match(scheduler, /data\.put\("transferring", pending && state == "RUNNING"\)/);
  assert.match(native, /UploadScheduler\.observe\(this, this\)/);
  assert.match(bridge, /UploadScheduler\.status\(activity\)/);
  assert.match(store, /lastProgressAt/);
});

test('native upload retries safely without replaying completed bytes', () => {
  assert.match(uploader, /if \(error is CancellationException\) throw error/);
  assert.match(uploader, /queryResumeStatus\(item, sessionUrl\)/);
  assert.match(uploader, /status\.committedBytes/);
  assert.match(uploader, /persistCompletedFile/);
  assert.match(uploader, /now - lastPersistedAt >= 1200L/);
  assert.match(uploader, /now - lastNotification >= 1200L/);
  assert.match(uploader, /Result\.retry\(\)/);
  assert.match(store, /private const val PREFS = "hn_cloud_native_uploads"/);
  assert.match(pwa, /workerState\?: string/);
  assert.match(build, /versionCode 17/);
  assert.match(build, /versionName '1\.1\.15'/);
});
