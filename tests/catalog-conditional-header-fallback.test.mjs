import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const helperSource = readFileSync(new URL('../src/catalog-conditional-version.ts', import.meta.url), 'utf8');
const helperJs = stripTypeScriptTypes(helperSource, { mode: 'strip' });
const { catalogVersionRequestHeaders, clientHasCurrentCatalogVersion } =
  await import('data:text/javascript;base64,' + Buffer.from(helperJs).toString('base64'));
const version = '"hn-catalog-testrevision"';

test('standard conditional header is preserved and a fallback is sent alongside', () => {
  const headers = catalogVersionRequestHeaders(version);
  assert.equal(headers['If-None-Match'], version);
  assert.equal(headers['X-HN-Catalog-Version'], version);
  assert.ok(clientHasCurrentCatalogVersion(new Headers(headers), version));
});

test('unchanged catalog sends no conditional headers if the device has no snapshot', () => {
  assert.deepEqual(catalogVersionRequestHeaders(null), {});
  assert.deepEqual(catalogVersionRequestHeaders(undefined), {});
  assert.equal(clientHasCurrentCatalogVersion(new Headers(), version), false);
});

test('server can return 304 when standard HTTP header is dropped but app fallback survives', () => {
  const headers = new Headers({ 'X-HN-Catalog-Version': version });
  assert.ok(clientHasCurrentCatalogVersion(headers, version));
});

test('standard If-None-Match still works for other clients, old versions and older app builds', () => {
  assert.ok(clientHasCurrentCatalogVersion(new Headers({ 'If-None-Match': version }), version));
  assert.equal(clientHasCurrentCatalogVersion(new Headers({ 'If-None-Match': '"old"' }), version), false);
});

test('version mismatch does not skip reloading the authoritative full catalog', () => {
  const headers = new Headers({ 'If-None-Match': '"old"', 'X-HN-Catalog-Version': '"old"' });
  assert.equal(clientHasCurrentCatalogVersion(headers, version), false);
});

test('fallback changes neither authentication nor user content nor local photo cache', () => {
  const worker = readFileSync(new URL('../worker/index.ts', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
  assert.ok(worker.includes("import { clientHasCurrentCatalogVersion } from '../src/catalog-conditional-version';"));
  assert.ok(worker.includes("if (clientHasCurrentCatalogVersion(request.headers, etag)) {"));
  assert.ok(worker.includes('if (!authenticated) {'));
  assert.ok(main.includes("headers: catalogVersionRequestHeaders(localCatalog?.etag)"));
  assert.ok(main.includes("cache: 'no-store'"));
  assert.ok(worker.includes("return new Response(null, { status: 304, headers: { etag, 'cache-control': 'no-store' } });"));
  assert.ok(!helperSource.includes('localStorage'));
  assert.ok(!helperSource.includes('console.'));
});
