import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

test('public routes preserve their independent info component', () => {
  const app = readAppImplementation();
  const pages = read('src/features/public/PublicInfoPage.tsx');
  assert.match(app, /import type \{ PublicPage \} from '\.\.\/features\/public\/PublicInfoPage';/);
  assert.match(app, /const PublicInfoPage = lazy\(\(\) => import\('\.\.\/features\/public\/PublicInfoPage'\)\);/);
  assert.match(app, /if \(publicPage\) return <Suspense fallback=\{null\}><PublicInfoPage page=\{publicPage\} \/><\/Suspense>/);
  assert.doesNotMatch(app, /function PublicInfoPage\(/);
  assert.match(app, /<PublicInfoPage page=\{publicPage\}/);
  assert.match(pages, /export type PublicPage = 'ABOUT' \| 'PRIVACY' \| 'TERMS';/);
  assert.match(pages, /export default function PublicInfoPage/);
  for (const path of ['/about', '/privacy', '/terms']) {
    assert.ok(pages.includes('href="' + path + '"'), path + ' must remain navigable');
  }
  for (const label of ['Google OAuth', 'Google Drive', 'Cloudflare', 'Condiciones para usar HAVANA NICE CLOUD']) {
    assert.ok(pages.includes(label), 'missing disclosure: ' + label);
  }
});

test('public info component cannot access private storage or native bridges', () => {
  const pages = read('src/features/public/PublicInfoPage.tsx');
  assert.doesNotMatch(pages, /(?:fetch\(|localStorage|sessionStorage|HavanaNative|\/api\/)/);
  assert.doesNotMatch(pages, /(?:setInterval|addEventListener|new Worker)/);
});
