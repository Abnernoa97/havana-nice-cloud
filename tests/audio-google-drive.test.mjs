import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ui = readFileSync('src/main.tsx', 'utf8');
const api = readFileSync('worker/index.ts', 'utf8');
const nativePicker = readFileSync('android/app/src/main/java/com/havananice/cloud/MainActivity.kt', 'utf8');
const nativeQueue = readFileSync('android/app/src/main/java/com/havananice/cloud/UploadStore.kt', 'utf8');
const offline = readFileSync('src/offline.ts', 'utf8');
const mime = await import('/tmp/hn-audio-support.mjs');

test('audio MIME fallback preserves original file and covers eight common formats', () => {
  const samples = {
    'demo.mp3': 'audio/mpeg',
    'concert.WAV': 'audio/wav',
    'track.m4a': 'audio/mp4',
    'set.flac': 'audio/flac',
    'voice.aac': 'audio/aac',
    'live.ogg': 'audio/ogg',
    'speech.opus': 'audio/opus',
    'master.aiff': 'audio/aiff',
  };
  for (const [file, expected] of Object.entries(samples)) {
    assert.equal(mime.resolvedUploadMimeType(file, 'application/octet-stream'), expected);
    assert.equal(mime.resolvedUploadMimeType(file, ''), expected);
    assert.equal(mime.isSupportedAudioMime(expected), true);
  }
  assert.equal(mime.resolvedUploadMimeType('photo.jpg', ''), 'application/octet-stream');
  assert.equal(mime.resolvedUploadMimeType('file.mp3', 'audio/custom'), 'audio/custom');
});

test('Android and web pickers accept audio using existing resumable upload', () => {
  assert.match(ui, /accept="image\/\*,video\/\*,audio\/\*/);
  assert.match(nativePicker, /picker\.launch\(arrayOf\("image\/\*", "video\/\*", "audio\/\*"\)\)/);
  assert.match(nativeQueue, /resolvedMimeType\(context\.contentResolver\.getType\(uri\), metadata\.first\)/);
  assert.match(ui, /resolvedUploadMimeType\(file\.name, file\.type\)/);
  assert.match(ui, /\/api\/google\/upload\/session/);
  assert.match(ui, /\/api\/google\/upload\/chunk/);
  assert.match(api, /initiateDriveUpload/);
});

test('Drive catalog sync includes audio while keeping all original sources', () => {
  assert.match(api, /file\.mimeType\.startsWith\('audio\/'\)/);
  assert.match(api, /mimeType contains 'audio\/'/);
  assert.match(ui, /\/api\/media\/.*\/content/);
});

test('audio is a native HTML5 player and never impersonates a photo', () => {
  assert.match(ui, /function AudioFileArtwork/);
  assert.match(ui, /if \(isAudio\) return <AudioFileArtwork/);
  assert.match(ui, /className="hnAudioViewer"/);
  assert.match(ui, /<audio[\s\S]*?controls[\s\S]*?preload="metadata"/);
  assert.match(ui, /downloadMediaRecords\(\[viewerMedia\]\)/);
  assert.match(ui, /selectedMedia\.mimeType\.startsWith\('audio\/'\)/);
  assert.match(ui, /trashViewerItem\.mimeType\.startsWith\('audio\/'\)/);
});

test('photos-only offline cache and AI visual worker exclude audio', () => {
  assert.match(ui, /Audio is not visual material: skip it/);
  assert.match(ui, /const canReadLocal = !isVideo && !isAudio/);
  assert.match(offline, /const photos = items\.filter\(x => x\.mimeType\.startsWith\('image\/'\)\)/);
  assert.doesNotMatch(offline, /audio\//);
});
