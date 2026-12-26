import { readAppImplementation } from './helpers/app-source.mjs';
import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const retired=[
  'src/features/profile/HavanaNiceAppProfile.tsx',
  'src/styles/profile/havana-nice-app-profile.css',
  'worker/havana-v2-app-space.ts',
  'tests/havana-nice-app-profile.test.mjs',
  'tests/havana-v2-app-space.test.mjs',
];
const core=['src/app/App.tsx','worker/index.ts','src/app/main.tsx',
  '.github/workflows/havana-cloud-main-ci.yml'];

test('abandoned integration has no component, stylesheet, module, or legacy positive tests',()=>{
  for(const path of retired){
    assert.equal(existsSync(new URL('../'+path,import.meta.url)),false,'retired path exists: '+path);
  }
});
test('the only shipped backend and front-end have no reserved external application endpoint or UI',()=>{
  for(const path of core){
    const source=path==='src/app/App.tsx'?readAppImplementation():read(path);
    for(const dead of ['HavanaNiceAppProfile','havana-nice-app/status',
      'getHavanaNiceAppStatus','HAVANA_APP_MEDIA_PREFIX','havana-v2-app-space',
      'hnAppProfile','havana-nice-app-profile.css']){
      assert.equal(source.includes(dead),false,'legacy integration in '+path+': '+dead);
    }
  }
});
test('independent personal-cloud Drive, Offline and production security remain wired',()=>{
  const app=readAppImplementation();
  const worker=readWorkerImplementation();
  assert.match(readFileSync(new URL('../src/app/ProfileOverview.tsx', import.meta.url), 'utf8'),/<CloudflareUsage mediaItems=\{offline\.mediaItems\}\s*\/>/);
  assert.match(read('src/app/ProfileOverview.tsx'),/from '\.\.\/features\/offline\/OfflineProfileSection'/);
  assert.match(worker,/if \(!authenticated\)/);
  assert.match(worker,/\/api\/oauth\/google\/callback/);
  assert.match(read('worker/storage/gallery-core.ts'),/from '\.\.\/drive-run-cache'/);
  assert.match(read('src/app/main.tsx'),/serviceWorker\.register\('\/sw\.js',\s*\{\s*updateViaCache:\s*'none'/);
});
