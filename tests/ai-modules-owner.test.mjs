import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readAppImplementation();
const modules=readFileSync('src/features/ai/AiModulesPanel.tsx','utf8');

test('AI Duplicate, Similar, Quality and Semantic views have one purely visual owner',()=>{
  const entry=readFileSync('src/features/ai/AiFeatureEntry.tsx','utf8');
  assert.equal((app.match(/<AiFeatureEntry screen="modules"/g)||[]).length,1);
  assert.equal((app.match(/<AiFeatureEntry screen="semantic"/g)||[]).length,1);
  assert.equal((entry.match(/<AiModulesPanel\b/g)||[]).length,1);
  assert.equal((entry.match(/<SemanticSearch\b/g)||[]).length,1);
  assert.match(app,/lazy\(\(\)=>import\('\.\.\/features\/ai\/AiFeatureEntry'\)\)/);
  assert.doesNotMatch(app,/from ['"]\.\.\/features\/ai\/SemanticSearch['"]/);
  for(const feature of ['COPIAS EXACTAS','ANALIZAR DUPLICADOS','COINCIDENCIAS VISUALES','ANALIZAR SIMILARES','CALIDAD · SOLO REVISIÓN','ANALIZAR CALIDAD','BÚSQUEDA VISUAL']){
    assert.ok(modules.includes(feature),feature);
  }
  assert.match(app,/onTrashCopies=\{\(group\) => \{ void trashExactDuplicateCopies\(group\); \}\}/);
  assert.match(app,/onAnalyzeSimilar=\{\(\) => \{ void runAiVisualScan\(null, 'similar'\); \}\}/);
  assert.match(app,/onOpenSemanticSearch=\{\(\) => \{ setSemanticSessionMounted\(true\); setShowSemanticSearch\(true\); \}\}/);
  assert.doesNotMatch(modules,/\bfetch\(|localStorage|indexedDB|new Worker\(|window\.history|runAiVisualScan\(|trashExactDuplicateCopies\(/);
});

test('semantic logout clears the same index without loading the AI screen', async () => {
  const { clearSemanticSearchIndex, setActiveSemanticWorker } =
    await import('../src/features/ai/semantic-search-session.ts');
  const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  const names = [];
  let stopped = 0;
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {
    deleteDatabase(name) {
      names.push(name);
      const request = {};
      queueMicrotask(() => request.onsuccess());
      return request;
    }
  } });
  try {
    await clearSemanticSearchIndex();
    setActiveSemanticWorker({ terminate() { stopped++; } });
    await clearSemanticSearchIndex();
    await clearSemanticSearchIndex();
    assert.equal(stopped, 1);
    assert.deepEqual(names, Array(3).fill('hn_semantic_visual_search_v1'));
  } finally {
    if (original) Object.defineProperty(globalThis, 'indexedDB', original);
    else delete globalThis.indexedDB;
  }
});
