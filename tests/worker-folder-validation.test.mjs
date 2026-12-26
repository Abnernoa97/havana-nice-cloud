import { readWorkerImplementation } from './helpers/worker-source.mjs';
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
  normalizeFolderCreateInput, normalizeFolderUpdateInput, normalizeFolderGroupKeys,
  buildFolderReparentProjection,
  compareFolderDisplayOrder, projectSortedCatalogFolders,
  buildHiddenDriveFolderWrites, projectHiddenDriveFolderIds,
  projectFolderStorageWrites, projectFolderStorageDeleteKeys,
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
  const worker = readWorkerImplementation();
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
  const worker = readWorkerImplementation();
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


test('folder create, update and group input normalization preserves original acceptance rules', () => {
  assert.deepEqual(normalizeFolderCreateInput({name:'  Gallery  ',parentKey:'  parent  '}),{
    name:'Gallery',parentKey:'parent',
  });
  assert.deepEqual(normalizeFolderCreateInput({name:'  ',parentKey:'  '}),{
    name:'',parentKey:null,
  });
  assert.deepEqual(normalizeFolderCreateInput(null),{name:undefined,parentKey:null});
  const prior={name:'Old',parentKey:'parent'};
  assert.deepEqual(normalizeFolderUpdateInput(null,prior),{
    name:'Old',hasParentKey:false,parentKey:'parent',
  });
  assert.deepEqual(normalizeFolderUpdateInput({name:' New '},prior),{
    name:'New',hasParentKey:false,parentKey:'parent',
  });
  assert.deepEqual(normalizeFolderUpdateInput({parentKey:null},prior),{
    name:'Old',hasParentKey:true,parentKey:null,
  });
  assert.deepEqual(normalizeFolderUpdateInput({parentKey:''},prior),{
    name:'Old',hasParentKey:true,parentKey:null,
  });
  assert.deepEqual(normalizeFolderUpdateInput({name:42,parentKey:7},prior),{
    name:'Old',hasParentKey:true,parentKey:null,
  });
  assert.deepEqual(normalizeFolderGroupKeys({sourceKey:' A ',targetKey:' B '}),{
    sourceKey:'A',targetKey:'B',
  });
  assert.deepEqual(normalizeFolderGroupKeys({sourceKey:3,targetKey:null}),{
    sourceKey:'',targetKey:'',
  });
  assert.deepEqual(prior,{name:'Old',parentKey:'parent'});
});

test('reparenting prepares sorted target siblings and update only, never writing storage', () => {
  const one={...folder('one','old',4),name:'before',manualParent:false};
  const later={...folder('later','dest',20),name:'after'};
  const sooner={...folder('sooner','dest',5),name:'after'};
  const other=folder('unaffected','old',8);
  const catalog=[one,later,sooner,other];
  const snapshot=JSON.stringify(catalog);
  const r=buildFolderReparentProjection(one,'renamed','dest',true,catalog,
    (a,b)=>a.sortOrder-b.sortOrder);
  assert.equal(r.parentChanged,true);
  assert.deepEqual(r.updated,{...one,name:'renamed',parentKey:'dest',manualParent:true,sortOrder:2});
  assert.deepEqual(r.updates,[
    {...sooner,sortOrder:0},
    {...later,sortOrder:1},
    r.updated,
  ]);
  assert.equal(JSON.stringify(catalog),snapshot);
});

test('rename without moving keeps original manualParent and emits one update', () => {
  const orig={...folder('one','old',9),manualParent:false};
  const catalog=[orig,folder('two','old',12)];
  for (const hasParentKey of [false,true]) {
    const r=buildFolderReparentProjection(orig,'new','old',hasParentKey,catalog,
      (a,b)=>a.sortOrder-b.sortOrder);
    assert.equal(r.parentChanged,false);
    assert.deepEqual(r.updated,{...orig,name:'new',parentKey:'old'});
    assert.deepEqual(r.updates,[r.updated]);
  }
  const r=buildFolderReparentProjection(orig,'new',null,true,catalog,
    (a,b)=>a.sortOrder-b.sortOrder);
  assert.equal(r.parentChanged,true);
  assert.equal(r.updated.parentKey,null);
  assert.equal(r.updated.manualParent,true);
  assert.equal(r.updated.sortOrder,0);
  assert.deepEqual(r.updates,[r.updated]);
});

test('authenticated worker owns both reparent mutation routes and all write operations', () => {
  const worker=readWorkerImplementation();
  assert.match(worker,/normalizeFolderCreateInput\(body\)/);
  assert.match(worker,/normalizeFolderUpdateInput\(body, existing\)/);
  assert.match(worker,/normalizeFolderGroupKeys\(body\)/);
  assert.match(worker,/buildFolderReparentProjection\(/);
  assert.match(worker,/if \(parentChanged\) \{\s*await store\.updateFolders\(updates\)/);
  assert.match(worker,/else \{\s*await store\.updateFolder\(updated\)/);
  assert.match(worker,/return json\(\{ folder: updated \}\)/);
  assert.match(worker,/await store\.registerFolder\(record\)/);
  assert.match(worker,/await store\.updateFolders\(grouping\.updates\)/);
  assert.match(worker,/await store\.deleteFolders\(\[\.\.\.deleteKeys\]\)/);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(|\blocalStorage\b/);
});

test('canonical folder comparator preserves finite order, missing-order and name tie rules', () => {
  const originals = [
    {key:'later',name:'Zeta',sortOrder:9},
    {key:'unranked-z',name:'Zebra',sortOrder:undefined},
    {key:'first',name:'Alpha',sortOrder:0},
    {key:'unranked-a',name:'Alpha',sortOrder:NaN},
    {key:'same-order-b',name:'Bravo',sortOrder:3},
    {key:'same-order-a',name:'Alpha',sortOrder:3},
    {key:'infinite',name:'Zero',sortOrder:Infinity},
  ];
  const state=JSON.stringify(originals);
  const ordered=[...originals].sort(compareFolderDisplayOrder);
  assert.deepEqual(ordered.map(v=>v.key),[
    'first','same-order-a','same-order-b','later',
    'unranked-a','unranked-z','infinite',
  ]);
  assert.equal(JSON.stringify(originals),state);
  assert.equal(compareFolderDisplayOrder({name:'z',sortOrder:4},{name:'a',sortOrder:4}),
    'z'.localeCompare('a'));
});

test('the Durable Object and every folder route reuse the same pure display comparator', () => {
  const worker=readWorkerImplementation();
  assert.match(read('worker/catalog/folder-routes.ts'),/import \{[^\n]*\bcompareFolderDisplayOrder\b[^\n]*\} from '\.\.\/folder-validation'/);
  assert.equal((worker.match(/function compareFolderDisplayOrder/g)||[]).length,0);
  assert.equal((worker.match(/compareFolderDisplayOrder/g)||[]).length,3);
  assert.match(worker,/return projectSortedCatalogFolders\(/);
  assert.match(worker,/buildFolderGroupProjection\([\s\S]*?wrapperDraft, compareFolderDisplayOrder/);
  assert.match(worker,/buildFolderReparentProjection\([\s\S]*?folders, compareFolderDisplayOrder/);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
});

test('catalog folders retain exact parent-first and locale-sensitive legacy order', () => {
  const catalog = [
    {...folder('child-z','parent',3),name:'Zeta'},
    {...folder('root-b',null,2),name:'Beta'},
    {...folder('unranked','parent'),name:'Zulu',sortOrder:undefined},
    {...folder('child-a','parent',3),name:'Alpha'},
    {...folder('root-a',null,1),name:'Alpha'},
    {...folder('other','secondary',1),name:'Other'},
    {...folder('infinite','parent'),name:'Middle',sortOrder:Infinity},
  ];
  const original=JSON.stringify(catalog);
  // This is the prior Durable Object sort, deliberately reproduced verbatim.
  const legacy=[...catalog].sort((a,b)=>{
    const parentCompare=(a.parentKey??'').localeCompare(b.parentKey??'');
    return parentCompare || compareFolderDisplayOrder(a,b);
  });
  const ordered=projectSortedCatalogFolders(catalog);
  assert.deepEqual(ordered,legacy);
  assert.deepEqual(ordered.map(x=>x.key),[
    'root-a','root-b','child-a','child-z','infinite','unranked','other',
  ]);
  assert.notStrictEqual(ordered,catalog,'projection returns a new array');
  assert.equal(JSON.stringify(catalog),original,'stored records and original order are untouched');
  assert.deepEqual(projectSortedCatalogFolders([]),[]);
});

test('catalog folder projection preserves stable ties and original record references', () => {
  const records=[
    {...folder('first','same',5),name:'Identical'},
    {...folder('second','same',5),name:'Identical'},
    {...folder('third','same',5),name:'Identical'},
  ];
  const out=projectSortedCatalogFolders(records);
  assert.deepEqual(out.map(x=>x.key),['first','second','third']);
  for(let i=0;i<records.length;i++)assert.strictEqual(out[i],records[i]);
});

test('hidden Drive folder write projection preserves original qualifying keys and values', () => {
  const folders=[
    {source:'google-drive',sourceAccountId:'acc:1',sourceRemoteId:'remote:one',key:'a'},
    {source:'app',sourceAccountId:'acc:1',sourceRemoteId:'native',key:'b'},
    {source:'google-drive',sourceAccountId:'acc:1',sourceRemoteId:'',key:'c'},
    {source:'google-drive',sourceAccountId:'',sourceRemoteId:'remote',key:'d'},
    {source:'google-drive',sourceAccountId:'acc:1',sourceRemoteId:'remote:one',key:'e'},
    {source:'google-drive',sourceAccountId:'acc:2',sourceRemoteId:'second',key:'f'},
  ];
  const before=JSON.stringify(folders);
  const writes=buildHiddenDriveFolderWrites(folders,'hidden-drive-folder:');
  assert.deepEqual(writes,{
    'hidden-drive-folder:acc:1:remote:one':true,
    'hidden-drive-folder:acc:2:second':true,
  });
  assert.equal(Object.keys(writes).length,2,'duplicate folder identifiers produce one write');
  assert.equal(JSON.stringify(folders),before,'original records remain untouched');
  assert.deepEqual(buildHiddenDriveFolderWrites([],'hidden-drive-folder:'),{});
});

test('hidden Drive folder key projection preserves prefix slicing, insertion order and dedupe', () => {
  const prefix='hidden-drive-folder:account:';
  const raw=[
    prefix+'folder:2',
    prefix+'folder:1',
    prefix+'folder:2',
    prefix+'',
  ];
  const output=projectHiddenDriveFolderIds(raw,prefix);
  assert.deepEqual([...output],['folder:2','folder:1','']);
  assert.deepEqual([...projectHiddenDriveFolderIds([],prefix)],[]);
  assert.deepEqual(raw,[
    prefix+'folder:2',prefix+'folder:1',prefix+'folder:2',prefix+'',
  ]);
});

test('hidden Drive folder persistence stays exclusively with the Durable Object', () => {
  const worker=readWorkerImplementation();
  const start=worker.indexOf('  async markDriveFoldersHidden(');
  const end=worker.indexOf('  async getAutoDriveSyncCutoff(',start);
  assert.ok(start>0&&end>start);
  const section=worker.slice(start,end);
  assert.match(section,/this\.driveRunCache\.clear\(\)/);
  assert.match(section,/buildHiddenDriveFolderWrites\(folders, HIDDEN_DRIVE_FOLDER_PREFIX\)/);
  assert.match(section,/if \(Object\.keys\(updates\)\.length\)/);
  assert.match(section,/if \(Object\.keys\(updates\)\.length\) \{\s*await this\.writeFolderCatalog\(updates\)/);
  const owner=worker.slice(worker.indexOf('  protected async writeFolderCatalog('),worker.indexOf('  async registerFolder('));
  assert.match(owner,/await writeFolderStructure\(this.ctx.storage,CATALOG_REVISION_KEY,writes,this.env\?\.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1'\)/);
  assert.ok(owner.indexOf('await writeFolderStructure(')<owner.indexOf('this.notifyCatalogChanged()'));
  assert.match(section,/this\.ctx\.storage\.list\(\{ prefix \}\)/);
  assert.match(section,/projectHiddenDriveFolderIds\(entries\.keys\(\), prefix\)/);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
});

test('bulk folder write projection preserves exact storage prefixes and last duplicate wins', () => {
  const records=[
    {...folder('one',null,0),name:'original'},
    {...folder('two','one',1),name:'child'},
    {...folder('one',null,2),name:'replacement'},
  ];
  const original=JSON.stringify(records);
  const writes=projectFolderStorageWrites(records,'folder:');
  assert.deepEqual(Object.keys(writes),['folder:one','folder:two']);
  assert.strictEqual(writes['folder:one'],records[2]);
  assert.strictEqual(writes['folder:two'],records[1]);
  assert.equal(JSON.stringify(records),original);
  assert.deepEqual(projectFolderStorageWrites([],'folder:'),{});
});

test('bulk folder delete projection preserves legacy deduplication, order, and truthy filter', () => {
  const keys=['two','','one','two','', '  ','one','three'];
  const before=JSON.stringify(keys);
  const projected=projectFolderStorageDeleteKeys(keys,'folder:');
  assert.deepEqual(projected,['folder:two','folder:one','folder:  ','folder:three']);
  assert.equal(JSON.stringify(keys),before);
  assert.deepEqual(projectFolderStorageDeleteKeys([],'folder:'),[]);
  assert.deepEqual(projectFolderStorageDeleteKeys(['',''],'folder:'),[]);
});

test('Durable Object still owns all bulk folder storage writes, deletes and revisions', () => {
  const worker=readWorkerImplementation();
  const start=worker.indexOf('  async updateFolders(');
  const end=worker.indexOf('  async listFolders(',start);
  assert.ok(start>0&&end>start);
  const section=worker.slice(start,end);
  assert.equal((section.match(/this\.driveRunCache\.clear\(\)/g)||[]).length,2);
  assert.match(section,/if \(!records\.length\) return;/);
  assert.match(section,/projectFolderStorageWrites\(records, FOLDER_PREFIX\)/);
  assert.match(section,/await this\.writeFolderCatalog\(writes\)/);
  assert.match(section,/projectFolderStorageDeleteKeys\(keys, FOLDER_PREFIX\)/);
  assert.match(section,/if \(!storageKeys\.length\) return;/);
  assert.match(section,/await this\.writeFolderCatalog\(storageKeys\)/);
  assert.equal((section.match(/await this\.writeFolderCatalog\(/g)||[]).length,2);
  const owner=worker.slice(worker.indexOf('  protected async writeFolderCatalog('),worker.indexOf('  async registerFolder('));
  assert.match(owner,/await writeFolderStructure\(this.ctx.storage,CATALOG_REVISION_KEY,writes,this.env\?\.CATALOG_DURABLE_HISTORY_WRITE_ENABLED==='1'\)/);
  assert.ok(owner.indexOf('await writeFolderStructure(')<owner.indexOf('this.notifyCatalogChanged()'));
  const history=read('worker/catalog-durable-history.ts');
  assert.match(history,/if\(Array.isArray\(writes\)\)await tx.delete\(writes\);else await tx.put\(writes\)/);
  assert.match(history,/if\(enabled\)await storage.transaction\(async tx=>\{await mutate\(tx\);await writeAtomicStructureRevision/);
  assert.match(history,/else\{await mutate\(storage\);await storage.put\(revisionKey,crypto.randomUUID\(\)\);\}/);
  assert.doesNotMatch(source,/\bfetch\(|\bcaches\.|\bindexedDB\b|\.storage\.|getByName\(|\.put\(|\.delete\(/);
});
