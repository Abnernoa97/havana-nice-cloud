import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(resolve(root, path), 'utf8');
const main = read('src/main.tsx');
const index = read('index.html');

test('first React modularization uses real feature and navigation owners without shadow copies', () => {
  assert.equal(existsSync(resolve(root, 'src/features/gallery/paths.ts')), true);
  assert.equal(existsSync(resolve(root, 'src/components/navigation/history.ts')), true);
  assert.equal(existsSync(resolve(root, 'src/gallery-paths.ts')), false);
  assert.equal(existsSync(resolve(root, 'src/navigation-history.ts')), false);
  assert.match(main, /from '\.\/features\/gallery\/paths';/);
  assert.match(main, /from '\.\/components\/navigation\/history';/);
  for (const path of ['src/features/gallery/paths.ts', 'src/components/navigation/history.ts']) {
    const body = read(path);
    assert.match(body, /export function /);
    assert.doesNotMatch(body, /\bfetch\(|\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b|new Worker\(/);
    assert.doesNotMatch(body, /^export \* from /m, 'No proxy/barrel replacement for real module');
  }
});

test('transition retains one real bootstrap and all 38 approved CSS imports in exact order', () => {
  assert.match(index, /src="\/src\/main\.tsx"/);
  assert.equal((main.match(/\bcreateRoot\(/g) || []).length, 1, 'One React root');
  assert.equal((main.match(/navigator\.serviceWorker\.register\(/g) || []).length, 1, 'One SW registration');
  assert.equal((main.match(/^import '\.\/styles\/[^']+\.css';$/gm) || []).length, 38, 'Do not drop or reorder CSS during React migration');
  assert.equal((main.match(/addEventListener\(['"]popstate['"]/g) || []).length, 1, 'Single browser back owner');
  assert.equal((main.match(/removeEventListener\(['"]popstate['"]/g) || []).length, 1, 'Single back cleanup');
  assert.equal((main.match(/new URL\('\.\/ai-similarity\.worker\.ts', import\.meta\.url\)/g) || []).length, 2, 'AI worker relative sources intact');
  assert.equal(existsSync(resolve(root, 'src/app/main.tsx')), false, 'Do not create duplicate bootstrap placeholders');
  assert.equal(existsSync(resolve(root, 'src/app/App.tsx')), false, 'Do not fake the App extraction with a stub');
});

test('backend and native Android remain outside the React-only change', () => {
  assert.ok(existsSync(resolve(root, 'worker/index.ts')));
  assert.ok(existsSync(resolve(root, 'android/app/src/main/java/com/havananice/cloud/MainActivity.kt')));
});
