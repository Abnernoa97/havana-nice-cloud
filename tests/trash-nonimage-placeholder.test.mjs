import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
const placeholder=read('src/features/trash/TrashFilePlaceholder.tsx');
const list=read('src/features/trash/TrashMediaList.tsx');
const viewer=read('src/features/trash/TrashViewer.tsx');
const css=read('src/styles/trash/gallery-engine.css');
test('PDF and non-image Trash records render file placeholders, not a broken img',()=>{
  assert.match(placeholder,/isTrashFileWithoutImagePreview/);
  assert.match(placeholder,/pdf\$\/i\.test/);
  assert.match(list,/isFile\s*\? <TrashFilePlaceholder item=\{item\} \/>/);
  assert.match(viewer,/isTrashFileWithoutImagePreview\(item\) \? \(/);
  assert.match(viewer,/<TrashFilePlaceholder item=\{item\} viewer \/>/);
  assert.match(css,/\.trashCollection \.trashFilePlaceholder/);
  assert.match(css,/\.trashViewer \.trashFilePlaceholder\.viewer/);
});
