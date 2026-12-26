import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const app = readAppImplementation();
const image = read('src/features/ai/AiThumbnailImage.tsx');
const aiGrid = read('src/features/ai/AiModulesPanel.tsx');
const review = read('src/features/ai/AiReviewScreen.tsx');
const carousel = read('src/features/viewer/ViewerMediaCarousel.tsx');

test('four AI thumbnail surfaces reuse one exact original HTML image contract', () => {
  assert.equal(((review+aiGrid).match(/<AiThumbnailImage mediaKey=\{item\.key\} \/>/g) || []).length, 4);
  assert.equal((app.match(/import AiThumbnailImage from/g) || []).length, 0);
  assert.equal((read('src/features/ai/AiReviewScreen.tsx').match(/import AiThumbnailImage from/g) || []).length, 1);
  assert.equal((aiGrid.match(/import AiThumbnailImage from/g) || []).length, 1);
  assert.match(image, /src=\{\`\/api\/media\/\$\{encodeURIComponent\(mediaKey\)\}\/thumbnail\`\}/);
  for (const part of ['alt=""', 'loading="lazy"', 'decoding="async"']) {
    assert.ok(image.includes(part), 'preserve browser image semantics: ' + part);
  }
  assert.equal((image.match(/<img\s+src=/g) || []).length, 1, 'only count real JSX image tags, not documentation');
});

test('AI media indicators and native video poster remain separate and unchanged', () => {
  assert.equal(((review+aiGrid).match(/item\.mimeType\.startsWith\('video\/'\) && <i>▶<\/i>/g) || []).length, 3);
  assert.match(carousel, /className="viewerVideo viewerVideoPoster"/);
  assert.match(carousel, /aria-hidden="true"\s*decoding="async"\s*draggable=\{false\}/);
  assert.doesNotMatch(image, /fetch\(|caches\.|indexedDB|localStorage|setTimeout|new Worker/);
});
