import assert from 'node:assert/strict';
import { readCloudflareUsage, FREE_LIMITS } from '../worker/cloudflare-usage-test-build.mjs';

// No token: do not make a network request or invent usage.
globalThis.fetch = () => { throw Error('must not fetch without configuration'); };
const missing = await readCloudflareUsage({}, new Date('2026-10-12T02:00:00Z'));
assert.equal(missing.status, 'not_configured');
assert.equal(missing.days.length, 0);

const cred = {
  CF_ANALYTICS_TOKEN: 'read-only-test-token',
  CF_ANALYTICS_ACCOUNT_ID: 'a'.repeat(32),
  CF_ANALYTICS_NAMESPACE_ID: 'b'.repeat(32),
};
let count = 0;
globalThis.fetch = async (url, config) => {
  count++;
  assert.equal(url, 'https://api.cloudflare.com/client/v4/graphql');
  assert.equal(config.method, 'POST');
  assert.equal(config.headers.authorization, 'Bearer read-only-test-token');
  const query = JSON.parse(config.body).query;
  assert(query.includes('durableObjectsPeriodicGroups'));
  assert(query.includes('rowsRead rowsWritten'));
  assert(query.includes('date_geq: "2026-10-11"'));
  assert(query.includes('date_leq: "2026-10-12"'));
  return new Response(JSON.stringify({data: {viewer: {accounts: [{
    durableObjectsPeriodicGroups: [
      {dimensions: {date:'2026-10-12', namespaceId:'b'.repeat(32)}, sum:{rowsRead:34,rowsWritten:4}},
      {dimensions: {date:'2026-10-12', namespaceId:'c'.repeat(32)}, sum:{rowsRead:66,rowsWritten:1}},
      {dimensions: {date:'2026-10-11', namespaceId:'b'.repeat(32)}, sum:{rowsRead:5000000,rowsWritten:12000}},
    ],
  }]}}}), {status:200,headers:{'content-type':'application/json'}});
};
const usage = await readCloudflareUsage(cred, new Date('2026-10-12T02:10:00Z'));
assert.equal(usage.status, 'ready');
const today = usage.days.find(d=>d.date==='2026-10-12');
assert.equal(today.rowsRead, 34);
assert.equal(today.accountRowsRead, 100);
assert.equal(today.accountRowsWritten, 5);
assert.equal(usage.resetAt, '2026-10-13T00:00:00.000Z');
assert.equal(FREE_LIMITS.rowsRead, 5000000);
assert.equal(FREE_LIMITS.rowsWritten, 100000);
assert.equal(count, 1);
const again = await readCloudflareUsage(cred,new Date('2026-10-12T02:10:05Z'));
assert.equal(again.status,'ready');
assert.equal(count,1, '2-minute in-memory cache avoids repeated analytics fetches');
assert.equal(again.updatedAt,usage.updatedAt,'cached response must retain the actual consultation timestamp');
const forced = await readCloudflareUsage(cred,new Date('2026-10-12T02:10:06Z'),true);
assert.equal(count,2,'manual refresh must actually query Cloudflare again');
assert.equal(forced.updatedAt,'2026-10-12T02:10:06.000Z');
const afterForced = await readCloudflareUsage(cred,new Date('2026-10-12T02:10:07Z'));
assert.equal(count,2,'automatic refresh reuses the fresh result');
assert.equal(afterForced.updatedAt,forced.updatedAt);
assert(!JSON.stringify(usage).includes(cred.CF_ANALYTICS_TOKEN));
assert(!JSON.stringify(usage).includes(cred.CF_ANALYTICS_ACCOUNT_ID));
assert(!JSON.stringify(usage).includes(cred.CF_ANALYTICS_NAMESPACE_ID));

console.log('Read-only analytics tests passed, no secrets leaked.');
