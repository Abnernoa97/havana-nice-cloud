import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const app = readAppImplementation();
const header = read('src/features/ai/AiModuleDetailHeader.tsx');
const grid = read('src/features/ai/AiModulesPanel.tsx');

test('one AI module detail header produces the same markup and back event', () => {
  assert.equal((header.match(/<header className="aiModuleDetailHeader">/g) || []).length, 1);
  assert.match(header, /aria-label="Volver al Centro IA"/);
  assert.match(header, /className="galleryBack"/);
  assert.match(header, /type="button"/);
  assert.match(header, /event\.stopPropagation\(\);\s*onBack\(\);/);
  assert.match(header, /<svg viewBox="0 0 24 24" aria-hidden="true">/);
  assert.match(header, /<path d="M15 4\.5 7\.5 12 15 19\.5" \/>/);
  assert.match(header, /<small>\{eyebrow\}<\/small>/);
  assert.match(header, /<h1>\{title\}<\/h1>/);
  assert.match(header, /<span>IA<\/span>/);
});

test('Duplicates, Similar and Quality each use the ONE shared header', () => {
  assert.equal((grid.match(/<AiModuleDetailHeader\b/g) || []).length, 3);
  assert.equal((grid.match(/onBack=\{closeAiExpandedModule\}/g) || []).length, 3);
  assert.doesNotMatch(app, /<header className="aiModuleDetailHeader">/);
  assert.equal((app.match(/closeHistoryLayer\('hnAiModule', \(\) => setAiExpandedModule\(null\)\)/g)||[]).length, 1);
  for (const [module, eyebrow, title] of [
    ['duplicates', 'COPIAS EXACTAS', 'Duplicados'],
    ['similar', 'COINCIDENCIAS VISUALES', 'Similares'],
    ['quality', 'FOTOS PARA REVISAR', 'Calidad'],
  ]) {
    const open = grid.indexOf("aiExpandedModule === '" + module + "' && (");
    assert.ok(open >= 0, 'module opens: ' + module);
    const fragment = grid.slice(open,open+350);
    assert.match(fragment, /<AiModuleDetailHeader/);
    assert.ok(fragment.includes('eyebrow="' + eyebrow + '"'));
    assert.ok(fragment.includes('title="' + title + '"'));
  }
});

test('shared AI header owns display only, not timers, cache, fetch, history or CSS overrides', () => {
  assert.doesNotMatch(header, /\bfetch\(|\bindexedDB\b|\bcaches\.|setTimeout\(|localStorage|window\.history|document\.addEventListener/);
  assert.match(app, /function closeAiExpandedModule\(\) \{\s*closeHistoryLayer\('hnAiModule', \(\) => setAiExpandedModule\(null\)\)/);
});
