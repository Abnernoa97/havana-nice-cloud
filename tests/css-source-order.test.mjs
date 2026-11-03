import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const cssPaths = [
  'src/style.css',
  'src/styles/offline-profile.css',
  'src/styles/one-ui-gallery.css',
  'src/styles/ai-review.css',
];

function fnv64(source) {
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < source.length; index++) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(source.charCodeAt(index))) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

test('CSS extraction preserves the complete original stylesheet unchanged, in order', () => {
  const reconstructed = cssPaths.map(read).join('');
  assert.equal(reconstructed.length, 169529);
  assert.equal(fnv64(reconstructed), 'b8283bd54ec9b383');
  const main = read('src/main.tsx');
  const imports = [...main.matchAll(/^import '(\.\/[^']+\.css)';$/gm)].map((match) => match[1]);
  assert.deepEqual(imports, [
    './style.css',
    './styles/offline-profile.css',
    './styles/one-ui-gallery.css',
    './styles/ai-review.css',
  ], 'Vite must load these CSS files in their original cascade order');
});

test('One UI touch, reduced motion, offline controls and AI review styles remain in their original sections', () => {
  const offline = read(cssPaths[1]);
  const gallery = read(cssPaths[2]);
  const ai = read(cssPaths[3]);
  assert.ok(offline.startsWith('/* HAVANA CLOUD 2 — Smart Offline Sync'));
  assert.match(offline, /\.hnOfflineCard/);
  assert.match(gallery, /@keyframes hnOneUiMenuAppear/);
  assert.match(gallery, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(gallery, /\.mediaViewerScreen/);
  assert.ok(ai.startsWith('/* HAVANA CLOUD 3 — IA One UI'));
  assert.match(ai, /\.aiSimilarSuggestion/);
  assert.match(ai, /\.aiReviewPrimary \.aiSuggestedBadge/);
});
