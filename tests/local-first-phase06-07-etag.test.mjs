import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const block = source.slice(source.indexOf('if (bootstrapResponse?.ok) {'), source.indexOf('    // The legacy API routes share the same Durable Object'));

test('a 200 response keeps its ETag paired with the catalog version', () => {
  assert.match(block, /const catalogEtag = bootstrapResponse\.headers\.get\('etag'\);/);
  assert.match(block, /liveCatalogRef\.current = \{ data, etag: catalogEtag \};/);
  assert.match(block, /saveOfflineCatalog\(data, catalogEtag \?\? undefined\)/);
});

test('local snapshot commit is awaited after rendering but before refresh completes', () => {
  const render = block.indexOf('setMediaItems((current)');
  const save = block.indexOf('const catalogSave =');
  const wait = block.indexOf('await catalogSave.catch(');
  const done = block.indexOf('return data.items;');
  assert.ok(render >= 0 && save > render && wait > save && done > wait);
});

test('cache pruning remains outside the awaited catalog-save promise', () => {
  assert.match(block, /offlineCatalogSaveRef\.current = catalogSave\s*\.then\(async \(\) => \{\s*if \(\(await offlineSettings\(\)\)\.enabled\) await pruneOfflineFiles\(data\.items\);/);
});

test('metadata-only diagnostics distinguish missing ETag and storage failure', () => {
  assert.match(block, /recordDiagnosticIssue\('ETag catálogo', 'Error de JavaScript'\)/);
  assert.match(block, /recordDiagnosticIssue\('Persistencia catálogo', 'Error de JavaScript'\)/);
  assert.doesNotMatch(block, /recordDiagnosticIssue\([^\n]*catalogEtag\)/);
});
