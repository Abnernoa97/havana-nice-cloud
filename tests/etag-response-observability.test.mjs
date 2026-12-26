import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const main = readAppImplementation();
const counter = readFileSync(new URL('../src/services/cloud-activity.ts', import.meta.url), 'utf8');
const report = readFileSync(new URL('../src/features/profile/UnifiedCloudDiagnostics.tsx', import.meta.url), 'utf8');
const region = main.slice(
  main.indexOf("recordCloudActivity('bootstrapRequests');"),
  main.indexOf("if (bootstrapResponse?.status === 304 && verifiedLocalCatalog)")
);

test('conditional catalog version is submitted only from a verified local catalog', () => {
  assert.ok(region.includes("...catalogVersionRequestHeaders(verifiedLocalCatalog?.etag)"));
});

test('the existing 304 and 200 outcome counters are not replaced', () => {
  assert.ok(region.includes("recordCloudActivity('bootstrapNotModified')"));
  assert.ok(region.includes("recordCloudActivity('bootstrapFullResponse')"));
});

test('HTTP 2xx reports same, changed or absent ETag without logging actual values', () => {
  assert.ok(region.includes("const responseEtag = bootstrapResponse.headers.get('etag')"));
  assert.ok(region.includes("if (!responseEtag) recordCloudActivity('bootstrapFullMissingResponseEtag')"));
  assert.ok(region.includes("else if (verifiedLocalCatalog?.etag === responseEtag) recordCloudActivity('bootstrapFullMatchingEtag')"));
  assert.ok(region.includes("else if (verifiedLocalCatalog?.etag) recordCloudActivity('bootstrapFullChangedEtag')"));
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


test('accepted incremental and rejected incremental outcomes have separate local counters',()=>{
 for(const event of ['bootstrapDeltaResponse','bootstrapDeltaRejected']){
   assert.ok(region.includes("'"+event+"'"));
   assert.ok(counter.includes("'"+event+"'"));
   assert.ok(report.includes(event+':'));
 }
 assert.ok(region.includes('if (!negotiated.usedDelta)'));
});
