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
test('incremental completed files in an active batch retain live gallery updates', () => {
  assert.match(nativeBlock, /const advancedToNextFile = status\.active/);
  assert.match(nativeBlock, /if \(advancedToNextFile \|\| batchJustCompleted\) \{\s*void loadPrivateData\(\);/);
});
test('only a transition to fresh completion updates upload diagnostics', () => {
  assert.match(nativeBlock, /if \(batchJustCompleted\) \{\s*recordDiagnosticAction/);
});
