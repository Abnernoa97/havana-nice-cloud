import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source=read('src/features/gallery/catalog.ts');
const app=readAppImplementation();
const actions=read('src/features/gallery/folder-actions.ts');
const {replaceFolderByKey}=await import('data:text/javascript;base64,'+
  Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));

test('same map replacement for drag, rename, move and their rollback paths',()=>{
  const original=[{key:'A',name:'One'},{key:'B',name:'Two'},{key:'C',name:'Three'}];
  const optimistic={...original[1],name:'Moved',parentKey:'A'};
  const next=replaceFolderByKey(original,'B',optimistic);
  assert.notEqual(next,original);
  assert.equal(next[0],original[0]);
  assert.equal(next[1],optimistic);
  assert.equal(next[2],original[2]);
  assert.equal(original[1].name,'Two');
  const restored=replaceFolderByKey(next,'B',original[1]);
  assert.equal(restored[1],original[1]);
  assert.equal(restored[0],original[0]);
  assert.equal(restored[2],original[2]);
});

test('missing key and duplicated input keys preserve original Array.map semantics',()=>{
  const items=[{key:'A'},{key:'B'},{key:'A'}];
  const copy=replaceFolderByKey(items,'absent',{key:'absent'});
  assert.notEqual(copy,items);
  assert.deepEqual(copy,items);
  assert.equal(copy[0],items[0]);
  const update={key:'A',updated:true};
  const twice=replaceFolderByKey(items,'A',update);
  assert.equal(twice[0],update);
  assert.equal(twice[1],items[1]);
  assert.equal(twice[2],update);
});

test('App uses one pure folder catalog helper for one optimistic, confirmation and rollback path',()=>{
  assert.equal(((app+actions).match(/replaceFolderByKey\(current, /g)||[]).length,3);
  assert.equal((app.match(/import \{[^}]*replaceFolderByKey[^}]*\} from '..\/features\/gallery\/catalog'/g)||[]).length,0);
  assert.equal((actions.match(/import \{[^}]*replaceFolderByKey[^}]*\} from '\.\/catalog'/g)||[]).length,1);
  assert.equal((app.match(/createFolderActions\(\{/g)||[]).length,1);
  assert.equal((source.match(/function replaceFolderByKey</g)||[]).length,1);
  assert.doesNotMatch(source.slice(source.indexOf('/** The same identity-preserving replacement')),/fetch\(|indexedDB|caches\.|setTimeout|localStorage|window\./);
});
