import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const app = read('src/app/App.tsx');
const image = read('src/features/ai/AiThumbnailImage.tsx');

test('four AI thumbnail surfaces reuse one exact original HTML image contract', () => {
  assert.equal((app.match(/<AiThumbnailImage mediaKey=\{item\.key\} \/>/g) || []).length, 4);
  assert.equal((app.match(/import AiThumbnailImage from/g) || []).length, 1);
  assert.match(image, /src=\{\`\/api\/media\/\$\{encodeURIComponent\(mediaKey\)\}\/thumbnail\`\}/);
  for (const part of ['alt=""', 'loading="lazy"', 'decoding="async"']) {
    assert.ok(image.includes(part), 'preserve browser image semantics: ' + part);
  }
  assert.equal((image.match(/<img\s+src=/g) || []).length, 1, 'only count real JSX image tags, not documentation');
});

test('AI media indicators and native video poster remain separate and unchanged', () => {
  assert.equal((app.match(/item\.mimeType\.startsWith\('video\/'\) && <i>▶<\/i>/g) || []).length, 3);
  assert.match(app, /className="viewerVideo viewerVideoPoster"/);
  assert.match(app, /aria-hidden="true"\s*decoding="async"\s*draggable=\{false\}/);
  assert.doesNotMatch(image, /fetch\(|caches\.|indexedDB|localStorage|setTimeout|new Worker/);
});
