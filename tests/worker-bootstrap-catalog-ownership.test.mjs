import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const policy = read('worker/bootstrap-catalog.ts');
const code = stripTypeScriptTypes(policy, { mode: 'strip' });
const { classifyBootstrapStorageFailure, buildBootstrapCatalogIntegrity, buildBootstrapCatalogResponse } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
);

test('bootstrap error policy preserves all historical safe public categories', () => {
  const cases = [
    [new Error('free tier daily storage quota reached'), 'daily_quota'],
    [new Error('row.read.limit exceeded'), 'daily_quota'],
    [new Error('row.write.limit exceeded'), 'daily_quota'],
    [new Error('too many rows'), 'daily_quota'],
    [new Error('database or disk is full'), 'storage_full'],
    [new Error('SQLITE_FULL'), 'storage_full'],
    [new Error('too many concurrent reads; back off'), 'overloaded'],
    [{ overloaded: true }, 'overloaded'],
    [{ cause: new Error('daily quota') }, 'daily_quota'],
    [new Error('unclassified I/O failure'), 'storage_error'],
    [null, 'storage_error'],
    [undefined, 'storage_error'],
  ];
  for (const [input, expected] of cases) {
    assert.equal(classifyBootstrapStorageFailure(input), expected);
  }
});

test('quota precedence remains higher than overloaded and no internal error text escapes', () => {
  const secret = 'TOKEN_NEVER_RETURN_THIS';
  const error = Object.assign(new Error('quota exceeded ' + secret), {
    overloaded: true, cause: new Error('database or disk is full'),
  });
  assert.equal(classifyBootstrapStorageFailure(error), 'daily_quota');
  assert.equal(classifyBootstrapStorageFailure(new Error('database or disk is full ' + secret)), 'storage_full');
  assert.equal(classifyBootstrapStorageFailure({ overloaded: 1 }), 'overloaded');
  assert.ok(!classifyBootstrapStorageFailure(error).includes(secret));
});

test('catalog attestation retains exact etag slicing and item counts', () => {
  const etag = '"hn-catalog-rev-123"';
  const counts = Object.freeze({ accounts: 3, folders: 62, items: 3302 });
  const result = buildBootstrapCatalogIntegrity(etag, counts);
  assert.deepEqual(result, {
    consistent: true, revision: 'rev-123', accounts: 3, folders: 62, items: 3302,
  });
  assert.equal(Object.isFrozen(counts), true);
  assert.equal(buildBootstrapCatalogIntegrity('', { accounts: 0, folders: 0, items: 0 }).consistent, true);
});

test('worker retains auth, Drive and Durable Object ownership; pure policy has no I/O', () => {
  const worker = read('worker/index.ts');
  const sw = read('public/sw.js');
  const src = read('scripts/production-separation-audit.mjs');
  assert.match(worker, /if \(!authenticated\) \{/);
  assert.match(worker, /const revision = await store\.getCatalogRevision\(\)/);
  assert.match(worker, /if \(await store\.getCatalogRevision\(\) !== revision\)/);
  assert.match(worker, /await store\.listGoogleAccounts\(\)/);
  assert.match(worker, /await store\.listFolders\(\)/);
  assert.match(worker, /await store\.listMedia\(\)/);
  assert.match(worker, /classifyBootstrapStorageFailure\(error\)/);
  assert.match(worker, /buildBootstrapCatalogResponse\(\{/);
  assert.match(policy, /catalogIntegrity: buildBootstrapCatalogIntegrity\(etag,/);
  assert.match(worker, /clientHasCurrentCatalogVersion\(request\.headers, etag\)/);
  assert.match(sw, /const PHOTOS = 'hn-cloud-private-photos-v1'/);
  assert.doesNotMatch(policy, /fetch\(|\bindexedDB\b|\bcaches\.|getByName\(|\.storage\.|\.put\(|\.delete\(|localStorage/);
  assert.match(src, /"worker\/bootstrap-catalog\.ts":/);
});

test('bootstrap response preserves exact JSON shape, reference identity and integrity counts', () => {
  const etag = '"hn-catalog-2026-11-revision"';
  const google=Object.freeze({configured:true,callback:'https://example.invalid/api/oauth/google/callback',scope:'https://www.googleapis.com/auth/drive'});
  const accounts=Object.freeze([{id:'main',email:'test@example.invalid'}]);
  const folders=Object.freeze([{key:'folder-1',parentKey:null}]);
  const items=Object.freeze([{key:'photo-1'},{key:'photo-2'}]);
  const payload=buildBootstrapCatalogResponse(google,accounts,folders,items,etag);
  assert.deepEqual(Object.keys(payload),['google','accounts','folders','items','catalogIntegrity']);
  assert.deepEqual(payload.catalogIntegrity,{
    consistent:true,revision:'2026-11-revision',accounts:1,folders:1,items:2,
  });
  assert.strictEqual(payload.google,google);
  assert.strictEqual(payload.accounts,accounts);
  assert.strictEqual(payload.folders,folders);
  assert.strictEqual(payload.items,items);
  assert.equal(Object.isFrozen(accounts),true);
  assert.equal(Object.isFrozen(items),true);
  const empty=buildBootstrapCatalogResponse(
    {configured:false,callback:'https://example.invalid/api/oauth/google/callback',scope:'drive'},
    [],[],[],'"hn-catalog-empty"',
  );
  assert.deepEqual(empty.catalogIntegrity,{
    consistent:true,revision:'empty',accounts:0,folders:0,items:0,
  });
});

test('bootstrap route retains sole auth gate, conditional 304 and unchanged no-cache response headers', () => {
  const worker=read('worker/index.ts');
  const start=worker.indexOf("if (url.pathname === '/api/bootstrap' && request.method === 'GET')");
  const end=worker.indexOf("if (url.pathname === '/api/opfs/google/status')",start);
  const flow=worker.slice(start,end);
  assert.ok(start>0&&end>start);
  assert.match(worker,/if \(!authenticated\) \{/);
  assert.match(flow,/const revision = await store\.getCatalogRevision\(\)/);
  assert.match(flow,/if \(await store\.getCatalogRevision\(\) !== revision\)/);
  assert.match(flow,/clientHasCurrentCatalogVersion\(request\.headers, etag\)/);
  assert.match(flow,/status: 304, headers: \{ etag, 'cache-control': 'no-store' \}/);
  assert.match(flow,/buildBootstrapCatalogResponse\(\{/);
  assert.match(flow,/'cache-control': 'private, no-cache'/);
  assert.match(flow,/\}, accounts, folders, items, etag\)/);
  assert.doesNotMatch(policy,/\bfetch\(|\bindexedDB\b|\bcaches\.|getByName\(|\.storage\.|\.put\(|\.delete\(|localStorage/);
});


test('shared catalog push is authenticated, same-origin, read-only and after persisted revisions',()=>{
 const worker=read('worker/index.ts'),app=read('src/app/App.tsx');
 assert.match(worker,/ctx\.acceptWebSocket\(pair\[1\],\['catalog'\]\)/);
 assert.match(worker,/await isAuthenticated\(request,this.env\)/);
 assert.match(worker,/await this\.ctx\.storage\.put\(CATALOG_REVISION_KEY, crypto\.randomUUID\(\)\);\s+this\.notifyCatalogChanged\(\)/);
 assert.match(worker,/ws.send\('catalog-changed'\)/);
 assert.match(worker,/ws.close\(1008,'Read-only channel'\)/);
 assert.match(worker,/if\(done\)\{this\.driveRunCache\.clear\(\);this\.notifyCatalogChanged\(\);\}/);
 const route=worker.indexOf("if(url.pathname==='/api/catalog/events'");
 assert.ok(route>worker.indexOf('if (!authenticated) {'));
 assert.match(app,/event.data==='catalog-changed'\)queueRefresh\(\)/);
 assert.match(app,/showStorageInfo&&showTrash&&!trashBusy&&before!==liveCatalogRef.current\?\.etag\)void loadTrashItems\(\)/);
 assert.match(app,/window.clearInterval\(fallback\)/);
 assert.match(app,/window.removeEventListener\('offline',disconnect\)/);
});
