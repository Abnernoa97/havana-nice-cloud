import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const app=readAppImplementation();
const source=read('src/services/mutation-client.ts');
const {postCloudMutation}=await import('data:text/javascript;base64,'+
  Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));

test('restore and permanent delete reuse precisely the authenticated JSON transport',async()=>{
  const calls=[];
  const previous=globalThis.fetch;
  globalThis.fetch=(url,options)=>{calls.push({url,options});return Promise.resolve({ok:true});};
  try {
    await postCloudMutation('/api/trash/restore',{keys:['a','b']});
    await postCloudMutation('/api/trash/delete',{keys:['b']});
  }finally { globalThis.fetch=previous; }
  assert.deepEqual(calls.map(row=>row.url),['/api/trash/restore','/api/trash/delete']);
  assert.deepEqual(calls.map(row=>row.options),[
    {method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:'{"keys":["a","b"]}'},
    {method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:'{"keys":["b"]}'},
  ]);
});

test('restoration and permanent delete share transport but keep destructive barriers in App',()=>{
  const feature=read('src/features/trash/runTrashMutations.ts');
  assert.match(app,/await runTrashRestoreWrites\(uniqueKeys, restoredItems, failures\)/);
  assert.match(app,/await runConfirmedTrashDeleteWrites\(uniqueKeys, deletedKeys, failures\)/);
  assert.equal((feature.match(/postCloudMutation\('\/api\/trash\/restore', \{ keys: chunk \}\)\.catch\(\(\) => null\)/g)||[]).length,1);
  assert.equal((feature.match(/postCloudMutation\('\/api\/trash\/delete', \{ keys: chunk \}\)\.catch\(\(\) => null\)/g)||[]).length,1);
  assert.doesNotMatch(app,/fetch\('\/api\/trash\/(?:restore|delete)'/);
  assert.match(feature,/error: 'restore_failed'/);
  assert.match(feature,/error: 'delete_failed'/);
  assert.match(feature,/validateMediaMutationBatch\(await response\.json\(\)\.catch\(\(\) => null\), chunk, 'deletedKeys'\)/);
  assert.match(app,/removeConfirmedDeletedOfflineCopies\(confirmedPhotos\)/);
  assert.match(feature,/data\.restored\.some\(\(item\) => !item \|\| !chunk\.includes\(item\.key\)\)/);
  assert.match(feature,/data\.failed\.some\(\(item\) => !item \|\| !chunk\.includes\(item\.key\)\)/);
});

test('only confirmed server deletions reach device copy cleanup after offline sync settles',()=>{
  const feature=read('src/features/trash/runTrashMutations.ts');
  const start=app.indexOf('async function permanentlyDeleteTrashItems(');
  const end=app.indexOf('function confirmDeleteMedia()',start);
  const flow=app.slice(start,end);
  assert.match(flow,/if \(deletedKeys.length\) \{/);
  assert.match(flow,/await offlineSyncTaskRef.current\?\.catch/);
  assert.match(flow,/await offlineCatalogSaveRef.current.catch/);
  assert.match(flow,/const confirmed = new Set\(deletedKeys\)/);
  assert.match(flow,/const confirmedPhotos = originals.filter/);
  assert.match(flow,/await removeConfirmedDeletedOfflineCopies\(confirmedPhotos\)/);
  assert.match(flow,/await runConfirmedTrashDeleteWrites\(uniqueKeys, deletedKeys, failures\)/);
  assert.doesNotMatch(feature,/removeConfirmedDeletedOfflineCopies|clearOfflinePhotoCopies|clearAllOfflineData|indexedDB/);
  const queued=app.slice(app.indexOf('function queueMediaTrash('),app.indexOf('function trashExactDuplicateCopies('));
  assert.doesNotMatch(queued,/removeConfirmedDeletedOfflineCopies|clearAllOfflineData/);
});
