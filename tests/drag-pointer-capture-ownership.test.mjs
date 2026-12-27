import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url),'utf8');
const app = readAppImplementation();
const runtime = read('src/features/gallery/drag-runtime.ts');
const js = stripTypeScriptTypes(runtime,{mode:'strip'});
const { captureDragPointer, releaseDragPointer, dragPointerStart, dragStartFields, dragVisualOrigin, pointerMovedBeyond } = await import(
  'data:text/javascript;base64,'+Buffer.from(js).toString('base64')
);

test('media and folder gestures share one best-effort capture/release policy', () => {
  assert.equal((app.match(/captureDragPointer\(start\);/g)||[]).length,1);
  assert.equal((app.match(/releaseDragPointer\(drag\);/g)||[]).length,1);
  assert.equal((runtime.match(/function captureDragPointer\(/g)||[]).length,1);
  assert.equal((runtime.match(/function releaseDragPointer\(/g)||[]).length,1);
  assert.doesNotMatch(app,/\.setPointerCapture\(|\.releasePointerCapture\(|\.hasPointerCapture\?\./);
});

test('capture remains successful for standard pointer and nonblocking on WebView rejection', () => {
  const calls=[];
  captureDragPointer({pointerId:17,element:{setPointerCapture(id){calls.push(id);}}});
  assert.deepEqual(calls,[17]);
  assert.doesNotThrow(()=>captureDragPointer({pointerId:18,element:{setPointerCapture(){throw new Error('WebView unsupported');}}}));
});

test('release only acts on a captured pointer and swallows platform exceptions', () => {
  const released=[];
  const element={
    hasPointerCapture:(id)=>id===17,
    releasePointerCapture:(id)=>released.push(id),
  };
  releaseDragPointer({pointerId:18,element});
  releaseDragPointer({pointerId:17,element});
  assert.deepEqual(released,[17]);
  assert.doesNotThrow(()=>releaseDragPointer({pointerId:17,element:{hasPointerCapture(){throw new Error('WebView');}}}));
  assert.doesNotThrow(()=>releaseDragPointer({pointerId:17,element:{hasPointerCapture:()=>true,releasePointerCapture(){throw new Error('lost');}}}));
  assert.doesNotThrow(()=>releaseDragPointer({pointerId:17,element:{}}));
});

test('shared pointer helper owns no drag state, timers, subscriptions, cache or API', () => {
  const helpers = runtime.slice(runtime.indexOf('type CapturableDragPointer ='));
  assert.doesNotMatch(helpers,/fetch\(|indexedDB|caches\.|setTimeout|setInterval|addEventListener|useState/);
});


test('snapshot coordinates for media and folder preserve pointer and element identity', () => {
  const element={};
  const event={clientX:112,clientY:248,pointerId:7,currentTarget:element};
  const point=dragPointerStart(event);
  assert.deepEqual(point,{x:112,y:248,pointerId:7,element});
  assert.equal(point.element,element);
  assert.equal((app.match(/dragPointerStart\(event\)/g)||[]).length,2);
  assert.doesNotMatch(app,/x: event\.clientX,\s*y: event\.clientY,\s*pointerId: event\.pointerId,\s*element,/);
});

test('initial drag fields retain exact coordinates, pointer and unmoved state',()=>{
  const element={};
  const state=dragStartFields({x:27,y:35,pointerId:3,element});
  assert.deepEqual(state,{startX:27,startY:35,pointerId:3,element,moved:false});
  assert.equal((app.match(/\.\.\.dragStartFields\(start\)/g)||[]).length,2);
  assert.ok(runtime.includes('moved: false'));
});

test('ghost offset geometry is identical for media and folder drags',()=>{
  const point={x:230,y:365};
  const rect={left:100,top:300,width:180};
  assert.deepEqual(dragVisualOrigin(point,rect),{
    x:230,y:365,offsetX:130,offsetY:65,width:180,
  });
  assert.equal((app.match(/\.\.\.dragVisualOrigin\(start, rect\)/g)||[]).length,2);
  assert.match(app,/height: rect\.height/);
  assert.match(app,/groupTargetKey: null/);
});


test('one shared pointer threshold keeps strict 6px drag and 12px/20px cancel semantics',()=>{
  const start={x:10,y:20};
  assert.equal(pointerMovedBeyond(start,{clientX:16,clientY:20},6),false);
  assert.equal(pointerMovedBeyond(start,{clientX:17,clientY:20},6),true);
  assert.equal(pointerMovedBeyond(start,{clientX:22,clientY:20},12),false);
  assert.equal(pointerMovedBeyond(start,{clientX:23,clientY:20},12),true);
  assert.equal(pointerMovedBeyond(start,{clientX:30,clientY:20},20),false);
  assert.equal(pointerMovedBeyond(start,{clientX:31,clientY:20},20),true);
  assert.equal((app.match(/pointerMovedBeyond\(/g)||[]).length,6);
  const finish=app.slice(app.indexOf('function finishFolderPointer('),app.indexOf('function cancelFolderPointer('));
  assert.match(finish,/const moved = drag\.moved \|\| pointerMovedBeyond\(\{ x: drag\.startX, y: drag\.startY \}, event, 6\);/,
    'release uses the actual final coordinates even if pointermove was missed');
});

test('folder drag ghost clones existing DOM only, with no network or new thumbnails',async()=>{
  const {copyFolderCoverToGhost}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
  const source={childNodes:[{cloneNode:()=>({copy:true})}]};
  const node={childNodes:[],append(...children){this.childNodes.push(...children);}};
  const element={querySelector:(selector)=>selector==='.albumCover'?source:null};
  copyFolderCoverToGhost(node,element);
  assert.deepEqual(node.childNodes,[{copy:true}]);
  copyFolderCoverToGhost(node,element);
  assert.equal(node.childNodes.length,1);
  copyFolderCoverToGhost(null,element);
  copyFolderCoverToGhost({childNodes:[],append(){}},undefined);
  assert.match(app,/function cloneFolderDragCover\(node: HTMLSpanElement \| null\)/);
  assert.doesNotMatch(runtime,/\bfetch\(|\bindexedDB\b|\bnew Image\(/);
});
