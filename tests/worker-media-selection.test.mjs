import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('worker/media-selection.ts');
const { normalizeMediaGroupRequest, normalizeMediaMoveRequest, validateMediaGroupCatalog, mediaMoveTargetExists } = await import(
  'data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(source, { mode: 'strip' })).toString('base64')
);

test('media/group preserves unique keys, exact source-key bytes, and trimmed target', () => {
  const input = Object.freeze({
    keys: ['a', 'a', 'b', ' b ', '', '   ', 8, null],
    targetKey: ' target ',
  });
  const result = normalizeMediaGroupRequest(input);
  assert.deepEqual(result, { keys: ['a', 'b', ' b '], targetKey: 'target' });
  assert.equal(input.keys.length, 8, 'the normalized payload must never mutate its source');
  assert.deepEqual(normalizeMediaGroupRequest({keys:['  a  '],targetKey:'a'}), {
    keys:['  a  '],targetKey:'a',
  }, 'legacy rule does not silently trim media keys');
});

test('media/group rejects identical target, missing records, and more than 500 unique keys', () => {
  for (const value of [
    null, undefined, {},
    {keys:null,targetKey:'a'},
    {keys:[],targetKey:'a'},
    {keys:['x'],targetKey:'x'},
    {keys:['x'],targetKey:' '},
    {keys:['x'],targetKey:undefined},
    {keys:['x'],targetKey:23},
    {keys:['  '],targetKey:'valid'},
    {keys:Array.from({length:501},(_,i)=>'k'+i),targetKey:'target'},
  ]) assert.equal(normalizeMediaGroupRequest(value), null);
  assert.equal(normalizeMediaGroupRequest({
    keys:Array.from({length:501},()=> 'same'),targetKey:'target',
  }).keys.length,1, 'deduplicate BEFORE enforcing the group cap');
});

test('media/move preserves duplicates, first 500 limit, and absent destination = root', () => {
  const req = {keys:['a','a',' b ','',null,4],folderKey:' dest '};
  assert.deepEqual(normalizeMediaMoveRequest(req),{
    keys:['a','a',' b '],folderKey:'dest',
  });
  assert.deepEqual(normalizeMediaMoveRequest({keys:['a'],folderKey:null}),{
    keys:['a'],folderKey:null,
  });
  assert.deepEqual(normalizeMediaMoveRequest({keys:['a'],folderKey:'  '}),{
    keys:['a'],folderKey:null,
  });
  assert.deepEqual(normalizeMediaMoveRequest({keys:['a'],folderKey:42}),{
    keys:['a'],folderKey:null,
  });
  assert.equal(normalizeMediaMoveRequest({keys:Array.from({length:501},()=> 'same')}),null,
    'unlike grouping, media/move counts repeated keys toward the 500 limit');
  assert.equal(normalizeMediaMoveRequest({keys:Array.from({length:500},()=> 'same')}).keys.length,500);
});

test('media/move preserves invalid-selection errors before any catalog read or writes', () => {
  for (const value of [
    null, undefined, {},
    {keys:null}, {keys:[]}, {keys:[null,'  ',5]},
    {keys:Array.from({length:501},(_,i)=>'k'+i)},
  ]) assert.equal(normalizeMediaMoveRequest(value),null);
  const worker=readWorkerImplementation();
  const a=worker.indexOf("if (url.pathname === '/api/media/group' && request.method === 'POST')");
  const b=worker.indexOf("if (url.pathname === '/api/media/move' && request.method === 'POST')");
  const c=worker.indexOf("if (url.pathname === '/api/media')",b);
  const group=worker.slice(a,b),move=worker.slice(b,c);
  assert.ok(a>=0 && b>a && c>b);
  assert.match(group,/normalizeMediaGroupRequest\(body\)/);
  assert.match(group,/invalid_media_group/);
  assert.match(group,/await store\.getMedia\(targetKey\)/);
  assert.match(group,/await store\.moveMedia\(moveKeys, folder\.key\)/);
  assert.match(group,/await store\.deleteFolders\(\[folder\.key\]\)/);
  assert.match(move,/normalizeMediaMoveRequest\(body\)/);
  assert.match(move,/invalid_media_selection/);
  assert.match(move,/await store\.moveMedia\(keys, folderKey\)/);
  assert.ok(move.indexOf("if (!parsed)")<move.indexOf("googleStore(env)"));
  assert.match(worker,/if \(!authenticated\) \{/);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
});

test('catalog validation preserves missing media precedence before parent mismatch', () => {
  const keys=['a','b'];
  const sources=[{folderKey:'folder-a'},{folderKey:'folder-b'}];
  const target={folderKey:'folder-a',trashedAt:null};
  assert.deepEqual(validateMediaGroupCatalog(keys,sources,target),{
    error:'media_must_share_parent',status:409,
  });
  assert.deepEqual(validateMediaGroupCatalog(keys,sources.slice(0,1),target),{
    error:'media_not_found',status:404,
  });
  assert.deepEqual(validateMediaGroupCatalog(keys,sources,null),{
    error:'media_not_found',status:404,
  });
  assert.deepEqual(validateMediaGroupCatalog(keys,sources,{...target,trashedAt:'2026-11-01'}),{
    error:'media_not_found',status:404,
  });
  assert.deepEqual(validateMediaGroupCatalog(keys,[{folderKey:'folder-a'},{folderKey:'folder-a'}],target),{
    parentKey:'folder-a',
  });
  assert.deepEqual(validateMediaGroupCatalog(['a'],[{folderKey:null}],{folderKey:null}),{
    parentKey:null,
  });
  assert.deepEqual(sources,[{folderKey:'folder-a'},{folderKey:'folder-b'}]);
});

test('move target membership validates exact IDs with no catalog mutations', () => {
  const folders=[{key:'album'},{key:'other'}];
  assert.equal(mediaMoveTargetExists(null,folders),true);
  assert.equal(mediaMoveTargetExists('album',folders),true);
  assert.equal(mediaMoveTargetExists(' album ',folders),false);
  assert.equal(mediaMoveTargetExists('missing',folders),false);
  assert.deepEqual(folders,[{key:'album'},{key:'other'}]);
});

test('catalog validation still belongs to authorized route, before any media-group writes', () => {
  const worker=readWorkerImplementation();
  const a=worker.indexOf("if (url.pathname === '/api/media/group' && request.method === 'POST')");
  const b=worker.indexOf("if (url.pathname === '/api/media/move' && request.method === 'POST')");
  const group=worker.slice(a,b);
  const move=worker.slice(b,worker.indexOf("if (url.pathname === '/api/media')",b));
  assert.match(group,/validateMediaGroupCatalog\(keys, sourceItems, target\)/);
  assert.match(group,/return json\(\{ error: catalogValidation\.error \}, \{ status: catalogValidation\.status \}\)/);
  assert.match(move,/folderKey && !await store\.getFolder\(folderKey\)/);
  assert.doesNotMatch(move,/store\.listFolders\(/);
  assert.match(move,/return json\(\{ error: 'folder_not_found' \}, \{ status: 400 \}\)/);
  assert.match(group,/await store\.registerFolder\(folder\)/);
  assert.match(group,/await store\.moveMedia\(moveKeys, folder\.key\)/);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
});

test('SQL07C destination validation executes actual route using one exact folder read, root uses none',async()=>{
 const worker=readWorkerImplementation();
 const a=worker.indexOf("if (url.pathname === '/api/media/move' && request.method === 'POST')");
 const b=worker.indexOf("    if (url.pathname === '/api/audio' || url.pathname.startsWith('/api/audio/')) {",a);
 assert.ok(a>=0&&b>a);
 const code=stripTypeScriptTypes('async function run(normalizeMediaMoveRequest,googleStore,json,request,url,env){'+worker.slice(a,b)+'}',{mode:'strip'});
 const run=new Function(code+';return run;')();
 const folders=new Map(Array.from({length:162},(_,i)=>['f'+i,{key:'f'+i}]));
 let reads=0,moves=0;
 const store={getFolder:async key=>{reads++;return folders.get(key)??null;},listFolders:async()=>{throw Error('unexpected folder scan');},moveMedia:async(keys,folderKey)=>{moves++;return keys.map(key=>({key,folderKey}));}};
 const json=(data,options)=>({data,status:options?.status??200});
 const call=body=>run(normalizeMediaMoveRequest,()=>store,json,new Request('https://test.invalid/api/media/move',{method:'POST',body:JSON.stringify(body)}),new URL('https://test.invalid/api/media/move'),{});
 const keys=Array.from({length:400},(_,i)=>'media-'+i);
 assert.equal((await call({keys,folderKey:'f161'})).data.items.length,400);
 assert.equal(reads,1);assert.equal(moves,1);
 assert.equal((await call({keys:['a'],folderKey:'missing'})).status,400);
 assert.equal(reads,2);assert.equal(moves,1);
 assert.equal((await call({keys:['a'],folderKey:null})).status,200);
 assert.equal(reads,2);assert.equal(moves,2);
 assert.equal((await call({keys:[],folderKey:'f0'})).status,400);
 assert.equal(reads,2);assert.equal(moves,2);
});
