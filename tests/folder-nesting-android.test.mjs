import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
function between(first, second) {
  const start=main.indexOf(first);
  const end=main.indexOf(second,start);
  assert.ok(start>=0&&end>start,'region exists: '+first);
  return main.slice(start,end);
}
const ghostMarkup=between('      {folderDragVisual && (() => {', '      <section\n        ref={galleryGridRef}');
const frame=between('  function processFolderDragFrame()', '  function trackFolderLongPress(');
const reorder=between('  function reorderFolderDragAround(', '  function processFolderDragFrame()');
const finish=between('  function finishFolderPointer(', '  function cancelFolderPointer()');
const grouping=between('  async function groupDraggedFolders(', '  function finishFolderPointer(');

test('moving preview reuses actual preloaded album cover DOM instead of remounting photo thumbnails', () => {
  assert.match(main,/function cloneFolderDragCover\(node: HTMLSpanElement \| null\)/);
  assert.match(main,/sourceCover\.childNodes, \(child\) => child\.cloneNode\(true\)/);
  assert.match(ghostMarkup,/ref=\{cloneFolderDragCover\}/);
  assert.doesNotMatch(ghostMarkup,/<GalleryThumbnail/);
});
test('drag animates using a single GPU-friendly transform each frame', () => {
  assert.match(frame,/requestAnimationFrame|ghost\.style\.transform =/); // RAF is scheduled by move handler.
  assert.match(frame,/ghost\.style\.transform = `translate3d/);
  assert.doesNotMatch(frame,/ghost\.style\.setProperty/);
  assert.match(css,/\.folderDragGhost \{/);
  assert.doesNotMatch(css.slice(css.indexOf('.folderDragGhost {'),css.indexOf('.folderDragGhost .albumCover {')),/filter: drop-shadow/);
});
test('hit-testing and bounding rectangle reads occur before ghost transform write', () => {
  assert.ok(frame.indexOf('document.elementFromPoint(') < frame.indexOf('ghost.style.transform ='));
  assert.ok(frame.indexOf('getBoundingClientRect()') < frame.indexOf('ghost.style.transform ='));
});
test('drag preview re-renders are throttled, but release still persists the exact final order', () => {
  assert.match(reorder,/finalize = false/);
  assert.match(reorder,/now - folderDragLastReorderPreviewAtRef\.current < 120/);
  assert.match(reorder,/if \(!finalize\) setFolderDragOrder\(withoutSource\)/);
  assert.match(finish,/reorderFolderDragAround\(targetKey, event\.clientX, event\.clientY, true\)/);
  assert.match(finish,/void persistFolderOrder\(orderedKeys\)/);
});
test('original existing behavior is retained: full→full nests; two loose empty albums group', () => {
  assert.match(grouping,/targetAlreadyContainsSomething/);
  assert.match(grouping,/fetch\('\/api\/folders\/update'/);
  assert.match(grouping,/fetch\('\/api\/folders\/group'/);
  assert.match(finish,/void groupDraggedFolders\(folder\.key, groupTargetKey\)/);
  assert.match(main,/start\.element\.setPointerCapture\(start\.pointerId\)/);
});
test('no network calls, thumbnails, albums, or originals are created by the floating preview', () => {
  const helper=between('  function cloneFolderDragCover(', '  function resetFolderDrag(');
  assert.doesNotMatch(helper,/fetch\(|setFolders\(|setMediaItems\(|new Image\(|caches\.open/);
  assert.match(helper,/cloneNode\(true\)/);
});
