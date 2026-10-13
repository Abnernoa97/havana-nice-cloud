import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');

test('restore invalidates older catalog reads before optimistic UI', () => {
  assert.match(source, /async function restoreTrashItems[\s\S]*?privateDataReadVersionRef\.current \+= 1;\s*\/\/ UI-first: leave Papelera/);
});

test('folder move invalidates older catalog reads before optimistic UI', () => {
  assert.match(source, /async function moveFolderAction[\s\S]*?privateDataReadVersionRef\.current \+= 1;\s*\/\/ Navigation must never wait/);
});

test('Drive sync invalidates older reads at start and after successful pages', () => {
  assert.match(source, /privateDataReadVersionRef\.current \+= 1;\s*recordDiagnosticAction\('driveSyncStart'\)/);
  assert.match(source, /privateDataReadVersionRef\.current \+= 1;\s*\/\/ Refresh after the first block/);
});

test('latest-read guard remains in catalog loader', () => {
  assert.match(source, /const isLatestRead = \(\) => readVersion === privateDataReadVersionRef\.current/);
});
