import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readAppImplementation();
const modules=readFileSync('src/features/ai/AiModulesPanel.tsx','utf8');

test('AI Duplicate, Similar, Quality and Semantic views have one purely visual owner',()=>{
  assert.equal((app.match(/<AiModulesPanel\b/g)||[]).length,1);
  for(const feature of ['COPIAS EXACTAS','ANALIZAR DUPLICADOS','COINCIDENCIAS VISUALES','ANALIZAR SIMILARES','CALIDAD · SOLO REVISIÓN','ANALIZAR CALIDAD','BÚSQUEDA VISUAL']){
    assert.ok(modules.includes(feature),feature);
  }
  assert.match(app,/onTrashCopies=\{\(group\) => \{ void trashExactDuplicateCopies\(group\); \}\}/);
  assert.match(app,/onAnalyzeSimilar=\{\(\) => \{ void runAiVisualScan\(null, 'similar'\); \}\}/);
  assert.match(app,/onOpenSemanticSearch=\{\(\) => \{ setSemanticSessionMounted\(true\); setShowSemanticSearch\(true\); \}\}/);
  assert.doesNotMatch(modules,/\bfetch\(|localStorage|indexedDB|new Worker\(|window\.history|runAiVisualScan\(|trashExactDuplicateCopies\(/);
});
