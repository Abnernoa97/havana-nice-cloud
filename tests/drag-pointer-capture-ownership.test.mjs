import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url),'utf8');
const app = read('src/app/App.tsx');
const runtime = read('src/features/gallery/drag-runtime.ts');
const js = stripTypeScriptTypes(runtime,{mode:'strip'});
const { captureDragPointer, releaseDragPointer } = await import(
  'data:text/javascript;base64,'+Buffer.from(js).toString('base64')
);

test('media and folder gestures share one best-effort capture/release policy', () => {
  assert.equal((app.match(/captureDragPointer\(start\);/g)||[]).length,2);
  assert.equal((app.match(/releaseDragPointer\(drag\);/g)||[]).length,2);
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
