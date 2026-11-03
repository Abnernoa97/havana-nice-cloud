import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { nextFolderDragOrder, shouldPreviewFolderDrag } from '../src/folder-drag-order-test-build.mjs';

const base = ['A', 'B', 'C', 'D'];
const rect = { left: 100, top: 100, width: 100, height: 100 };
test('drag reorders before and after a populated sibling without changing counts', () => {
  assert.deepEqual(nextFolderDragOrder(base, 'A', 'C', 120, 150, rect), ['B', 'A', 'C', 'D']);
  assert.deepEqual(nextFolderDragOrder(base, 'A', 'C', 180, 150, rect), ['B', 'C', 'A', 'D']);
  assert.deepEqual(base, ['A', 'B', 'C', 'D'], 'immutable source keys');
});
test('vertical drag keeps original place-before / place-after rule', () => {
  assert.deepEqual(nextFolderDragOrder(base, 'A', 'C', 180, 110, rect), ['B', 'A', 'C', 'D']);
  assert.deepEqual(nextFolderDragOrder(base, 'A', 'C', 120, 190, rect), ['B', 'C', 'A', 'D']);
});
test('no reorder for invalid, same or already-correct target', () => {
  assert.equal(nextFolderDragOrder(base, 'A', 'A', 180, 150, rect), null);
  assert.equal(nextFolderDragOrder(base, 'missing', 'C', 180, 150, rect), null);
  assert.equal(nextFolderDragOrder(base, 'A', 'missing', 180, 150, rect), null);
  assert.equal(nextFolderDragOrder(base, 'A', 'B', 120, 150, rect), null);
  assert.equal(nextFolderDragOrder(base, 'A', 'C', 180, 150, {...rect, width: 0}), null);
});
test('immediate first preview; later throttled; release never throttled', () => {
  assert.equal(shouldPreviewFolderDrag(null, 0, false), true);
  assert.equal(shouldPreviewFolderDrag(100, 110, false), false);
  assert.equal(shouldPreviewFolderDrag(100, 219, false), false);
  assert.equal(shouldPreviewFolderDrag(100, 220, false), true);
  assert.equal(shouldPreviewFolderDrag(100, 101, true), true);
});
test('runtime only changes drag rendering, not server mutation or offline policy', () => {
  const s = readFileSync('src/main.tsx', 'utf8');
  const style = readFileSync('src/style.css', 'utf8');
  assert.match(s, /nextFolderDragOrder\(order, drag\.key, targetKey, clientX, clientY, rect\)/);
  assert.match(s, /shouldPreviewFolderDrag\(folderDragLastReorderPreviewAtRef\.current, now, finalize\)/);
  assert.match(s, /reorderFolderDragAround\(targetKey, event\.clientX, event\.clientY, true\)/);
  assert.match(s, /fetch\('\/api\/folders\/update'/);
  assert.match(s, /fetch\('\/api\/folders\/group'/);
  assert.match(s, /function cloneFolderDragCover\(node: HTMLSpanElement \| null\)/);
  const ghost = s.slice(s.indexOf('      {folderDragVisual && (() => {'),s.indexOf('      <section\n        ref={galleryGridRef}'));
  assert.match(ghost, /ref=\{cloneFolderDragCover\}/);
  assert.doesNotMatch(ghost, /<GalleryThumbnail/);
  assert.match(style, /\.folderDragGhost \{/);
  const ghostCSS=style.slice(style.indexOf('.folderDragGhost {'),style.indexOf('.folderDragGhost .albumCover {'));
  assert.doesNotMatch(ghostCSS, /filter:\s*drop-shadow/);
});
