import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const app=read('src/app/App.tsx');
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

test('independent restore and permanent deletion error/verification logic stays in App',()=>{
  assert.equal((app.match(/postCloudMutation\('\/api\/trash\/restore', \{ keys: chunk \}\)\.catch\(\(\) => null\)/g)||[]).length,1);
  assert.equal((app.match(/postCloudMutation\('\/api\/trash\/delete', \{ keys: chunk \}\)\.catch\(\(\) => null\)/g)||[]).length,1);
  assert.doesNotMatch(app,/fetch\('\/api\/trash\/(?:restore|delete)'/);
  assert.match(app,/error: 'restore_failed'/);
  assert.match(app,/error: 'delete_failed'/);
  assert.match(app,/validateMediaMutationBatch\(await response\.json\(\)\.catch\(\(\) => null\), chunk, 'deletedKeys'\)/);
  assert.match(app,/removeConfirmedDeletedOfflineCopies\(confirmedPhotos\)/);
  assert.match(app,/data\.restored\.some\(\(item\) => !item \|\| !chunk\.includes\(item\.key\)\)/);
  assert.match(app,/data\.failed\.some\(\(item\) => !item \|\| !chunk\.includes\(item\.key\)\)/);
});
