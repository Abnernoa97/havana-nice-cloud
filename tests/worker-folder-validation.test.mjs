import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('worker/folder-validation.ts');
const {
  folderParentChangeError,
  buildFolderReorderProjection,
} = await import(
  'data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(source, { mode: 'strip' })).toString('base64')
);
const folder = (key, parentKey = null, sortOrder = 0) =>
  ({ key, parentKey, sortOrder, name: key, manualParent: false });

test('folder cycles and missing parents preserve original 400 reasons', () => {
  const catalog = [
    folder('root'),
    folder('child', 'root'),
    folder('grandchild', 'child'),
    folder('other'),
  ];
  assert.equal(folderParentChangeError('root', 'root', catalog), 'folder_cycle_not_allowed');
  assert.equal(folderParentChangeError('root', 'child', catalog), 'folder_cycle_not_allowed');
  assert.equal(folderParentChangeError('root', 'grandchild', catalog), 'folder_cycle_not_allowed');
  assert.equal(folderParentChangeError('child', 'grandchild', catalog), 'folder_cycle_not_allowed');
  assert.equal(folderParentChangeError('root', 'missing', catalog), 'parent_folder_not_found');
  assert.equal(folderParentChangeError('child', 'other', catalog), null);
  assert.equal(folderParentChangeError('root', null, catalog), null);
  assert.equal(folderParentChangeError('child', 'root', catalog), null);
});

test('legacy malformed cyclic ancestors retain old safe termination semantics', () => {
  const catalog = [folder('a','b'),folder('b','a'),folder('detached')];
  const snapshot = JSON.stringify(catalog);
  assert.equal(folderParentChangeError('detached','a',catalog),null);
  assert.equal(folderParentChangeError('b','a',catalog),'folder_cycle_not_allowed');
  assert.equal(JSON.stringify(catalog),snapshot,'read-only validation never modifies catalog');
});

test('reorder retains sibling membership, exact keys, duplicate-key filtering and order', () => {
  const catalog = [folder('one','root',7),folder('two','root',3),
    folder('elsewhere',null,4),folder('three','root',10)];
  const before = JSON.stringify(catalog);
  const input = {parentKey: ' root ', orderedKeys: ['three','one','one','two']};
  assert.deepEqual(buildFolderReorderProjection(input,catalog),[
    {...catalog[3],sortOrder:0},
    {...catalog[0],sortOrder:1},
    {...catalog[1],sortOrder:2},
  ]);
  assert.equal(JSON.stringify(catalog),before);
  assert.equal(JSON.stringify(input),JSON.stringify({parentKey:' root ',orderedKeys:['three','one','one','two']}));
});

test('invalid reorder fails closed and never writes partial ordering', () => {
  const catalog = [folder('one','root'),folder('two','root'),folder('other',null)];
  const invalid = [
    {parentKey:'root',orderedKeys:['one']},
    {parentKey:'root',orderedKeys:['one','missing']},
    {parentKey:'root',orderedKeys:['one','other']},
    {parentKey:'root',orderedKeys:['one',' one ']}, // old API did not trim ordered keys
    {parentKey:'root',orderedKeys:[null,'one',{}]},
    {parentKey:'root',orderedKeys:null},
  ];
  for (const body of invalid) assert.equal(buildFolderReorderProjection(body,catalog),null);
  assert.deepEqual(buildFolderReorderProjection({parentKey:'empty',orderedKeys:[]},catalog),[]);
  assert.deepEqual(buildFolderReorderProjection({parentKey:'empty',orderedKeys:['ignored']},catalog),null);
  assert.deepEqual(buildFolderReorderProjection({orderedKeys:['other']},catalog),[
    {...catalog[2],sortOrder:0},
  ]);
});

test('Worker remains sole owner of authorized catalog reads, writes, errors and folder deletion', () => {
  const worker = read('worker/index.ts');
  assert.match(worker,/const parentError = folderParentChangeError\(key, parentKey, folders\)/);
  assert.match(worker,/return json\(\{ error: parentError \}, \{ status: 400 \}\)/);
  assert.match(worker,/const updated = buildFolderReorderProjection\(body, folders\)/);
  assert.match(worker,/return json\(\{ error: 'invalid_folder_order' \}, \{ status: 400 \}\)/);
  assert.match(worker,/await store\.updateFolders\(updated\)/);
  assert.match(worker,/await store\.deleteFolders\(\[\.\.\.deleteKeys\]\)/);
  assert.match(worker,/if \(!authenticated\) \{/);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
});
