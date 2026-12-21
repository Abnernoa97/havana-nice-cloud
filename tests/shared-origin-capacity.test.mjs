import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const src = read('src/services/offline-origin-capacity.ts');
const mod = await import('data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(src, { mode: 'strip' })).toString('base64'));
const { evaluateOriginCapacity, SHARED_ORIGIN_RESERVE_BYTES } = mod;
const MiB = 1024 ** 2;

test('one shared browser origin capacity protects both photo Cache and OPFS video', () => {
  assert.equal(SHARED_ORIGIN_RESERVE_BYTES, 256 * MiB);
  const estimate = { usage: 640 * MiB, quota: 1024 * MiB };
  assert.deepEqual(evaluateOriginCapacity(128 * MiB, estimate), {
    allowed: true, reason: 'ready', remainingBytes: 128 * MiB,
  });
  assert.deepEqual(evaluateOriginCapacity(129 * MiB, estimate), {
    allowed: false, reason: 'origin-quota', remainingBytes: 128 * MiB,
  });
  assert.equal(evaluateOriginCapacity(0, estimate).allowed, true);
  assert.equal(evaluateOriginCapacity(1, {usage: 900 * MiB, quota: 1024 * MiB}).allowed, false);
});

test('no double-counting of local videos/photos and safe behavior with invalid quota', () => {
  assert.equal(evaluateOriginCapacity(5, {usage: 200, quota: 500}).allowed, false);
  assert.equal(evaluateOriginCapacity(100, {usage: 50, quota: 600 * MiB}).allowed, true);
  for (const bad of [{}, {usage: 0}, {usage: 500, quota: 400},
                     {usage: NaN, quota: 400}, {usage: 0, quota: Infinity}]) {
    assert.equal(evaluateOriginCapacity(1, bad).reason, 'quota-unavailable');
  }
  assert.equal(evaluateOriginCapacity(-1, {usage: 0, quota: 1024}).reason, 'invalid-size');
  assert.equal(evaluateOriginCapacity(0.5, {usage: 0, quota: 1024}).reason, 'invalid-size');
  assert.doesNotMatch(src, /fetch\(|caches\.open|\.delete\(|getDirectory\(/);
});

test('Smart Offline Sync and video OPFS import the shared non-destructive origin reserve', () => {
  const photos = read('src/features/offline/engine.ts');
  const videos = read('src/features/offline/opfs-video-local.ts');
  for (const source of [photos, videos]) {
    assert.match(source, /import\s*\{[^}]*\bgetOriginWriteCapacity\b[^}]*\}\s*from '\.\.\/\.\.\/services\/offline-origin-capacity'/);
    assert.match(source, /getOriginWriteCapacity\(/);
  }
  assert.match(photos, /settings\.maxBytes/, 'the existing photo-only selectable limit is preserved');
  assert.doesNotMatch(videos, /getRecord\(|caches\.delete\(|clearOfflinePhotoCopies\(/);
  assert.match(videos, /getDirectoryHandle\(DIR, \{ create: true \}\)/);
});
