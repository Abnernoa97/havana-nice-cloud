import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const counter = readFileSync(new URL('../src/cloud-activity.ts', import.meta.url), 'utf8');
const report = readFileSync(new URL('../src/UnifiedCloudDiagnostics.tsx', import.meta.url), 'utf8');
const region = main.slice(
  main.indexOf("recordCloudActivity('bootstrapRequests');"),
  main.indexOf("if (bootstrapResponse?.status === 304 && localCatalog)")
);

test('existing If-None-Match condition is still submitted from the local catalog', () => {
  assert.ok(region.includes("headers: localCatalog?.etag ? { 'If-None-Match': localCatalog.etag } : {}"));
});

test('the existing 304 and 200 outcome counters are not replaced', () => {
  assert.ok(region.includes("recordCloudActivity('bootstrapNotModified')"));
  assert.ok(region.includes("recordCloudActivity('bootstrapFullResponse')"));
});

test('HTTP 2xx reports same, changed or absent ETag without logging actual values', () => {
  assert.ok(region.includes("const responseEtag = bootstrapResponse.headers.get('etag')"));
  assert.ok(region.includes("if (!responseEtag) recordCloudActivity('bootstrapFullMissingResponseEtag')"));
  assert.ok(region.includes("else if (localCatalog?.etag === responseEtag) recordCloudActivity('bootstrapFullMatchingEtag')"));
  assert.ok(region.includes("else if (localCatalog?.etag) recordCloudActivity('bootstrapFullChangedEtag')"));
  assert.equal((region.match(/recordCloudActivity\('bootstrapFullMatchingEtag'\)/g) ?? []).length, 1);
  assert.equal((region.match(/recordCloudActivity\('bootstrapFullChangedEtag'\)/g) ?? []).length, 1);
});

test('all three new outcomes are declared in local telemetry and exported to reports', () => {
  for (const event of ['bootstrapFullMatchingEtag','bootstrapFullChangedEtag','bootstrapFullMissingResponseEtag']) {
    assert.ok(counter.includes("'" + event + "'"), event + ' missing from local counter');
    assert.ok(report.includes(event + ':'), event + ' missing from diagnostic labels');
    assert.ok(report.includes("'" + event + "'"), event + ' missing from report group');
  }
});

test('no new server route or mutating API is required for diagnostic classification', () => {
  assert.ok(region.includes("fetch('/api/bootstrap'"));
  assert.ok(region.includes("cache: 'no-store'"));
  assert.ok(!region.includes('console.log(responseEtag)'));
});
