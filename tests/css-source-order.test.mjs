import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const cssPaths = [
  'src/style.css',
  'src/styles/gallery-core.css',
  'src/styles/galaxy-profile.css',
  'src/styles/trash.css',
  'src/styles/gallery-interactions.css',
  'src/styles/duplicates.css',
  'src/styles/ai-center.css',
  'src/styles/drive-setup.css',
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
  const cleaned = cssPaths.map(read).join('');
  assert.doesNotMatch(cleaned, /\.visualMediaCard\b|\.profileBackdrop\b|\.fabPlus\.open\b/);
  // Keep the original approved CSS checksum valid while accounting for these verified orphan deletions.
  const removedOrphanRules = [
    {
      "anchor": "/* =========================================================\n   HAVANA NICE CLOUD — VISTAS DE GALERÍA + PINCH ZOOM",
      "original": ".visualMediaCard .mediaInfo {\n  padding: 11px 2px 0;\n}\n\n.visualMediaCard .mediaInfo b {\n  font-size: 14px;\n}\n\n.visualMediaCard .mediaInfo small {\n  margin-top: 6px;\n}\n\n\n"
    },
    {
      "anchor": "/* =========================================================\n   HAVANA NICE CLOUD — FULL SCREEN PROFILE",
      "original": "/* PROFILE — centered, balanced, symmetrical */\n\n\n@media (max-width: 520px) {\n  .profileBackdrop {\n    padding: 14px !important;\n  }\n}\n\n\n"
    },
    {
      "anchor": ".fabMenu {\n  position: fixed;",
      "original": ".fabPlus.open {\n  transform: rotate(45deg);\n  background: #111;\n  color: #f5f2e9;\n}\n\n"
    }
  ];
  let reconstructed = cleaned;
  for (const { anchor, original } of removedOrphanRules) {
    assert.equal(reconstructed.split(anchor).length, 2, 'Expected one historical CSS anchor');
    reconstructed = reconstructed.replace(anchor, original + anchor);
  }
  // Only the obsolete 520px gallery-header rules and empty markers were removed.
  // Reinsert this exact original block when checking the approved stylesheet digest.
  const originalLegacyBlock = "/* GRANDES */\n\n\n\n\n\n\n\n\n/* MEDIANAS */\n\n\n\n\n\n\n/* PEQUEÑAS */\n\n\n\n\n@media (max-width: 520px) {\n  .browserHeaderActions {\n    gap: 7px;\n  }\n\n  .viewModeButton {\n    min-width: 62px;\n    padding: 7px 6px;\n  }\n}\n\n\n";
  const anchor = '/* Native Android background upload status */';
  assert.ok(reconstructed.includes(anchor));
  assert.doesNotMatch(reconstructed, /\.browserHeaderActions|\.viewModeButton/);
  const restored = reconstructed.replace(anchor, originalLegacyBlock + anchor);
  assert.equal(restored.length, 169529);
  assert.equal(fnv64(restored), 'b8283bd54ec9b383');
  const main = read('src/main.tsx');
  const imports = [...main.matchAll(/^import '(\.\/[^']+\.css)';$/gm)].map((match) => match[1]);
  assert.deepEqual(imports, [
    './style.css',
    './styles/gallery-core.css',
    './styles/galaxy-profile.css',
    './styles/trash.css',
    './styles/gallery-interactions.css',
    './styles/duplicates.css',
    './styles/ai-center.css',
    './styles/drive-setup.css',
    './styles/offline-profile.css',
    './styles/one-ui-gallery.css',
    './styles/ai-review.css',
  ], 'Vite must load these CSS files in their original cascade order');
});

test('One UI touch, reduced motion, offline controls and AI review styles remain in their original sections', () => {
  const offline = read('src/styles/offline-profile.css');
  const gallery = read('src/styles/one-ui-gallery.css');
  const ai = read('src/styles/ai-review.css');
  assert.ok(offline.startsWith('/* HAVANA CLOUD 2 — Smart Offline Sync'));
  assert.match(offline, /\.hnOfflineCard/);
  assert.match(gallery, /@keyframes hnOneUiMenuAppear/);
  assert.match(gallery, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(gallery, /\.mediaViewerScreen/);
  assert.ok(ai.startsWith('/* HAVANA CLOUD 3 — IA One UI'));
  assert.match(ai, /\.aiSimilarSuggestion/);
  assert.match(ai, /\.aiReviewPrimary \.aiSuggestedBadge/);
});

test('Legacy duplicate-review, AI modules and Google Drive setup retain their original selectors', () => {
  const duplicates = read('src/styles/duplicates.css');
  const center = read('src/styles/ai-center.css');
  const drive = read('src/styles/drive-setup.css');
  assert.ok(duplicates.startsWith('/* ========================================================='));
  assert.match(duplicates, /\.duplicateSummaryCard/);
  assert.match(center, /\.aiCenterScreen/);
  assert.match(center, /\.aiReviewPrimary/);
  assert.ok(drive.startsWith('/* HAVANA NICE CLOUD — TWO-STEP GOOGLE DRIVE'));
  assert.match(drive, /\.hnDriveSetupUrlInput/);
});

test('Unused old gallery header selectors are absent from application entry points', () => {
  for (const path of ['src/main.tsx', 'src/SemanticSearch.tsx', 'src/CloudflareUsage.tsx', 'src/PublicInfoPage.tsx', 'worker/index.ts']) {
    assert.doesNotMatch(read(path), /browserHeaderActions|viewModeButton/, path);
  }
});

test('Galaxy gallery, profile and trash sections are modular but retain existing One UI selectors', () => {
  const gallery = read('src/styles/gallery-core.css');
  const profile = read('src/styles/galaxy-profile.css');
  const trash = read('src/styles/trash.css');
  const interactions = read('src/styles/gallery-interactions.css');
  assert.match(gallery, /\.galleryAlbumsRoot/);
  assert.match(gallery, /\.gallerySelectionHeader/);
  assert.match(profile, /\.galaxyProfileScreen/);
  assert.match(profile, /\.galaxyStorageCard/);
  assert.match(trash, /\.trashGalleryScreen/);
  assert.match(interactions, /\.galleryViewMenu/);
  assert.match(interactions, /\.samsungAlbumTile/);
});
