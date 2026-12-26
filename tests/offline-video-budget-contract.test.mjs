import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('tests/fixtures/opfs/video-budget.ts');
const mod=await import('data:text/javascript;base64,'+
  Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));
const evaluate=mod.evaluateSharedOfflineBudget;
const MiB=1024**2, GiB=1024**3;
const sample={
  expectedNewVideoBytes:500*MiB,
  photoCacheVerifiedBytes:500*MiB,
  opfsCompleteVerifiedBytes:1024*MiB,
  opfsPartialVerifiedBytes:128*MiB,
  configuredOfflineLimitBytes:5*GiB,
  // This origin usage already includes all photo/video bytes plus other UI/IDB.
  originUsageEstimateBytes:3*GiB,
  originQuotaEstimateBytes:10*GiB,
};

test('the one configured offline budget includes real photos + full/partial OPFS videos',()=>{
  const s=evaluate(sample);
  assert.equal(s.allowed,true);
  assert.equal(s.reason,'ready');
  assert.equal(s.accountedOfflineBytes,1652*MiB);
  assert.equal(s.remainingConfiguredBytes,5*GiB-1652*MiB);
  assert.equal(s.remainingOriginEstimateBytes,7*GiB-128*MiB);
});

test('never double-count photos against total origin usage',()=>{
  const s=evaluate({...sample,configuredOfflineLimitBytes:10*GiB,
    originUsageEstimateBytes:9*GiB,originQuotaEstimateBytes:10*GiB,
    expectedNewVideoBytes:800*MiB});
  assert.equal(s.allowed,true); // 1024 - 128 MiB reserve = 896 MiB
});

test('denies over-configured limit, complete/partial bytes count against same cap',()=>{
  const s=evaluate({...sample,configuredOfflineLimitBytes:2*GiB,
    expectedNewVideoBytes:500*MiB});
  assert.equal(s.allowed,false);
  assert.equal(s.reason,'configured-limit');
});

test('denies estimated origin exhaustion with a reserve',()=>{
  const s=evaluate({...sample,originUsageEstimateBytes:9*GiB,
    originQuotaEstimateBytes:10*GiB,expectedNewVideoBytes:900*MiB});
  assert.equal(s.allowed,false);
  assert.equal(s.reason,'origin-quota');
  assert.equal(s.remainingOriginEstimateBytes,896*MiB);
});

test('refuses missing/invalid data rather than faking permission to download',()=>{
  for(const changes of [
    {originUsageEstimateBytes:null},
    {originQuotaEstimateBytes:null},
    {originUsageEstimateBytes:Infinity},
    {originQuotaEstimateBytes:10},
    {originUsageEstimateBytes:1000,originQuotaEstimateBytes:500},
  ]){
    const res=evaluate({...sample,...changes});
    assert.equal(res.allowed,false);
  }
  for(const changes of [
    {expectedNewVideoBytes:0},
    {expectedNewVideoBytes:-1},
    {photoCacheVerifiedBytes:NaN},
    {opfsCompleteVerifiedBytes:2**54},
    {reserveForBrowserBytes:-5},
  ]){
    const s=evaluate({...sample,...changes});
    assert.equal(s.allowed,false);
    assert.equal(s.reason,'invalid-input');
  }
});

test('pure architecture does not read sensitive data or mutate the production app',()=>{
  assert.doesNotMatch(source,/fetch\(|getDirectory\(|\\.write\(|\\.delete\(|localStorage|indexedDB|cookies|\/api\/media/);
  for (const file of ['src/app/App.tsx','src/features/offline/engine.ts','public/sw.js']){
    assert.doesNotMatch(file==='src/app/App.tsx'?readAppImplementation():read(file),/video-budget/);
  }
});
