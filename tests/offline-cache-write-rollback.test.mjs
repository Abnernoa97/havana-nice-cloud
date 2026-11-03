import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

// Execute the actual canonical offline.ts helper, with synthetic Cache Storage.
// No accounts, browser IndexedDB, Drive, worker deployments or private photos.
const source = readFileSync(new URL('../src/offline.ts', import.meta.url), 'utf8');
const js = stripTypeScriptTypes(source, {mode:'strip'});
const {storeOfflineCacheCopyWithRollback, limitedImageBlob, planOfflineReconciliation} = await import(
  'data:text/javascript;base64,' + Buffer.from(js).toString('base64')
);
function fakeCache(pairs = {}) {
  const records = new Map(Object.entries(pairs).map(([key,value])=>[key,new Response(value)]));
  let onVerify;
  return {
    onVerify(cb) { onVerify = cb; },
    async match(url) { onVerify?.(url); return records.get(url)?.clone(); },
    async put(url,response) { records.set(url,response.clone()); },
    async delete(url) { return records.delete(url); },
  };
}
const url='/api/media/synthetic-photo/thumbnail';

test('successful replacement persists the new copy and exactly one receipt',async()=>{
  const cache=fakeCache({[url]:'old'}),controller=new AbortController();
  const previous=await cache.match(url);let receipts=0;
  const ok=await storeOfflineCacheCopyWithRollback(
    cache,url,new Response('new'),previous,async()=>{receipts++;},controller.signal
  );
  assert.equal(ok,true);
  assert.equal(await (await cache.match(url)).text(),'new');
  assert.equal(receipts,1);
});

test('abort after overwriting a stable thumbnail URL restores its old copy',async()=>{
  const cache=fakeCache({[url]:'old'}),controller=new AbortController();
  const previous=await cache.match(url);
  let receipts=0,reads=0;
  cache.onVerify(()=>{if(++reads===1)controller.abort();});
  const ok=await storeOfflineCacheCopyWithRollback(
    cache,url,new Response('new'),previous,async()=>{receipts++;},controller.signal
  );
  assert.equal(ok,false);
  assert.equal(await (await cache.match(url)).text(),'old');
  assert.equal(receipts,0);
});

test('failure to commit an IndexedDB receipt restores the previous thumbnail',async()=>{
  const cache=fakeCache({[url]:'old'}),controller=new AbortController();
  const previous=await cache.match(url);
  await assert.rejects(
    storeOfflineCacheCopyWithRollback(cache,url,new Response('new'),previous,
      async()=>{throw Error('offline_transaction_failed');},controller.signal),
    /offline_transaction_failed/
  );
  assert.equal(await (await cache.match(url)).text(),'old');
});

test('failed preview replacement removes only its unverified new URL',async()=>{
  const old='/api/media/synthetic-photo/preview?v=old';
  const fresh='/api/media/synthetic-photo/preview?v=new';
  const cache=fakeCache({[old]:'old'}),controller=new AbortController();
  await assert.rejects(
    storeOfflineCacheCopyWithRollback(cache,fresh,new Response('new'),undefined,
      async()=>{throw Error('offline_db_failure');},controller.signal),
    /offline_db_failure/
  );
  assert.equal(await cache.match(fresh),undefined);
  assert.equal(await (await cache.match(old)).text(),'old');
});

test('already cancelled sync leaves prepared content untouched',async()=>{
  const cache=fakeCache({[url]:'old'}),controller=new AbortController();
  const previous=await cache.match(url);let receipts=0;
  controller.abort();
  const ok=await storeOfflineCacheCopyWithRollback(
    cache,url,new Response('new'),previous,async()=>{receipts++;},controller.signal
  );
  assert.equal(ok,false);
  assert.equal(await (await cache.match(url)).text(),'old');
  assert.equal(receipts,0);
});

test('source retains one canonical receipt commit and no new cache store',()=>{
  assert.match(source,/const previousVerified = current\?\.url === url/);
  assert.match(source,/await storeOfflineCacheCopyWithRollback\(/);
  assert.match(source,/\(\) => setRecord\('files', receipt\)/);
  assert.match(source,/const CACHE = 'hn-cloud-private-photos-v1'/);
  assert.match(source,/const DATABASE = 'hn-cloud-private-offline-v1'/);
});

test('empty 200 image response never becomes a verified offline copy',async()=>{
  const response=new Response(new Uint8Array(0),{status:200,headers:{'content-type':'image/jpeg'}});
  await assert.rejects(limitedImageBlob(response,100),/offline_empty_image/);
});

test('valid image payload is accepted without rewriting or decoding bytes',async()=>{
  const payload=Uint8Array.from([0xff,0xd8,0xff,0xd9]);
  const response=new Response(payload,{headers:{'content-type':'image/jpeg'}});
  const saved=await limitedImageBlob(response,100);
  assert.equal(saved.size,4);
  assert.equal(saved.type,'image/jpeg');
  assert.deepEqual(new Uint8Array(await saved.arrayBuffer()),payload);
});

test('payload exceeding configured size remains rejected before cache overwrite',async()=>{
  const response=new Response(Uint8Array.from([1,2,3,4]),{headers:{'content-type':'image/jpeg'}});
  await assert.rejects(limitedImageBlob(response,3),/offline_media_too_large/);
});

const oldReceipt = (id,version='v1') => ({
  id, url:'/api/media/'+id.replace(/^thumbnail:|^preview:/,'')+'/'+(id.startsWith('thumbnail:')?'thumbnail':'preview'),
  version, bytes:5, verifiedAt:'synthetic',
});

test('no photos plus existing copies means hold, not destructive cleanup',()=>{
  const receipts=[oldReceipt('thumbnail:synthetic-photo'),oldReceipt('preview:synthetic-photo')];
  const plan=planOfflineReconciliation([],receipts);
  assert.equal(plan.hold,true);
  assert.deepEqual(plan.superseded,[]);
});

test('a genuinely empty catalog and no copies can complete normally',()=>{
  const plan=planOfflineReconciliation([],[]);
  assert.equal(plan.hold,false);
  assert.deepEqual(plan.superseded,[]);
});

test('partial nonempty catalog preserves receipts of missing photographs',()=>{
  const present={key:'photo-1',mimeType:'image/jpeg',uploadedAt:'v1'};
  const existing=[oldReceipt('thumbnail:photo-1'),oldReceipt('thumbnail:missing-photo')];
  const plan=planOfflineReconciliation([present],existing);
  assert.equal(plan.hold,false);
  assert.deepEqual(plan.superseded,[]);
});

test('unchanged canonical receipt remains prepared and is not cleaned',()=>{
  const item={key:'photo-2',mimeType:'image/jpeg',uploadedAt:'v1'};
  const receipt=oldReceipt('thumbnail:photo-2');
  assert.deepEqual(planOfflineReconciliation([item],[receipt]).superseded,[]);
});

test('positive version change selects only superseded receipts',()=>{
  const changed={key:'photo-3',mimeType:'image/jpeg',uploadedAt:'v2'};
  const previous=oldReceipt('thumbnail:photo-3','v1');
  const unrelated=oldReceipt('thumbnail:not-in-catalog');
  const plan=planOfflineReconciliation([changed],[previous,unrelated]);
  assert.deepEqual(plan.superseded,[previous]);
});

test('one canonical policy is called by both sync and cleanup paths',()=>{
  assert.equal(source.includes('shouldHoldOfflineCopiesForEmptyCatalog'),false);
  assert.equal(source.includes('shouldPruneOfflineReceipt'),false);
  const sync=source.slice(source.indexOf('export async function runOfflinePhotoSync('));
  const prune=source.slice(source.indexOf('export async function pruneOfflineFiles('),source.indexOf('export async function limitedImageBlob('));
  assert.match(sync,/if \(planOfflineReconciliation\(photos, \[\.\.\.entries\.values\(\)\]\)\.hold\)/);
  assert.match(prune,/const plan = planOfflineReconciliation\(items, await allEntries\(\)\);/);
  assert.match(prune,/if \(plan\.hold\) return;/);
  assert.match(prune,/for \(const entry of plan\.superseded\)/);
  assert.equal((prune.match(/await cache\.delete\(entry\.url\)/g)||[]).length,1);
});

