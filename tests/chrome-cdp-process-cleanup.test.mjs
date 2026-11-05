import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source=readFileSync('scripts/chrome-cdp.mjs','utf8');

test('Chromium waits for real browser exit before cleaning ephemeral profile',()=>{
  assert.match(source,/function waitForBrowserClose\(child,timeoutMs\)/);
  assert.match(source,/child\.kill\('SIGTERM'\)/);
  assert.match(source,/child\.kill\('SIGKILL'\)/);
  assert.match(source,/await removeBrowserProfile\(profile\)/);
  assert.match(source,/await waitForBrowserClose\(child,1600\)/);
  assert.match(source,/--disable-dev-shm-usage/);
  assert.match(source,/for\(let i=0;i<300;i\+\+\)/);
  assert.match(source,/if\(closed\)break/);
});

test('transient filesystem cleanup races do not override real QA assertions',()=>{
  assert.match(source,/\['ENOTEMPTY','EBUSY','EPERM'\]/);
  assert.match(source,/rmSync\(profile,\{recursive:true,force:true,maxRetries:10,retryDelay:150\}\)/);
  assert.match(source,/console\.warn\('Chromium temporary profile cleanup still busy/);
  assert.match(source,/if\s*\(!\/No Chrome page target at CDP port\/\.test\(String\(error\)\)/);
  assert.match(source,/assert\.ok\(tab\?\.webSocketDebuggerUrl/);
  assert.match(source,/throw Error\('DOM readiness timeout:/);
});
