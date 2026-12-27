import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const app = readAppImplementation();
const component = read('src/features/ai/AiModuleAnalyzeButton.tsx');
const grid = read('src/features/ai/AiModulesPanel.tsx');

test('all three AI cards share one action markup and click boundary', () => {
  assert.equal((grid.match(/<AiModuleAnalyzeButton\b/g) || []).length, 3);
  assert.equal((grid.match(/import AiModuleAnalyzeButton from/g) || []).length, 1);
  assert.doesNotMatch(app, /<div className="aiModuleActions">/);
  assert.equal((component.match(/<div className="aiModuleActions">/g) || []).length, 1);
  assert.equal((component.match(/<button\s/g) || []).length, 1);
  assert.match(component, /className="aiModuleAnalyze"/);
  assert.match(component, /onClick=\{\(event\) => \{\s*event\.stopPropagation\(\);\s*onAnalyze\(\);/);
  assert.match(component, /disabled=\{disabled\}/);
  assert.match(component, /\{label\}/);
});

test('each analysis keeps the original operation, label and upload lock', () => {
  for (const marker of [
    'void loadDuplicateGroups(true)',
    "void runAiVisualScan(null, 'similar')",
    "void runAiVisualScan(null, 'quality')",
    'ANALIZAR DUPLICADOS',
    'ANALIZAR SIMILARES',
    'ANALIZAR CALIDAD',
    'duplicateBusy || aiRunMode',
    'aiModuleRunning.similar || aiRunMode',
    'aiModuleRunning.quality || aiRunMode',
  ]) {
    assert.ok((app+grid).includes(marker), 'the card must retain: ' + marker);
  }
  assert.match(app,/nativeUploadActive=\{Boolean\(nativeUploadStatus\?\.active\)\}/);
  assert.ok((grid.match(/nativeUploadActive/g) || []).length >= 3);
  assert.doesNotMatch(component, /fetch\(|indexedDB|caches\.|localStorage|setTimeout|useState|useEffect|document\./);
});
