import test from 'node:test';
import { assertWorkerOwnership } from './helpers/worker-source.mjs';
test('Worker dispatch remains authenticated and all durable RPC methods retain their explicit owners',assertWorkerOwnership);
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
test('all three trash endpoints share exact legacy selection validation without trimming or reordering keys',()=>{
 const owner=readFileSync(new URL('../worker/catalog/trash-routes.ts',import.meta.url),'utf8');
 const section=owner.split('// region trash-selection\n')[1].split('// endregion trash-selection')[0].replace('export function','function');
 const select=new Function(stripTypeScriptTypes(section,{mode:'strip'})+'; return trashSelectionKeys;')();
 assert.deepEqual(select(null),[]);
 assert.deepEqual(select(['a',' a ','a','','   ',null,1,'b']),['a',' a ','b']);
 assert.equal(owner.match(/trashSelectionKeys\(body\?\.keys\)/g)?.length,3);
 assert.equal(owner.match(/keys.length > 500/g)?.length,1);
 assert.equal(owner.match(/keys.length > 30/g)?.length,2);
});
