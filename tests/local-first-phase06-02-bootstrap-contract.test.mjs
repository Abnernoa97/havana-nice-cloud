import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const worker = readFileSync(new URL('../worker/index.ts', import.meta.url), 'utf8');
const client = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const offline = readFileSync(new URL('../src/offline.ts', import.meta.url), 'utf8');

test('authenticated bootstrap checks revision before listing full catalog', () => {
  const block = worker.slice(worker.indexOf("if (url.pathname === '/api/bootstrap'"), worker.indexOf("if (url.pathname === '/api/bootstrap'") + 1900);
  const revision = block.indexOf('store.getCatalogRevision()');
  const conditional = block.indexOf("request.headers.get('if-none-match')");
  const response304 = block.indexOf('status: 304');
  const accounts = block.indexOf('store.listGoogleAccounts()');
  const folders = block.indexOf('store.listFolders()');
  const media = block.indexOf('store.listMedia()');
  assert.ok(revision >= 0 && conditional > revision && response304 > conditional);
  assert.ok(accounts > response304 && folders > accounts && media > folders);
});

test('client sends ETag conditionally and never treats failed auth as 304', () => {
  assert.match(client, /'If-None-Match': localCatalog\.etag/);
  assert.match(client, /bootstrapResponse\?\.status === 304 && localCatalog/);
  assert.match(client, /bootstrapResponse\.status === 401 \|\| bootstrapResponse\.status === 403/);
});

test('catalog and ETag share the same atomic IndexedDB record', () => {
  assert.match(offline, /id: 'catalog', data: snapshot, savedAt:/);
  assert.match(offline, /etag: etag\?\.startsWith/);
});
