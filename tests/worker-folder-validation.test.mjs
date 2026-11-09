import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('worker/folder-validation.ts');
const {
  folderParentChangeError,
  buildFolderReorderProjection,
  nextFolderSiblingOrder,
  buildFolderGroupProjection,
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


test('new folders and media-group folders share the same legacy sibling-order rules', () => {
  const folders = [
    folder('first', 'parent', -4),
    folder('second', 'parent', 12),
    folder('unrelated', null, 90),
    { ...folder('missing', 'no-numbers'), sortOrder: undefined },
    folder('invalid', 'no-numbers', NaN),
  ];
  const before = JSON.stringify(folders);
  assert.equal(nextFolderSiblingOrder(folders, 'parent'), 13);
  assert.equal(nextFolderSiblingOrder(folders, null), 91);
  assert.equal(nextFolderSiblingOrder(folders, 'no-numbers'), undefined);
  assert.equal(nextFolderSiblingOrder(folders, 'nonexistent'), undefined);
  assert.equal(JSON.stringify(folders), before);
});

test('folder grouping preserves explicit order, wrapper position, 201 response and exact writes', () => {
  const data = [
    folder('a', null, 7),
    folder('b', null, 9),
    folder('c', null, 12),
    folder('d', null, 20),
    folder('unrelated', 'other', 5),
  ];
  const before = JSON.stringify(data);
  const wrapper = { ...folder('wrapper', null), name:'Nueva carpeta', createdAt:'2026-11-09T00:00:00Z' };
  const compare = (a,b) => a.sortOrder - b.sortOrder;
  const result = buildFolderGroupProjection(
    data, data[2], data[0], ['d','c','a','b'], wrapper, compare,
  );
  assert.deepEqual(result.folder,{...wrapper,sortOrder:1});
  assert.deepEqual(result.children,[
    {...data[2],parentKey:'wrapper',sortOrder:0,manualParent:true},
    {...data[0],parentKey:'wrapper',sortOrder:1,manualParent:true},
  ]);
  assert.deepEqual(result.updates,[
    {...data[3],sortOrder:0},
    {...wrapper,sortOrder:1},
    {...data[1],sortOrder:2},
    ...result.children,
  ]);
  assert.equal(JSON.stringify(data),before,'no catalog record can be mutated by projection');
  assert.equal(wrapper.sortOrder,0,'wrapper argument is also unchanged');
  assert.deepEqual(Object.keys(result).sort(),['children','folder','updates']);
});

test('invalid requested folder order preserves original sorted-sibling fallback', () => {
  const data = [
    folder('later','parent',9),
    folder('first','parent',1),
    folder('third','parent',15),
    folder('other',null,2),
  ];
  const compare = (a,b) => a.sortOrder - b.sortOrder;
  const draft = {...folder('wrapper','parent'),name:'Nueva carpeta'};
  const result = buildFolderGroupProjection(
    data,data[0],data[2],['later','other','third'],draft,compare,
  );
  assert.deepEqual(result.updates.map(x=>x.key),['first','wrapper','later','third']);
  assert.equal(result.folder.sortOrder,1);
  assert.deepEqual(result.children.map(x=>x.key),['later','third']);
  assert.equal(data[0].parentKey,'parent');
  assert.equal(data[2].parentKey,'parent');
});

test('grouping two folders never changes unrelated siblings or emits partial writes', () => {
  const data = [folder('left','root',1),folder('right','root',2),folder('other','other',3)];
  const result = buildFolderGroupProjection(
    data,data[0],data[1],null,folder('wrapper','root'),
    (a,b) => a.sortOrder - b.sortOrder,
  );
  assert.deepEqual(result.updates.map(x=>x.key),['wrapper','left','right']);
  assert.equal(result.updates.some(x=>x.key==='other'),false);
  assert.equal(result.folder.parentKey,'root');
  assert.deepEqual(result.children.map(x=>x.manualParent),[true,true]);
});

test('grouping remains in one authenticated route, with no helper-side writes', () => {
  const worker = read('worker/index.ts');
  assert.equal((worker.match(/nextFolderSiblingOrder\(folders, parentKey\)/g)||[]).length,2);
  assert.match(worker,/const grouping = buildFolderGroupProjection\(/);
  assert.match(worker,/await store\.updateFolders\(grouping\.updates\)/);
  assert.match(worker,/folder: grouping\.folder,[\s\S]*children: grouping\.children/);
  assert.match(worker,/await store\.registerFolder\(record\)/);
  assert.match(worker,/await store\.registerFolder\(folder\)/);
  assert.match(worker,/await store\.moveMedia\(moveKeys, folder\.key\)/);
  assert.match(worker,/await store\.deleteFolders\(\[folder\.key\]\)/);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
});
