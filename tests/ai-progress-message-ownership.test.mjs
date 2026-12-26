import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app=readAppImplementation();

test('three AI scan progress branches share one ordered main/module status policy',()=>{
  const start=app.indexOf('const runAiVisualScan = useCallback(async (');
  const end=app.indexOf('  }, [mediaItems, nativeUploadStatus?.active, uploading]);',start);
  assert.ok(start>=0&&end>start);
  const scan=app.slice(start,end);
  assert.equal((scan.match(/const publishAiScanMessage = \(message: string\) =>/g)||[]).length,1);
  assert.equal((scan.match(/publishAiScanMessage\(message\);/g)||[]).length,3);
  assert.match(scan,/const publishAiScanMessage = \(message: string\) => \{\s*setAiScanMessage\(message\);\s*if \(mode === 'similar' \|\| mode === 'quality'\) \{\s*setAiModuleMessages\(\(previous\) => \(\{ \.\.\.previous, \[mode\]: message \}\)\);\s*\}/);
  assert.equal((scan.match(/setAiScanMessage\(message\);/g)||[]).length,1);
});

test('all phases retain their own labels and the existing concurrency cleanup',()=>{
  for(const marker of [
    'Calidad al día · todas las fotos ya fueron revisadas.',
    'Similares al día · archivos y grupos revisados.',
    'Revisando calidad · ',
    'Buscando similares · ',
    'No se pudieron estudiar nuevos archivos en esta pasada.',
  ])assert.ok(app.includes(marker),marker);
  assert.match(app,/if \(mode === 'similar' \|\| mode === 'quality'\) \{\s*setAiModuleRunning/);
  assert.match(app,/activeModes\.delete\(mode\)/);
});
