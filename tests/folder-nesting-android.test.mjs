import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

// Run the actual hit-test from the release, not a reimplementation.
const src = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const first = src.indexOf('  function folderDropTargetAt(');
const last = src.indexOf('  function processFolderDragFrame()', first);
assert.ok(first >= 0 && last > first, 'folder drop hit-test exists');
const source = src.slice(first,last).replace('  function folderDropTargetAt(', '  export function folderDropTargetAt(');
const js = stripTypeScriptTypes(source, { mode: 'strip' });
const {folderDropTargetAt} = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const cover = {left:100, right:300, top:100, bottom:300, width:200, height:200};
const el = {
  dataset:{folderKey:'family'},
  querySelector(selector) {
    assert.equal(selector, '.albumCover');
    return {getBoundingClientRect:()=>cover};
  },
};
const oldDocument = globalThis.document;
function withHit(hit,fn) {
  globalThis.document = {elementFromPoint:()=>hit};
  try{return fn()} finally {
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
  }
}
function hitTile(tile){return {closest: selector=>selector==='[data-folder-key]'?tile:null};}

test('dropping in the CENTER of a target album allows nesting even when empty', () => {
  assert.equal(withHit(hitTile(el),()=>folderDropTargetAt(200,200,'solista')),'family');
});
test('dropping on outer edges still reorders siblings instead of nesting', () => {
  assert.equal(withHit(hitTile(el),()=>folderDropTargetAt(110,200,'solista')),null);
  assert.equal(withHit(hitTile(el),()=>folderDropTargetAt(200,105,'solista')),null);
});
test('dragging an album onto itself never nests', () => {
  assert.equal(withHit(hitTile(el),()=>folderDropTargetAt(200,200,'family')),null);
});
test('blank space does not create a parent album', () => {
  assert.equal(withHit(null,()=>folderDropTargetAt(200,200,'solista')),null);
});
test('folder drag uses existing parent update route for empty and nonempty albums', () => {
  const start = src.indexOf('  async function moveDraggedFolderInto(');
  const end = src.indexOf('  function finishFolderPointer(',start);
  assert.ok(start>=0&&end>start);
  const impl=src.slice(start,end);
  assert.match(impl,/fetch\('\/api\/folders\/update'/);
  assert.match(impl,/body: JSON\.stringify\(\{ key: sourceKey, parentKey: targetKey \}\)/);
  assert.match(impl,/manualParent: true/);
  assert.match(impl,/getFolderDescendantKeys\(sourceKey\)\.has\(targetKey\)/);
  assert.match(impl,/folder\.parentKey === targetKey/);
  assert.match(impl,/folder\.key === original\.key \? original : folder/);
  assert.doesNotMatch(impl,/targetAlreadyContainsSomething|\/api\/folders\/group/);
});
test('Android pointerup is finalized even if original tile loses capture', () => {
  assert.match(src,/document\.addEventListener\('pointerup', handleDocumentPointerUp, true\)/);
  assert.match(src,/document\.removeEventListener\('pointerup', folderDocumentPointerUpRef\.current, true\)/);
  assert.match(src,/document\.addEventListener\('pointercancel', handleDocumentPointerCancel, true\)/);
  assert.match(src,/document\.removeEventListener\('pointercancel', folderDocumentPointerCancelRef\.current, true\)/);
});
test('final release resolves target location directly, without waiting for hover timer', () => {
  const start=src.indexOf('  function finishFolderPointer(');
  const end=src.indexOf('  function cancelFolderPointer()',start);
  const impl=src.slice(start,end);
  assert.match(impl,/folderDropTargetAt\(event\.clientX, event\.clientY, folder\.key\)/);
  assert.match(impl,/void moveDraggedFolderInto\(folder\.key, dropTargetKey\)/);
  assert.match(impl,/void persistFolderOrder\(orderedKeys\)/);
  assert.doesNotMatch(impl,/groupDraggedFolders|groupTargetKey/);
});
