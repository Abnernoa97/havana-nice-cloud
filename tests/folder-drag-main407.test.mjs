import { readAppImplementation } from './helpers/app-source.mjs';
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
test('moving the last album to the first position preserves all remaining keys', () => {
  const original = ['2024', '2025', 'Wedding', 'Family', 'Archive'];
  assert.deepEqual(nextFolderDragOrder(original, 'Archive', '2024', 120, 150, rect),
    ['Archive', '2024', '2025', 'Wedding', 'Family']);
  assert.deepEqual(nextFolderDragOrder(original, 'Archive', '2024', 180, 150, rect),
    ['2024', 'Archive', '2025', 'Wedding', 'Family']);
  assert.deepEqual(original, ['2024', '2025', 'Wedding', 'Family', 'Archive'],
    'pure reorder must not change existing album list');
});

test('moving a middle album to the end never drops or duplicates a folder', () => {
  const original = ['A', 'B', 'C', 'D', 'E'];
  const moved = nextFolderDragOrder(original, 'B', 'E', 180, 150, rect);
  assert.deepEqual(moved, ['A', 'C', 'D', 'E', 'B']);
  assert.equal(new Set(moved).size, original.length);
  assert.deepEqual(nextFolderDragOrder(original, 'B', 'E', 120, 150,
    { ...rect, height: 0 }), null);
  assert.deepEqual(original, ['A', 'B', 'C', 'D', 'E']);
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
  const s = readAppImplementation();
  const style = readFileSync('src/styles/gallery/drag-drop.css', 'utf8');
  assert.match(s, /nextFolderDragOrder\(order, drag\.key, targetKey, clientX, clientY, rect\)/);
  assert.match(s, /shouldPreviewFolderDrag\(folderDragLastReorderPreviewAtRef\.current, now, finalize\)/);
  assert.match(s, /reorderFolderDragAround\(targetKey, event\.clientX, event\.clientY, true\)/);
  const client = readFileSync('src/services/mutation-client.ts', 'utf8');
  assert.match(readFileSync(new URL('../src/features/gallery/folder-actions.ts',import.meta.url),'utf8'), /postCloudMutation\('\/api\/folders\/update'/);
  assert.doesNotMatch(s, /postCloudMutation\('\/api\/folders\/group'/);
  assert.match(s,/const groupTargetKey = centerDrop && targetKey && canMoveSelectedFolder/);
  assert.match(client, /credentials: 'same-origin'/);
  assert.match(client, /method: 'POST'/);
  assert.match(s, /function cloneFolderDragCover\(node: HTMLSpanElement \| null\)/);
  const ghost = readFileSync('src/features/gallery/GalleryDragGhosts.tsx','utf8');
  const overlays = readFileSync('src/features/gallery/GalleryDragOverlays.tsx','utf8');
  assert.match(s, /<GalleryDragOverlays\b/);
  assert.match(overlays, /<FolderDragGhost\b/);
  assert.match(overlays, /cloneCover=\{cloneFolderCover\}/);
  assert.match(ghost, /ref=\{cloneCover\}/);
  assert.doesNotMatch(ghost.slice(ghost.indexOf('export function FolderDragGhost')), /<GalleryThumbnail/);
  assert.match(style, /\.folderDragGhost \{/);
  const ghostCSS=style.slice(style.indexOf('.folderDragGhost {'),style.indexOf('.folderDragGhost .albumCover {'));
  assert.doesNotMatch(ghostCSS, /filter:\s*drop-shadow/);
});

test('MOVE07 terminal cleanup is local and idempotent',()=>{
  const app=readAppImplementation();
  const guard=readFileSync('src/features/gallery/useDragTouchGuard.ts','utf8');
  const reset=app.slice(app.indexOf('function resetFolderDrag()'),app.indexOf('function cancelSelection('));
  assert.ok(reset.indexOf('folderDragRef.current = null') < reset.indexOf('releaseDragPointer({ ...drag, element: drag.captureElement })'));
  for(const name of ['clearFolderLongPress','clearFolderGroupHover','cancelAnimationFrame','setFolderDragVisual(null)','setFolderDragOrder(null)', "classList.remove('hnFolderDragging')"])assert.ok(reset.includes(name),name);
  assert.doesNotMatch(reset+guard,/postCloudMutation\(|\bfetch\(|loadPrivateData\(|setFolders\(|indexedDB|localStorage/);
  for(const event of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','touchend','touchcancel','click','blur','visibilitychange']){
    assert.ok(guard.includes("addEventListener('"+event+"'"));
    assert.ok(guard.includes("removeEventListener('"+event+"'"));
  }
  assert.match(guard,/active\(\)\?\.pointerId !== event\.pointerId/);
  assert.match(guard,/latest\.current\.finish\(event\)/);
  assert.match(guard,/if \(active\(\) === gesture\) cancel\(\)/);
  assert.match(app,/const orderedKeys = edgeDrop \? folderDragOrderRef\.current : null/);
  assert.match(readFileSync('src/features/gallery/GalleryDragGhosts.tsx','utf8'),/String\(mediaCount \+ nestedCount\)/);
});
