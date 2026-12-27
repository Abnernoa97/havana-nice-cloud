import { readAppImplementation } from './helpers/app-source.mjs';
import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('src/features/audio/mp3-playback.ts');
const {
  audioPlaybackUrl, describeAudioPlaybackFailure,
} = await import('data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(source, {mode:'strip'})).toString('base64'));

test('one same-origin encoded playback path per AUDIO record, never Drive URL', () => {
  assert.equal(audioPlaybackUrl('test-key'), '/api/audio/test-key/content');
  assert.equal(audioPlaybackUrl('a/b c'), '/api/audio/a%2Fb%20c/content');
  assert.equal(audioPlaybackUrl('áudio#1'), '/api/audio/%C3%A1udio%231/content');
  assert.doesNotMatch(source, /https?:\/\/|googleapis\.com|accessToken|refreshToken|localStorage|indexedDB/);
});

test('native HTML audio error codes display actionable messages without exposing secrets', () => {
  assert.match(describeAudioPlaybackFailure(2), /conexión/);
  assert.match(describeAudioPlaybackFailure(3), /decodificar/);
  assert.match(describeAudioPlaybackFailure(4), /dispositivo/);
  assert.match(describeAudioPlaybackFailure(1), /Intenta/);
  assert.match(describeAudioPlaybackFailure(null), /Intenta/);
});

test('AUDIO owns one player, uses direct user gesture, pause, and native seeking controls', () => {
  const ui = read('src/features/audio/AudioLibraryScreen.tsx');
  assert.equal((ui.match(/<audio\s/g) || []).length, 1, 'only one HTML5 audio element');
  assert.match(ui, /const audioRef = useRef<HTMLAudioElement>\(null\)/);
  assert.match(ui, /const playItem = \(item: AudioItem\) => \{/);
  assert.match(ui, /player\.src = audioPlaybackUrl\(item\.key\)/);
  assert.match(ui, /player\.pause\(\)/);
  assert.match(ui, /player\.load\(\)/);
  assert.match(ui, /void player\.play\(\)\.catch/);
  assert.match(ui, /if \(audioDrag\.consumeSuppressedClick\(item\.key\)\) return/);
  assert.match(ui, /else playItem\(item\)/);
  assert.match(ui, /\bcontrols\s+preload="none"/);
  assert.match(ui, /audioRef\.current\?\.pause\(\); onBack\(\)/);
  assert.match(ui, /onEnded=\{\(\) => setPlaying\(false\)\}/);
  assert.doesNotMatch(ui, /setInterval|requestAnimationFrame|\.download\b|localStorage|indexedDB|caches\./);
  const app=readAppImplementation();
  assert.match(app, /lazy\(\(\) => import\('\.\.\/features\/audio\/AudioLibraryScreen'\)\)/);
});

test('server streams authenticated MP3 by byte range, not buffered binary or gallery fallback', () => {
  const worker=readWorkerImplementation();
  const auth=worker.indexOf('if (!authenticated) {');
  const audioRoutes=read('worker/audio/routes.ts');
  const start=audioRoutes.indexOf('const audioContentMatch = url.pathname.match');
  const end=audioRoutes.lastIndexOf('    return null;');
  assert.ok(auth > 0 && worker.indexOf('await handleAudioRequest(')>auth && start>0 && end > start, 'all AUDIO reads remain behind session gate');
  const route=audioRoutes.slice(start,end);
  assert.match(worker, /async getAudio\(key: string\): Promise<AudioRecord \| null>/);
  assert.match(worker, /\`\$\{AUDIO_STORE_PREFIX\}\$\{key\}\`/);
  assert.match(route, /request\.method === 'GET'/);
  assert.match(route, /await store\.getAudio\(audioKey\)/);
  assert.match(route, /await store\.getStoredGoogleAccount\(audio\.accountId\)/);
  assert.match(route, /refreshGoogleAccessToken\(account\.refreshToken, env\)/);
  assert.match(route, /driveHeaders\.set\('range', requestedRange\)/);
  assert.match(route, /driveResponse\.status !== 200 && driveResponse\.status !== 206/);
  assert.match(route, /driveResponse\.status === 416/);
  assert.match(route, /'content-type': audioMimeType\(audio\.name\)/);
  assert.match(route, /'cache-control': 'private, no-store, no-transform'/);
  assert.match(route, /'vary': 'Cookie'/);
  assert.match(route, /'x-content-type-options': 'nosniff'/);
  assert.match(route, /projectedDriveMediaResponseHeaders\(driveResponse\.headers\)/);
  assert.match(route, /new Response\(driveResponse\.body, \{ status: driveResponse\.status, headers \}\)/);
  assert.doesNotMatch(route, /arrayBuffer\(|blob\(|caches\.default|store\.getMedia\(|store\.registerMedia\(|\bOPFS\b|ctx\.waitUntil/);
  const headers=read('public/_headers');
  assert.match(headers, /media-src 'self' blob:/);
  assert.match(headers, /frame-ancestors 'none'/);
});

test('AUDIO player CSS stays inside its namespace and does not override photo/video viewers', () => {
  const css=read('src/styles/audio/library.css');
  assert.match(css, /\.hnAudioLibraryPlayer audio/);
  assert.match(css, /\.hnAudioLibraryRecordButton/);
  assert.match(css, /\.hnAudioLibraryRecordButton:focus-visible/);
  assert.doesNotMatch(css, /(^|\n)\s*\.(?:viewer|mediaCarousel|galleryAlbumsRoot|cloudBrowser|videoPlayer)\b/);
  const native=read('android/app/src/main/java/com/havananice/cloud/app/MainActivity.kt');
  const pickers=read('android/app/src/main/java/com/havananice/cloud/app/NativeDocumentPickers.kt');
  assert.match(native,/if \(!isTrustedNativePage\(\)\) return\s+documentPickers.openNativePicker\(folderKey, folderName\)/);
  assert.match(pickers, /picker\.launch\(arrayOf\("image\/\*", "video\/\*"\)\)/);
});

test('moving an active MP3 stops its playback instead of stranding a hidden song', () => {
  const ui = read('src/features/audio/AudioLibraryScreen.tsx');
  assert.match(ui, /if \(selectedAudio\?\.key === audioKey\) \{\s*audioRef\.current\?\.pause\(\);\s*setSelectedAudio\(null\);\s*setPlaying\(false\);\s*setPlaybackError\(''\);\s*\}/);
  assert.ok(ui.indexOf('if (selectedAudio?.key === audioKey)') < ui.indexOf('await moveAudioToFolder(audioKey, destinationKey)'));
  assert.equal((ui.match(/<audio\s/g) || []).length, 1);
});
