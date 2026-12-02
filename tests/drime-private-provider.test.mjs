import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(p,'utf8');
const main=read('worker/index.ts');
const remote=read('integrations/drime/worker.mjs');
test('Drime is private, independent of Google storage and existing authentication',()=>{
  assert.match(read('wrangler.jsonc'), /"binding": "DRIME_STORAGE", "service": "havana-drime"/);
  const gate=main.indexOf('if (!authenticated) {');
  const start=main.indexOf("if (url.pathname === '/api/storage/drime'");
  const end=main.indexOf("if (url.pathname === '/api/admin/cloudflare-usage'",start);
  assert.ok(gate>=0 && start>gate && end>start);
  const route=main.slice(start,end);
  assert.match(route,/env\.DRIME_STORAGE\.getQuota\(\)/);
  assert.doesNotMatch(route,/googleStore\(|DRIME_API_TOKEN/);
  assert.match(remote,/fetch\(\) \{ return new Response\('Not found', \{ status: 404 \}\); \}/);
  assert.doesNotMatch(remote,/scheduled\(|BRIDGE_API_KEY/);
  assert.match(remote,/redirect: 'error'/);
});
test('quota is visible inside profile but not counted as upload-ready capacity',()=>{
  assert.match(read('src/app/ProfileOverview.tsx'),/<DrimeAccountRow \/>/);
  const card=read('src/features/drive/DrimeAccountRow.tsx');
  assert.match(card,/solo consulta/);
  assert.doesNotMatch(card,/setInterval|setTimeout|localStorage|sessionStorage/);
});
