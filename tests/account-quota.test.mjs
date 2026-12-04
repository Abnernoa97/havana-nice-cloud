import assert from 'node:assert/strict';
import { googleQuotaChanged, mergeGoogleQuotaObservation } from '../worker/account-quota-test-build.mjs';
const same = { quotaLimit: 1000, quotaUsage: 100 };
assert.equal(googleQuotaChanged(same, { ...same }), false, 'identical quota must not write');
assert.equal(googleQuotaChanged({ quotaLimit: null, quotaUsage: null }, { quotaLimit: null, quotaUsage: null }), false);
assert.equal(googleQuotaChanged({ quotaLimit: 0, quotaUsage: 0 }, { quotaLimit: 0, quotaUsage: 0 }), false);
assert.equal(googleQuotaChanged(same, { quotaLimit: 1000, quotaUsage: 101 }), true, 'usage change must persist');
assert.equal(googleQuotaChanged(same, { quotaLimit: 2000, quotaUsage: 100 }), true, 'limit change must persist');
assert.equal(googleQuotaChanged(same, { quotaLimit: null, quotaUsage: 100 }), true, 'unknown limit must persist');
assert.equal(googleQuotaChanged(same, { quotaLimit: 1000, quotaUsage: null }), true, 'unknown usage must persist');
console.log('Quota no-op test passed: unchanged data does not trigger catalog mutation.');


const observed={id:'g',email:'x',refreshToken:'original',connectedAt:'old',quotaLimit:1000,quotaUsage:100};
const next={quotaLimit:1000,quotaUsage:200};
assert.deepEqual(mergeGoogleQuotaObservation({...observed,lastSyncAt:'new'},observed,next),
 {...observed,lastSyncAt:'new',...next});
assert.equal(mergeGoogleQuotaObservation(undefined,observed,next),null);
assert.equal(mergeGoogleQuotaObservation({...observed,refreshToken:'new'},observed,next),null);
assert.equal(mergeGoogleQuotaObservation({...observed,lastOAuthAuthorizationAt:'new'},observed,next),null);
assert.equal(mergeGoogleQuotaObservation({...observed,quotaUsage:150},observed,next),null);
assert.equal(mergeGoogleQuotaObservation(observed,observed,{quotaLimit:1000,quotaUsage:100}),null);
