import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('src/features/offline/opfs-video-inventory.ts');
const js = stripTypeScriptTypes(source, { mode: 'strip' });
const { buildOpfsVideoInventory, summarizeOpfsVideoInventory } = await import(
  'data:text/javascript;base64,' + Buffer.from(js).toString('base64')
);

const video = (key, name = key, size = 2_000_000) => ({
  key, name, size, mimeType: 'video/mp4', trashedAt: null,
});
const local = key => ({ sourceKey: key, syncedAt: undefined });
const remote = key => ({ sourceKey: key, name: key + '-OPFS.webm', mimeType: 'video/webm' });
const input = overrides => ({
  mediaItems: [video('vertical', 'IMG_0663.mp4'), video('horizontal', 'IMG_0663.mp4'),
    video('pending'), video('new'), video('new'), { ...video('photo'), mimeType: 'image/jpeg' },
    { ...video('trashed'), trashedAt: '2026-11-01' }, video('no-gain')],
  queue: [local('pending')], remote: [remote('vertical'), remote('horizontal')],
  skipped: [{ sourceKey: 'no-gain', originalSize: 2_000_000, quality: 'balanced',
    reason: 'no_space_saved' }], compressionQuality: 'balanced',
  playableKeys: new Set(['vertical']), ...overrides,
});

test('one canonical selector respects remote library and independent phone OPFS copies', () => {
  const state = buildOpfsVideoInventory(input());
  assert.deepEqual(state.videos.map(v => v.key),
    ['vertical', 'horizontal', 'pending', 'new', 'no-gain']);
  assert.deepEqual(state.pending.map(v => v.sourceKey), ['pending']);
  assert.deepEqual(state.missingOffline.map(v => v.sourceKey), ['horizontal']);
  assert.deepEqual(state.eligibleNext.map(v => v.key), ['new']);
  assert.deepEqual(state.skippedNow.map(v => v.key), ['no-gain']);
  assert.equal(state.unsupportedNext, 0);
});

test('no-gain skip is quality-and-source-size specific, original videos are unchanged', () => {
  const original = input();
  const copy = JSON.stringify({ mediaItems: original.mediaItems, queue: original.queue,
    remote: original.remote, skipped: original.skipped });
  const light = buildOpfsVideoInventory({ ...original, compressionQuality: 'light' });
  assert.deepEqual(light.eligibleNext.map(v => v.key), ['new', 'no-gain']);
  const changedSize = original.mediaItems.map(v =>
    v.key === 'no-gain' ? { ...v, size: v.size + 10 } : v);
  const changed = buildOpfsVideoInventory({ ...original, mediaItems: changedSize });
  assert.deepEqual(changed.eligibleNext.map(v => v.key), ['new', 'no-gain']);
  assert.equal(JSON.stringify({ mediaItems: original.mediaItems, queue: original.queue,
    remote: original.remote, skipped: original.skipped }), copy);
});

test('progress re-renders cannot recompute source catalog (React memoized selector)', () => {
  const pilot = read('src/features/offline/OfflineVideoProfilePilot.tsx');
  assert.match(pilot, /useMemo\(\s*\(\) => buildOpfsVideoInventory\(/);
  assert.match(pilot, /\[mediaItems, queue, remote, skipped, compressionQuality, playableKeys\]/);
  assert.doesNotMatch(pilot, /const videos = \[\.\.\.new Map\(/);
  assert.doesNotMatch(source, /fetch\(|navigator\.|getDirectory\(|caches\.open|\.write\(/);
});


test('secondary card reconciles distinct current source keys; no phantom compressed totals',()=>{
 const state=buildOpfsVideoInventory(input());
 assert.deepEqual(summarizeOpfsVideoInventory(state.videos,[remote('vertical'),remote('horizontal'),remote('horizontal'),remote('deleted')],state.pending),{total:5,compressed:2,pending:3,queued:1});
});
