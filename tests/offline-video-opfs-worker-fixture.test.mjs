import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const browser=read('scripts/opfs-browser-qa.mjs');
const worker=read('scripts/opfs-worker-fixture.mjs');

test('dedicated worker is synthetic and isolated from production',()=>{
  assert.match(browser,/opfs-worker-fixture\.js/);
  assert.match(browser,/new Worker/);
  assert.match(browser,/report\.worker\?\.success,true/);
  assert.match(worker,/navigator\.storage\.getDirectory\(\)/);
  assert.match(worker,/createSyncAccessHandle/);
  assert.match(worker,/handle\.write\(bytes, \{at:0\}\)/);
  assert.match(worker,/handle\.flush\(\)/);
  assert.match(worker,/handle\.close\(\)/);
  assert.match(worker,/root\.removeEntry\(dirName, \{recursive:true\}\)/);
  assert.match(worker,/crypto\.randomUUID\(\)/);
  assert.doesNotMatch(worker,/fetch\(|\/api\/|localStorage|indexedDB|caches\.|worker\/index|\\.mp4/);
  for(const module of ['src/app/App.tsx','src/features/offline/engine.ts','public/sw.js']) {
    assert.doesNotMatch(module==='src/app/App.tsx'?readAppImplementation():read(module),/opfs-worker-fixture/);
  }
});
