import { readAppImplementation } from './helpers/app-source.mjs';
import { strippedOfflineEngineForLab } from './helpers/load-offline-engine.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

// Execute the actual canonical offline.ts helper, with synthetic Cache Storage.
// No accounts, browser IndexedDB, Drive, worker deployments or private photos.
const source = readFileSync(new URL('../src/features/offline/engine.ts', import.meta.url), 'utf8');
const receiptPolicy = readFileSync(new URL('../src/features/offline/receipt-policy.ts', import.meta.url), 'utf8');
const js = strippedOfflineEngineForLab();
const {storeOfflineCacheCopyWithRollback, limitedImageBlob, planOfflineReconciliation, isPreparedOfflineReceipt, accountedOfflineReceiptBytes} = await import(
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
  assert.match(prune,/if \(plan\.hold \|\| !isCurrent\(\)\) return false;/);
  assert.match(prune,/await removePlannedOfflineReceipts\(plan\.superseded, isCurrent\)/);
  const removal=source.slice(source.indexOf('async function removePlannedOfflineReceipts('),
    source.indexOf('/** Cleanup is permitted only after a fully completed sync. */'));
  assert.match(removal,/for \(const entry of entries\)/);
  assert.equal((removal.match(/await cache\.delete\(entry\.url\)/g)||[]).length,1);
  assert.match(removal,/await removeRecord\('files', entry\.id\)/);
});


const savedPhoto = (key,accountId='account-1',version='v1') => ({
  key,accountId,mimeType:'image/jpeg',uploadedAt:version,
});
const verifiedReceipt = (photo,kind='thumbnail') => ({
  id:kind+':'+photo.key,
  url:'/api/media/'+encodeURIComponent(photo.key)+'/'+kind+
    (kind==='preview'?'?v='+encodeURIComponent(photo.uploadedAt):''),
  version:photo.uploadedAt,bytes:10,verifiedAt:'test',
});

test('confirmed permanent delete removes only exact snapshot-account-version copies',()=>{
  const item=savedPhoto('confirmed-photo');
  const first=verifiedReceipt(item,'thumbnail'),second=verifiedReceipt(item,'preview');
  const other=verifiedReceipt(savedPhoto('unrelated-photo'));
  const plan=planOfflineReconciliation([item],[first,second,other],
    {deleted:[item],savedItems:[item]});
  assert.deepEqual(plan.confirmedDeleted,[first,second]);
  assert.equal(plan.superseded.length,0);
});

test('wrong account cannot authorize deletion even when media key matches',()=>{
  const item=savedPhoto('shared-key','account-A');
  const local=savedPhoto('shared-key','account-B');
  const plan=planOfflineReconciliation([local],[verifiedReceipt(local)],
    {deleted:[item],savedItems:[local]});
  assert.deepEqual(plan.confirmedDeleted,[]);
});

test('missing saved photo or stale version never removes offline bytes',()=>{
  const item=savedPhoto('photo-X','account-A','v2');
  const old=savedPhoto('photo-X','account-A','v1');
  const receipt=verifiedReceipt(old);
  assert.deepEqual(planOfflineReconciliation([old],[receipt],
    {deleted:[item],savedItems:[old]}).confirmedDeleted,[]);
  assert.deepEqual(planOfflineReconciliation([],[receipt],
    {deleted:[old],savedItems:[]}).confirmedDeleted,[]);
});

test('wrong receipt version cannot be removed after a confirmed deletion',()=>{
  const item=savedPhoto('photo-Z','account-A','v1');
  const changed=verifiedReceipt(item);
  changed.version='other-version';
  assert.deepEqual(planOfflineReconciliation([item],[changed],
    {deleted:[item],savedItems:[item]}).confirmedDeleted,[]);
});

test('partial catalog absent keys never become deletions without confirmation',()=>{
  const item=savedPhoto('still-saved');
  const receipt=verifiedReceipt(item);
  assert.deepEqual(planOfflineReconciliation([], [receipt]).confirmedDeleted,[]);
  assert.equal(planOfflineReconciliation([], [receipt]).hold,true);
});

test('permanent-delete integration requires server-confirmed deletedKeys and settles sync',()=>{
  const main=readAppImplementation();
  const start=main.indexOf('async function permanentlyDeleteTrashItems(keys: string[])');
  const end=main.indexOf('function confirmDeleteMedia()',start);
  assert.ok(start>=0 && end>start);
  const flow=main.slice(start,end);
  const transport=readFileSync(new URL('../src/features/trash/runTrashMutations.ts',import.meta.url),'utf8');
  assert.match(flow,/await runConfirmedTrashDeleteWrites\(uniqueKeys, deletedKeys, failures\)/);
  assert.match(transport,/accept\(await response\.json\(\)\.catch\(\(\) => null\), chunk\)/);
  assert.match(transport,/runTrashBatches\(uniqueKeys, '\/api\/trash\/delete', 'delete_failed', failures,/);
  assert.match(transport,/validateMediaMutationBatch\(payload, chunk, 'deletedKeys'\)/);
  assert.doesNotMatch(transport,/removeConfirmedDeletedOfflineCopies\(|clearAllOfflineData\(/);
  assert.match(flow,/if \(deletedKeys\.length\) \{/);
  assert.match(flow,/offlineAbortRef\.current\?\.abort\(\)/);
  assert.match(flow,/await offlineSyncTaskRef\.current\?\.catch\(/);
  assert.match(flow,/await offlineCatalogSaveRef\.current\.catch\(/);
  assert.match(flow,/const confirmed = new Set\(deletedKeys\)/);
  assert.match(flow,/await removeConfirmedDeletedOfflineCopies\(confirmedPhotos\)/);
  const trash=main.slice(main.indexOf('function queueMediaTrash('),main.indexOf('function trashExactDuplicateCopies('));
  assert.doesNotMatch(trash,/removeConfirmedDeletedOfflineCopies\(/);
});

test('one receipt validator rejects zero-byte legacy rows even if Cache Storage has URL',()=>{
  const item={key:'photo-1',mimeType:'image/jpeg',uploadedAt:'v1'};
  const url='/api/media/photo-1/thumbnail';
  const cached=new Set(['https://havana.test'+url]);
  const stored={id:'thumbnail:photo-1',url,version:'v1',bytes:0};
  assert.equal(isPreparedOfflineReceipt(item,'thumbnail',stored,cached,'https://havana.test/app'),false);
  assert.equal(isPreparedOfflineReceipt(item,'thumbnail',{...stored,bytes:1},cached,'https://havana.test/app'),true);
});

test('one receipt validator rejects malformed bytes, wrong version, absent copy and mismatched identity',()=>{
  const item={key:'photo-2',mimeType:'image/jpeg',uploadedAt:'v1'};
  const url='/api/media/photo-2/thumbnail';
  const cached=new Set(['https://havana.test'+url]);
  const valid={id:'thumbnail:photo-2',url,version:'v1',bytes:1500};
  for(const badBytes of [-1,NaN,Infinity,1.5,15728641]) {
    assert.equal(isPreparedOfflineReceipt(item,'thumbnail',{...valid,bytes:badBytes},cached,'https://havana.test/'),false);
  }
  assert.equal(isPreparedOfflineReceipt(item,'thumbnail',{...valid,version:'v0'},cached,'https://havana.test/'),false);
  assert.equal(isPreparedOfflineReceipt(item,'thumbnail',{...valid,id:'thumbnail:other'},cached,'https://havana.test/'),false);
  assert.equal(isPreparedOfflineReceipt(item,'thumbnail',{...valid,url:'/api/media/other/thumbnail'},cached,'https://havana.test/'),false);
  assert.equal(isPreparedOfflineReceipt(item,'thumbnail',valid,new Set(),'https://havana.test/'),false);
  assert.equal(isPreparedOfflineReceipt(item,'thumbnail',valid,cached,'https://havana.test/'),true);
});

test('versioned previews use same canonical verifier and never accept stale copies',()=>{
  const item={key:'photo+3',mimeType:'image/jpeg',uploadedAt:'v1',driveModifiedAt:'v2'};
  const url='/api/media/photo%2B3/preview?v=v2';
  const cached=new Set(['https://havana.test'+url]);
  const stored={id:'preview:photo+3',url,version:'v2',bytes:2048};
  assert.equal(isPreparedOfflineReceipt(item,'preview',stored,cached,'https://havana.test/'),true);
  assert.equal(isPreparedOfflineReceipt(item,'preview',{...stored,version:'v1'},cached,'https://havana.test/'),false);
});

test('progress totals and sync reuse use the one receipt validator, never inline duplicates',()=>{
  const progress=source.slice(source.indexOf('export function offlineProgressFromInventory('),
    source.indexOf('/**\n * One reconciliation policy for Smart Offline Sync'));
  const sync=source.slice(source.indexOf('export async function runOfflinePhotoSync('));
  assert.match(progress,/isPreparedOfflineReceipt\(target\.item,\s*target\.kind,\s*record,\s*cachedUrls,\s*location\.href\)/);
  assert.match(sync,/isPreparedOfflineReceipt\(task\.item,\s*task\.kind,\s*receipt,\s*cachedUrls,\s*location\.href\)/);
  assert.match(sync,/if \(nativeCopies\.has\(nativeKey\?\?\x27\x27\) \|\| \(!nativeWriter && webReady\)\)/);
  assert.equal((source.match(/export function isPreparedOfflineReceipt\(/g)||[]).length,1);
  // The second cache-key lookup snapshots a previous copy for rollback.
  // It must not be deleted merely to make the one receipt verifier test pass.
  assert.equal((receiptPolicy.match(/cachedUrls\.has\(new URL\(receipt\.url/g)||[]).length,1);
});

test('rejects a quietly truncated 200 response before publishing a receipt',async()=>{
  const incomplete=new Response(Uint8Array.from([0xff,0xd8,0xff]),{
    status:200,headers:{'content-type':'image/jpeg','content-length':'10'},
  });
  const cache=fakeCache({[url]:'known-good'}),old=await cache.match(url);
  let persisted=0;
  await assert.rejects(limitedImageBlob(incomplete,100),/offline_image_length_mismatch/);
  assert.equal(persisted,0);
  assert.equal(await (await cache.match(url)).text(),'known-good');
  assert.ok(old,'existing photo is untouched by validation failure');
});

test('complete unencoded 200 image with matching length remains accepted',async()=>{
  const bytes=Uint8Array.from([0xff,0xd8,0xff,0xd9]);
  const response=new Response(bytes,{
    headers:{'content-type':'image/jpeg','content-length':String(bytes.length)},
  });
  const blob=await limitedImageBlob(response,100);
  assert.equal(blob.size,bytes.length);
});

test('compressed response does not compare encoded transfer length to decoded size',async()=>{
  const decoded=Uint8Array.from([0xff,0xd8,0xff,0xd9]);
  const response=new Response(decoded,{
    headers:{'content-type':'image/jpeg','content-encoding':'gzip','content-length':'30'},
  });
  const blob=await limitedImageBlob(response,100);
  assert.equal(blob.size,decoded.length);
});

test('legacy response without Content-Length stays supported',async()=>{
  const bytes=Uint8Array.from([0xff,0xd8,0xff,0xd9]);
  const response=new Response(bytes,{headers:{'content-type':'image/jpeg'}});
  const blob=await limitedImageBlob(response,100);
  assert.equal(blob.size,bytes.length);
});

test('abort during asynchronous Cache Storage write restores previous verified body',async()=>{
  const cache=fakeCache({[url]:'old'}),controller=new AbortController();
  const previous=await cache.match(url);
  const originalPut=cache.put;
  let writes=0,commits=0;
  cache.put=async (key,value)=>{
    await originalPut(key,value);
    if(++writes===1) controller.abort();
  };
  const result=await storeOfflineCacheCopyWithRollback(cache,url,new Response('replacement'),previous,
    async()=>{commits++;},controller.signal);
  assert.equal(result,false);
  assert.equal(commits,0);
  assert.equal(await (await cache.match(url)).text(),'old');
  assert.equal(writes,2,'new write followed by restoration, no new cache');
});

test('quota accounting excludes evicted receipts without deleting or rewriting them',()=>{
  const url='/api/media/prepared/preview?v=v1';
  const receipt={url,bytes:2_000_000,version:'v1'};
  const all=new Set(['https://havana.test'+url]);
  assert.equal(accountedOfflineReceiptBytes(receipt,all,'https://havana.test/'),2_000_000);
  assert.equal(accountedOfflineReceiptBytes(receipt,new Set(),'https://havana.test/'),0);
  assert.equal(receipt.bytes,2_000_000,'offline receipt remains untouched');
});

test('quota accounting includes stale-but-present copies until replaced',()=>{
  const url='/api/media/past/preview?v=old';
  const receipt={url,bytes:500_000};
  const copies=new Set(['https://havana.test'+url]);
  assert.equal(accountedOfflineReceiptBytes(receipt,copies,'https://havana.test/'),500_000);
});

test('quota accounting cannot be poisoned by malformed legacy byte values',()=>{
  const url='/api/media/legacy/thumbnail';
  const cache=new Set(['https://havana.test'+url]);
  for(const bytes of [0,-1,NaN,Infinity,-Infinity,1.5,15*1024*1024+1,'100']) {
    assert.equal(accountedOfflineReceiptBytes({url,bytes},cache,'https://havana.test/'),0);
  }
  assert.equal(accountedOfflineReceiptBytes({url:'http://[',bytes:500},cache,'https://havana.test/'),0);
});

test('quota preflight, commit and already-prepared use the same physical accounting',()=>{
  const sync=source.slice(source.indexOf('export async function runOfflinePhotoSync('));
  assert.match(sync,/let bytes = \[\.\.\.entries\.values\(\)\]\.reduce\([\s\S]*accountedOfflineReceiptBytes\(record, cachedUrls, location\.href\)/);
  assert.match(sync,/const previouslyAccounted = accountedOfflineReceiptBytes\(current, cachedUrls, location\.href\)/);
  assert.equal((sync.match(/bytes - previouslyAccounted/g)||[]).length,2);
  assert.match(sync,/bytes \+= blob\.size - previouslyAccounted;/);
  assert.doesNotMatch(sync,/bytes - \(current\?\.bytes \|\| 0\)/);
  assert.match(receiptPolicy,/accountedOfflineReceiptBytes\(receipt, cachedUrls, baseHref\) > 0/);
});

test('the download loop revokes old completion but never writes success before cleanup',()=>{
  const sync=source.slice(source.indexOf('export async function runOfflinePhotoSync('),
    source.indexOf('async function clearOfflinePhotoCopiesUnlocked('));
  assert.match(sync,/const completed = !outOfSpace && !signal\.aborted && errors === 0;/);
  assert.match(sync,/await setRecord\('meta', \{ id: 'settings', \.\.\.settings, lastSyncedAt: null \}\);/);
  assert.equal((sync.match(/setRecord\('meta'/g)||[]).length,1,'only invalidation, no success stamp');
  assert.doesNotMatch(sync,/lastSyncedAt: new Date\(\)/);
});

test('single cleanup completion gate checks catalog freshness before delete and timestamp',()=>{
  const prune=source.slice(source.indexOf('export async function pruneOfflineFiles('),
    source.indexOf('export async function removeConfirmedDeletedOfflineCopies('));
  const deletion=prune.indexOf('await removePlannedOfflineReceipts(plan.superseded, isCurrent);');
  const stamp=prune.indexOf("await setRecord('meta', { id: 'settings', ...settings, lastSyncedAt: new Date().toISOString() });");
  assert.ok(deletion>=0 && stamp>deletion,'no timestamp before reconciled receipts');
  assert.match(prune,/if \(!isCurrent\(\)\) return false;/);
  assert.match(prune,/if \(plan\.hold \|\| !isCurrent\(\)\) return false;/);
  assert.match(prune,/if \(!settings\.enabled \|\| !isCurrent\(\)\) return false;/);
  assert.equal((source.match(/lastSyncedAt: new Date\(\)\.toISOString\(\)/g)||[]).length,1);
});

test('confirmed deletion shares physical cleanup but cannot set sync timestamp',()=>{
  const confirmed=source.slice(source.indexOf('export async function removeConfirmedDeletedOfflineCopies('),
    source.indexOf('export async function limitedImageBlob('));
  assert.match(confirmed,/return removePlannedOfflineReceipts\(plan\.confirmedDeleted\)/);
  assert.doesNotMatch(confirmed,/lastSyncedAt/);
  const remove=source.slice(source.indexOf('async function removePlannedOfflineReceipts('),
    source.indexOf('export async function pruneOfflineFiles('));
  assert.match(remove,/if \(!isCurrent\(\)\) break;/);
  assert.match(remove,/await cache\.delete\(entry\.url\);[\s\S]*await removeRecord\('files', entry\.id\);/);
});

test('the one main sync captures live read revision and rejects superseded cleanup',()=>{
  const main=readAppImplementation();
  const flow=readFileSync(new URL('../src/features/offline/runPhotoSync.ts',import.meta.url),'utf8');
  assert(main.includes('runPhotoSync(automatic, {'), 'App preserves one guarded Offline coordinator call');
  const verified=flow.indexOf('const liveItems = await loadPrivateData();');
  const snapshot=flow.indexOf('const syncCatalogVersion = privateDataReadVersionRef.current;');
  const downloaded=flow.indexOf('const result = await runOfflinePhotoSync(liveItems');
  const gate=flow.indexOf('await pruneOfflineFiles(liveItems, isCurrentSyncCatalog)');
  assert.ok(verified>=0 && snapshot>verified && downloaded>snapshot && gate>downloaded);
  assert.match(flow,/!controller\.signal\.aborted && privateDataReadVersionRef\.current === syncCatalogVersion/);
  assert.match(flow,/if \(controller\.signal\.aborted\)/);
  assert.match(flow,/result\.completed && result\.errors === 0 && !finalized/);
  assert.match(flow,/Biblioteca local actualizada\./);
  assert.doesNotMatch(flow,/await pruneOfflineFiles\(liveItems\);/);
});

test('new Drime photo copy verifies exact JPEG digest before durable commit',async()=>{
 const {verifyOfflinePhotoSource}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 const bytes=Uint8Array.of(255,216,1,2,255,217);
 const digest=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
 const valid=new Blob([bytes],{type:'image/jpeg'});
 assert.equal(await verifyOfflinePhotoSource(valid,{size:6,sha256:digest}),true);
 assert.equal(await verifyOfflinePhotoSource(valid,{size:6,sha256:'0'.repeat(64)}),false);
 assert.equal(await verifyOfflinePhotoSource(valid,{size:7,sha256:digest}),false);
 assert.equal(await verifyOfflinePhotoSource(new Blob([bytes],{type:'image/png'}),{size:6,sha256:digest}),false);
 assert.equal(await verifyOfflinePhotoSource(valid,undefined),true);
 assert.ok(source.indexOf('verifyOfflinePhotoSource(blob,source.expected)')<source.indexOf('const saved = await storeOfflineCacheCopyWithRollback('));
 assert.match(source,/if \(nativeCopies\.has\(nativeKey\?\?\x27\x27\) \|\| \(!nativeWriter && webReady\)\)/);
 assert.match(source,/source.preferDisplay\?null:await reuseSmall\(\)/);
 assert.match(source,/response.status===404&&source.preferDisplay&&source.fallback/);
});

test('manual sync exposes upload admission and keeps the exact local failure after overview refresh',async()=>{
  const file=readFileSync(new URL('../src/features/offline/runPhotoSync.ts',import.meta.url),'utf8');
  const body=file.replace(/^import[\s\S]*?;\n/gm,'');
  const shim=`
    const recordDiagnosticAction=()=>{};
    const canAutoSyncOnWifi=()=>true;
    const runOfflinePhotoSync=async()=>{throw Error('native_inventory_unconfirmed');};
  `;
  const {runPhotoSync}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(shim+body)).toString('base64'));
  let note='', detail=null, refreshes=0;
  const ref=current=>({current});
  const context={
    authenticated:true, uploading:true, offlineMode:false, mediaItems:[],
    offlineSyncActiveRef:ref(false), offlineAbortRef:ref(null),
    privateDataReadVersionRef:ref(1), offlineStats:null,
    setOfflineNote:value=>{note=value;},
    setOfflineSyncDetail:value=>{detail=value;},
    loadPrivateData:async()=>[],
    refreshOfflineOverview:async()=>{refreshes++;note='Inventario offline no confirmado.';},
  };
  await runPhotoSync(false,context);
  assert.match(note,/subida o recuperación activa/);
  assert.equal(refreshes,0);
  context.uploading=false;
  const previousWindow=globalThis.window;
  globalThis.window={};
  try {
    await runPhotoSync(false,context);
    assert.match(note,/inventario y preparación local: native_inventory_unconfirmed/);
    assert.equal(refreshes,1);
    assert.equal(detail,null);
    assert.equal(context.offlineSyncActiveRef.current,false);
    assert.equal(context.offlineAbortRef.current,null);
  } finally {
    if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;
  }
});
