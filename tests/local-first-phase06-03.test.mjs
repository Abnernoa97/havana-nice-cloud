import assert from 'node:assert/strict';
import test from 'node:test';
import { CatalogRequestCoalescer } from '../src/catalog-request-coalescer-test-build.mjs';

test('parallel identical catalog requests share one network call and independent bodies', async () => {
  const c = new CatalogRequestCoalescer();
  let calls = 0;
  const fetcher = async () => { calls++; return new Response('same', {status: 200}); };
  const [a, b] = await Promise.all([
    c.request('/api/bootstrap', 'etag-one', fetcher),
    c.request('/api/bootstrap', 'etag-one', fetcher),
  ]);
  assert.equal(calls, 1);
  assert.equal(await a.text(), 'same');
  assert.equal(await b.text(), 'same');
});

test('invalidate makes an in-flight request ineligible for new readers', async () => {
  const c = new CatalogRequestCoalescer();
  let finish;
  const first = c.request('/api/bootstrap', 'old', () => new Promise(resolve => { finish = resolve; }));
  await Promise.resolve();
  c.invalidate();
  let fresh = 0;
  const second = c.request('/api/bootstrap', 'old', async () => {
    fresh++;
    return new Response('new');
  });
  finish(new Response('old'));
  await assert.rejects(first, /catalog_request_invalidated/);
  assert.equal(await (await second).text(), 'new');
  assert.equal(fresh, 1);
});

test('different ETags do not share a request', async () => {
  const c = new CatalogRequestCoalescer();
  let calls = 0;
  const fetcher = async () => {calls++; return new Response('ok');};
  await Promise.all([c.request('/api/bootstrap','a',fetcher),c.request('/api/bootstrap','b',fetcher)]);
  assert.equal(calls, 2);
});

test('failed request can be retried', async () => {
  const c = new CatalogRequestCoalescer();
  await assert.rejects(c.request('/api/bootstrap',null,async () => { throw new Error('network'); }));
  const result = await c.request('/api/bootstrap',null,async () => new Response('recovered'));
  assert.equal(await result.text(),'recovered');
});
