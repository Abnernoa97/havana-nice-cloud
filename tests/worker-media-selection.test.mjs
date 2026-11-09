import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('worker/media-selection.ts');
const { normalizeMediaGroupRequest, normalizeMediaMoveRequest } = await import(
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
  const worker=read('worker/index.ts');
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
