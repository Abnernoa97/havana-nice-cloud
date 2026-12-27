import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hexHammingDistance, buildAiQualityItems, suggestSimilarReviewPhoto } from '../src/ai-review-pure-test-build.mjs';

const item = (key, name = key) => ({ key, name, mimeType: 'image/jpeg', size: 4000 });
const fp = (data = {}) => ({ size: 4000, mimeType: 'image/jpeg', analysisVersion: 2, brightness: 120, contrast: 20, sharpness: 140, ...data });

test('original Hamming distance has not changed', () => {
  assert.equal(hexHammingDistance('0f', '0f'), 0);
  assert.equal(hexHammingDistance('0f', 'ff'), 4);
  assert.equal(hexHammingDistance('0000', 'ffff'), 16);
  assert.equal(hexHammingDistance('0', '00'), 64);
});

test('quality flags retain their original conservative scoring and ranking', () => {
  const photos = [item('dark'), item('bright'), item('blur'), item('normal'), { ...item('video'), mimeType: 'video/mp4' }, item('old')];
  const fingerprints = {
    dark: fp({ brightness: 20, contrast: 11, sharpness: 70 }),
    bright: fp({ brightness: 240 }),
    blur: fp({ sharpness: 40 }),
    normal: fp(),
    video: fp({ mimeType: 'video/mp4', brightness: 5 }),
    old: fp({ analysisVersion: 1, brightness: 5 }),
  };
  const original = photos.slice();
  const result = buildAiQualityItems(photos, fingerprints);
  assert.deepEqual(result.map(x => x.item.key), ['dark', 'bright', 'blur']);
  assert.deepEqual(result[0].reasons, ['Muy oscura', 'Muy poco contraste']);
  assert.deepEqual(result[1].reasons, ['Muy clara']);
  assert.deepEqual(result[2].reasons, ['Poca definición']);
  assert.equal(result[0].score, 24);
  assert.deepEqual(photos, original);
  assert.deepEqual(buildAiQualityItems([item('not-analyzed')], {}), []);
});

test('similar review does not invent a winner with missing or mixed data', () => {
  const pair = [item('a'), item('b')];
  assert.equal(suggestSimilarReviewPhoto(pair, {}), null);
  assert.equal(suggestSimilarReviewPhoto([item('a')], { a: fp() }), null);
  assert.equal(suggestSimilarReviewPhoto([item('a'), { ...item('b'), mimeType: 'video/mp4' }], {
    a: fp(), b: fp({ mimeType: 'video/mp4' }),
  }), null);
  assert.equal(suggestSimilarReviewPhoto(pair, { a: fp(), b: fp() }), null);
  assert.equal(suggestSimilarReviewPhoto(pair, { a: fp({ size: 5 }), b: fp() }), null);
  assert.equal(suggestSimilarReviewPhoto(pair, { a: fp({ sharpness: NaN }), b: fp() }), null);
});

test('similar review recommends a photo only on clear evidence', () => {
  const pair = [item('a', 'Soft'), item('b', 'Clear')];
  assert.deepEqual(suggestSimilarReviewPhoto(pair, {
    a: fp({ brightness: 240, sharpness: 100 }), b: fp({ brightness: 120, sharpness: 150 }),
  }), { key: 'b', name: 'Clear', reason: 'Menos alertas técnicas' });
  assert.deepEqual(suggestSimilarReviewPhoto(pair, {
    a: fp({ sharpness: 100 }), b: fp({ sharpness: 150 }),
  }), { key: 'b', name: 'Clear', reason: 'Mayor definición estimada' });
  assert.equal(suggestSimilarReviewPhoto(pair, { a: fp({ sharpness: 100 }), b: fp({ sharpness: 119 }) }), null);
});

test('pure calculations never access media files, network or browser storage', () => {
  const source = readFileSync(new URL('../src/features/ai/review-pure.ts', import.meta.url), 'utf8');
  const app = readAppImplementation();
  assert.match(app, /from '\.\.\/features\/ai\/review-pure';/);
  for (const name of ['hexHammingDistance', 'buildAiQualityItems', 'suggestSimilarReviewPhoto']) {
    assert.match(source, new RegExp('export function ' + name + '(?:<[^>]*>)?\\('));
    assert.doesNotMatch(app, new RegExp('function ' + name + '\\('));
  }
  assert.doesNotMatch(source, /(?:fetch\(|localStorage|sessionStorage|HavanaNative|document\.|\/api\/|setInterval\()/);
});
