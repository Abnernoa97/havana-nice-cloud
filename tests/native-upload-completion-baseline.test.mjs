import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/features/media/useNativeUploadStatus.ts', import.meta.url), 'utf8');
const nativeBlock = source.slice(
  source.indexOf('const readNativeStatus = () => {'),
  source.indexOf('    readNativeStatus();\n    const timer =', source.indexOf('const readNativeStatus = () => {')),
);
const expression = nativeBlock.match(/const batchJustCompleted = ([\s\S]*?);/)?.[1];
assert.ok(expression, 'native completion expression is present');
// Evaluate exactly the source expression, not a reimplementation.
const completed = new Function('status', 'previous', 'return ' + expression);

test('reopening with a previously completed native upload is NOT a new upload', () => {
  assert.equal(completed({ completed: true }, null), false);
});
test('an active upload completing during the current session IS reported', () => {
  assert.equal(completed({ completed: true }, { current: 3, completed: false }), true);
});
test('repeated completion status does not trigger another catalog load', () => {
  assert.equal(completed({ completed: true }, { current: 3, completed: true }), false);
  assert.equal(completed({ completed: false }, { current: 3, completed: false }), false);
});
test('incremental completed files keep live updates without one full catalog read per file', () => {
  assert.match(nativeBlock, /const advancedToNextFile = status\.active/);
  const block = nativeBlock.slice(nativeBlock.indexOf('const refresh = catalogRefresh.current;'), nativeBlock.indexOf('      } catch'));
  assert.ok(block.includes('void loadPrivateData();'));
  const tick = new Function('catalogRefresh', 'advancedToNextFile', 'batchJustCompleted', 'status', 'Date', 'loadPrivateData', block);
  const ref = { current: { pending: false, lastAt: 0 } };
  let calls = 0;
  const run = (now, advanced, completed, active = true) => tick(ref, advanced, completed, {active}, {now: () => now}, () => { calls++; });
  run(20_000, true, false);
  for (let i = 1; i < 15; i++) run(20_000 + i * 1000, true, false);
  assert.equal(calls, 1);
  assert.equal(ref.current.pending, true);
  run(35_000, false, false);
  assert.equal(calls, 2, 'pending registrations refresh even if no new file advances');
  run(36_000, true, false);
  run(36_100, false, true, false);
  assert.equal(calls, 3, 'batch completion bypasses throttle');
  assert.equal(ref.current.pending, false);
  run(37_000, false, false, false);
  assert.equal(calls, 3);
  run(38_000, true, false);
  run(38_100, false, false, false);
  assert.equal(calls, 4, 'pending registrations remain visible on interruption');
});
test('only a transition to fresh completion updates upload diagnostics', () => {
  assert.match(nativeBlock, /if \(batchJustCompleted\) \{\s*recordDiagnosticAction/);
});
