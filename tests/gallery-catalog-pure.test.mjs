import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { retainUnchangedCatalogRecords, compareFolderDisplayOrder, getFolderDescendantKeys, getFolderStats, buildAlbumCoverIndex, selectCurrentFolder, selectChildFolders, selectFolderMedia, selectGallerySearchResults, updateFolderSortOrder, buildOptimisticFolderMove, mergeGroupedFolderRecords } from '../src/gallery-catalog-pure-test-build.mjs';
const {buildMoveDestinationIndex, moveDestinationTrail, canConfirmMoveDestination}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync(new URL('../src/components/common/move-destination.ts', import.meta.url),'utf8'),{mode:'strip'})).toString('base64'));

test('unchanged catalog uses the identical list and record references', () => {
  const previous = [{ key: 'a', name: 'A', size: 100 }, { key: 'b', name: 'B', size: 200 }];
  const incoming = [{ key: 'a', name: 'A', size: 100 }, { key: 'b', name: 'B', size: 200 }];
  const result = retainUnchangedCatalogRecords(previous, incoming);
  assert.equal(result, previous);
  assert.equal(result[0], previous[0]);
  assert.equal(result[1], previous[1]);
  assert.notEqual(incoming, previous);
  assert.equal(retainUnchangedCatalogRecords(previous, previous), previous);
  const empty = [];
  assert.equal(retainUnchangedCatalogRecords(empty, []), empty);
});

test('catalog changes are immutable and reuse unchanged objects', () => {
  const a = { key: 'a', name: 'A', size: 10 };
  const b = { key: 'b', name: 'B', size: 20 };
  const old = [a, b];
  const changed = retainUnchangedCatalogRecords(old, [
    { ...a }, { key: 'b', name: 'B+', size: 20 },
  ]);
  assert.notEqual(changed, old);
  assert.equal(changed[0], a);
  assert.equal(changed[1].name, 'B+');
  assert.equal(old[1], b);
  const reordered = retainUnchangedCatalogRecords(old, [{ ...b }, { ...a }]);
  assert.notEqual(reordered, old);
  assert.equal(reordered[0], b);
  assert.equal(reordered[1], a);
  const removed = retainUnchangedCatalogRecords(old, [{ ...a }]);
  assert.deepEqual(removed, [a]);
  assert.equal(retainUnchangedCatalogRecords([], [a])[0], a);
});

test('catalog only reuses records with exactly matching fields', () => {
  const previous = [{ key: 'a', name: 'A', size: 10 }];
  const changed = retainUnchangedCatalogRecords(previous, [{ key: 'a', name: 'A', size: 10, modified: false }]);
  assert.notEqual(changed[0], previous[0]);
  assert.equal(changed[0].modified, false);
});

test('album display order respects numeric positions and falls back to names', () => {
  const folders = [
    { name: 'Zulu' },
    { name: 'Alpha', sortOrder: 2 },
    { name: 'Bravo', sortOrder: 1 },
    { name: 'Delta', sortOrder: null },
  ];
  const sorted = [...folders].sort(compareFolderDisplayOrder);
  assert.deepEqual(sorted.map(f => f.name), ['Bravo', 'Alpha', 'Delta', 'Zulu']);
  assert.deepEqual(folders.map(f => f.name), ['Zulu', 'Alpha', 'Bravo', 'Delta']);
  assert.equal(compareFolderDisplayOrder({ name: 'Beta', sortOrder: 1 }, { name: 'Alpha', sortOrder: 1 }) > 0, true);
  assert.equal(compareFolderDisplayOrder({ name: 'A', sortOrder: NaN }, { name: 'B', sortOrder: 0 }) > 0, true);
});

test('catalog pure functions remain separated from private or network services', () => {
  const source = readFileSync(new URL('../src/features/gallery/catalog.ts', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');
  assert.match(main, /from '\.\.\/features\/gallery\/catalog';/);
  assert.doesNotMatch(main, /function retainUnchangedCatalogRecords|function compareFolderDisplayOrder/);
  assert.match(source, /export function retainUnchangedCatalogRecords/);
  assert.match(source, /export function compareFolderDisplayOrder/);
  assert.doesNotMatch(source, /(?:fetch\(|localStorage|HavanaNative|\/api\/|setInterval|document\.)/);
});


test('nested album descendant and size selectors keep exact original BFS behavior and do not mutate', () => {
  const folders = [
    { key:'parent', parentKey:null, name:'Parent' },
    { key:'child', parentKey:'parent', name:'Child' },
    { key:'grand', parentKey:'child', name:'Grandchild' },
    { key:'other', parentKey:null, name:'Other' },
  ];
  const media = [
    { key:'a', folderKey:'parent', size:4 },
    { key:'b', folderKey:'child', size:7 },
    { key:'c', folderKey:'grand', size:9 },
    { key:'d', folderKey:'other', size:100 },
    { key:'e', folderKey:null, size:100 },
  ];
  assert.deepEqual([...getFolderDescendantKeys('parent',folders)],['child','grand']);
  assert.deepEqual(getFolderStats('parent',folders,media), {files:3,bytes:20,subfolders:2});
  assert.deepEqual(getFolderStats('missing',folders,media), {files:0,bytes:0,subfolders:0});
  assert.deepEqual(folders.map(f=>f.key),['parent','child','grand','other']);
  assert.equal(media[0].size,4);
});

test('album cover index still keeps only four newest direct and inherited covers, counts and cycle guard', () => {
  const folders=[{key:'root',parentKey:null},{key:'child',parentKey:'root'},{key:'leaf',parentKey:'child'}];
  const records=[1,2,3,4,5].map(i=>({key:'p'+i,folderKey:'leaf',size:i,uploadedAt:'2026-01-0'+i+'T12:00:00Z'}));
  const result=buildAlbumCoverIndex(folders,records);
  assert.deepEqual(result.directCovers.get('leaf').map(x=>x.key),['p5','p4','p3','p2']);
  assert.deepEqual(result.descendantCovers.get('root').map(x=>x.key),['p5','p4','p3','p2']);
  assert.deepEqual(result.descendantCovers.get('child').map(x=>x.key),['p5','p4','p3','p2']);
  assert.equal(result.directCounts.get('leaf'),5);
  assert.equal(result.childCounts.get('root'),1);
  assert.equal(result.childCounts.get('child'),1);
  const cyclic=[{key:'a',parentKey:'b'},{key:'b',parentKey:'a'}];
  const cycle=buildAlbumCoverIndex(cyclic,[{key:'q',folderKey:'a',uploadedAt:'2026-01-01T00:00:00Z'}]);
  assert.deepEqual(cycle.descendantCovers.get('b').map(x=>x.key),['q']);
  assert.equal(cycle.descendantCovers.has('a'),false);
  assert.deepEqual(records.map(x=>x.key),['p1','p2','p3','p4','p5']);
});

test('single owner for album aggregation and folder size in catalog, not App', () => {
  const app=readFileSync(new URL('../src/app/App.tsx',import.meta.url),'utf8');
  const catalog=readFileSync(new URL('../src/features/gallery/catalog.ts',import.meta.url),'utf8');
  for(const name of ['getFolderDescendantKeys','getFolderStats','buildAlbumCoverIndex']) {
    assert.match(catalog,new RegExp('export function '+name+'\\('));
    assert.doesNotMatch(app,new RegExp('function '+name+'\\('));
  }
  const hook = readFileSync(new URL('../src/features/gallery/useGalleryCatalogView.ts',import.meta.url),'utf8');
  assert.match(app,/useGalleryCatalogView\(\{/);
  assert.match(hook,/buildAlbumCoverIndex\(folders, mediaItems\)/);
  assert.doesNotMatch(catalog,/\bfetch\(|\blocalStorage\b|\bindexedDB\b|\bwindow\./);
});


test('catalog projection matches old gallery semantics for root, nested folders and four search variations', () => {
  const folders = [
    {key:'a',name:'Álbum B',parentKey:null,sortOrder:3},
    {key:'b',name:'Alpha',parentKey:null,sortOrder:1},
    {key:'c',name:'Café evento',parentKey:'a',sortOrder:2},
    {key:'d',name:'Acentos',parentKey:'a',sortOrder:1},
    {key:'e',name:'Éxitos',parentKey:'c'},
  ];
  const media = [
    {key:'m1',name:'VIDEO de prueba.MP4',folderKey:'a'},
    {key:'m2',name:'Boda Café 2026.jpg',folderKey:'a'},
    {key:'m3',name:'Imagen Raíz.png',folderKey:null},
    {key:'m4',name:'Otra',folderKey:'c'},
    {key:'m5',name:'Sin carpeta'},
  ];
  assert.equal(selectCurrentFolder(folders,'a'),folders[0]);
  assert.equal(selectCurrentFolder(folders,'missing'),null);
  assert.deepEqual(selectChildFolders(folders,null).map(x=>x.key),['b','a']);
  assert.deepEqual(selectChildFolders(folders,'a').map(x=>x.key),['d','c']);
  assert.deepEqual(selectFolderMedia(media,null).map(x=>x.key),['m3','m5']);
  assert.deepEqual(selectFolderMedia(media,'a').map(x=>x.key),['m1','m2']);
  const children=selectChildFolders(folders,'a');
  const items=selectFolderMedia(media,'a');
  for (const query of ['', 'CaFÉ', '  vidéo  ', 'SIN RESULTADOS']) {
    const normalized=query.trim().toLocaleLowerCase();
    const expectedFolders=normalized?children.filter(f=>f.name.toLocaleLowerCase().includes(normalized)):children;
    const expectedMedia=normalized?items.filter(f=>f.name.toLocaleLowerCase().includes(normalized)):items;
    const result=selectGallerySearchResults(children,items,query,['c','d']);
    assert.equal(result.normalizedSearch,normalized);
    assert.deepEqual(result.shownFolders.map(f=>f.key),normalized?expectedFolders.map(f=>f.key):['c','d']);
    assert.deepEqual(result.shownMedia.map(f=>f.key),expectedMedia.map(f=>f.key));
    if(!normalized)assert.equal(result.shownMedia,items,'no-query leaves the input media reference intact');
  }
  assert.deepEqual(folders.map(f=>f.key),['a','b','c','d','e'],'source folders are never sorted in place');
});

test('reorder preserves previous first-match behavior with duplicate IDs and missing keys',()=>{
  const folders=[{key:'dup',name:'First'},{key:'dup',name:'Second'},{key:'z',name:'Z'}];
  const result=selectGallerySearchResults(folders,[],'',['missing','dup','z','dup']);
  assert.deepEqual(result.shownFolders.map(f=>f.name),['First','Z','First']);
  assert.equal(result.shownFolders[0],folders[0]);
  assert.deepEqual(selectGallerySearchResults(folders,[],'foo',['dup']).shownFolders,[]);
  assert.equal(selectGallerySearchResults(folders,[],'',null).shownFolders,folders);
});

test('descendant selector uses one adjacency index and preserves old breadth-first order on malformed cycles',()=>{
  const source=readFileSync(new URL('../src/features/gallery/catalog.ts',import.meta.url),'utf8');
  assert.match(source,/const childrenByParent = new Map/);
  const base=[{key:'root',parentKey:'a'},{key:'a',parentKey:'root'},{key:'a',parentKey:'root'},{key:'b',parentKey:'root'},{key:'leaf',parentKey:'a'},{key:'else',parentKey:null}];
  const legacy=(key,list)=>{const found=new Set(),queue=[key];while(queue.length){const parent=queue.shift();list.forEach(f=>{if(f.parentKey===parent&&!found.has(f.key)){found.add(f.key);queue.push(f.key)}})}return [...found]};
  for(const key of ['root','a','b','else','missing']) assert.deepEqual([...getFolderDescendantKeys(key,base)],legacy(key,base));
  const deep=Array.from({length:3000},(_,i)=>({key:'f'+i,parentKey:i?'f'+(i-1):null}));
  const start=performance.now();
  const result=getFolderDescendantKeys('f0',deep);
  const elapsed=performance.now()-start;
  assert.equal(result.size,2999);
  assert.deepEqual([...result].slice(0,3),['f1','f2','f3']);
  console.log('GALLERY DESCENDANTS 3000 FOLDERS (synthetic milliseconds):',elapsed.toFixed(2));
});

test('large catalog query preserves counts and avoids extra reads or network access',()=>{
  const folderCount=2000,mediaCount=12000;
  const folders=Array.from({length:folderCount},(_,i)=>({key:'f'+i,name:'Album '+i,parentKey:null,sortOrder:i}));
  const media=Array.from({length:mediaCount},(_,i)=>({key:'m'+i,name:i%7?'Photo '+i:'Video '+i,folderKey:i%2?'f0':null,size:100,uploadedAt:'2026-11-01T00:00:00Z'}));
  const start=performance.now();
  const children=selectChildFolders(folders,null);
  const visible=selectFolderMedia(media,'f0');
  const projected=selectGallerySearchResults(children,visible,'ALBUM 1',null);
  const elapsed=performance.now()-start;
  assert.equal(children.length,2000);
  assert.equal(visible.length,6000);
  assert.equal(projected.shownMedia.length,0);
  assert.equal(projected.shownFolders.length,1111);
  assert.equal(children[0],folders[0]);
  const hook=readFileSync(new URL('../src/features/gallery/useGalleryCatalogView.ts',import.meta.url),'utf8');
  assert.match(hook,/useMemo\(/);
  assert.doesNotMatch(hook,/\bfetch\(|\blocalStorage\b|\bindexedDB\b|\bwindow\./);
  console.log('GALLERY PROJECTION 2000 FOLDERS + 12000 MEDIA (synthetic milliseconds):',elapsed.toFixed(2));
});


test('optimistic folder updates share one owner and preserve server rollback inputs',()=>{
  const folders=[{key:'a',name:'Alpha',parentKey:null,sortOrder:4},{key:'b',name:'Bravo',parentKey:null,sortOrder:5},{key:'child',name:'Child',parentKey:'b',sortOrder:6}];
  const a=folders[0];
  const moved=buildOptimisticFolderMove(a,'b',folders);
  assert.deepEqual(moved,{...a,parentKey:'b',sortOrder:1,manualParent:true});
  assert.equal(a.parentKey,null);
  assert.deepEqual(buildOptimisticFolderMove(folders[2],null,folders),{...folders[2],parentKey:null,sortOrder:2,manualParent:true});
  const sorted=updateFolderSortOrder(folders,null,['b','a']);
  assert.deepEqual(sorted.map(f=>f.sortOrder),[1,0,6]);
  assert.equal(sorted[2],folders[2]);
  assert.equal(folders[0].sortOrder,4);
  const response=[{key:'wrapper',name:'Wrapper',parentKey:null},{key:'a',name:'Alpha',parentKey:'wrapper',sortOrder:0}];
  const merged=mergeGroupedFolderRecords(folders,response[0],response.slice(1));
  assert.deepEqual(merged.map(f=>f.key),['a','b','child','wrapper']);
  assert.equal(merged[0],response[1]);
  assert.equal(merged[1],folders[1]);
  assert.deepEqual(folders.map(f=>f.key),['a','b','child']);
  const repeated=mergeGroupedFolderRecords(folders,response[0],[response[1],{...response[1],name:'Last'}]);
  assert.equal(repeated[0].name,'Last');
});


test('P4 folder order preserves exact legacy comparator including absent and non-finite positions',()=>{
 const legacy=(a,b)=>{
  const x=Number.isFinite(a.sortOrder)?a.sortOrder:null,y=Number.isFinite(b.sortOrder)?b.sortOrder:null;
  if(x!==null&&y!==null&&x!==y)return x-y;
  if(x!==null&&y===null)return -1;
  if(x===null&&y!==null)return 1;
  return a.name.localeCompare(b.name);
 };
 const values=[undefined,null,NaN,Infinity,-Infinity,-Number.MAX_VALUE,-1,0,1,Number.MAX_VALUE];
 const rows=values.flatMap(sortOrder=>['Álbum','Zebra','A'].map(name=>({name,sortOrder})));
 for(const a of rows)for(const b of rows)assert.equal(compareFolderDisplayOrder(a,b),legacy(a,b));
 assert.deepEqual([...rows].sort(compareFolderDisplayOrder),[...rows].sort(legacy));
});

test('MOVE destination index shows only direct children in existing order', () => {
  const folders = [
    {key:'family',name:'Familia',parentKey:null,sortOrder:2},
    {key:'hn',name:'Havana Nice',parentKey:null,sortOrder:0},
    {key:'project',name:'Proyectos',sortOrder:1},
    {key:'weddings',name:'Bodas',parentKey:'hn'},
    {key:'dec',name:'Diciembre',parentKey:'weddings'},
    {key:'empty',name:'Vacía',parentKey:'family'},
  ];
  const i = buildMoveDestinationIndex(folders, new Set(), compareFolderDisplayOrder);
  assert.deepEqual(i.children.get(null).map(f=>f.key),['hn','project','family']);
  assert.deepEqual(i.children.get('hn').map(f=>f.key),['weddings']);
  assert.deepEqual(i.children.get('empty'),[]);
  assert.deepEqual(moveDestinationTrail(i.byKey,'dec').map(f=>f.key),['hn','weddings','dec']);
  assert.equal(canConfirmMoveDestination(i.byKey,'empty','hn'),true);
  assert.equal(canConfirmMoveDestination(i.byKey,'hn','hn'),false);
  assert.equal(canConfirmMoveDestination(i.byKey,null,null),false);
  assert.equal(canConfirmMoveDestination(i.byKey,null,'hn'),true);
  assert.equal(folders[0].key,'family');
});
test('MOVE rejects source, descendants, cycles, orphans and a removed destination', () => {
  const folders = [
    {key:'src',name:'Source',parentKey:null},
    {key:'child',name:'Child',parentKey:'src'},
    {key:'grand',name:'Grand',parentKey:'child'},
    {key:'cycle1',name:'Cycle 1',parentKey:'cycle2'},
    {key:'cycle2',name:'Cycle 2',parentKey:'cycle1'},
    {key:'orphan',name:'Orphan',parentKey:'missing'},
    {key:'safe',name:'Safe',parentKey:null},
    {key:'safe',name:'Duplicate',parentKey:'safe'},
  ];
  const i=buildMoveDestinationIndex(folders,new Set(['src']));
  assert.deepEqual([...i.byKey.keys()],['safe']);
  for(const key of ['src','child','grand','cycle1','cycle2','orphan','missing'])
    assert.equal(canConfirmMoveDestination(i.byKey,key,null),false);
  assert.equal(moveDestinationTrail(i.byKey,'missing'),null);
  assert.equal(canConfirmMoveDestination(i.byKey,'safe',null),true);
  const refreshed=buildMoveDestinationIndex([]);
  assert.equal(canConfirmMoveDestination(refreshed.byKey,'safe',null),false);
});
test('MOVE picker and each caller navigate without transport or storage, only explicit confirmation delegates',()=>{
  const picker=readFileSync('src/components/common/MoveDestinationPicker.tsx','utf8');
  const callers=['src/features/gallery/FolderActionSheet.tsx','src/features/gallery/MoveMediaSheet.tsx','src/features/audio/AudioFolderActions.tsx'].map(p=>readFileSync(p,'utf8'));
  assert.doesNotMatch(picker,/\bfetch\(|postCloudMutation\(|localStorage|indexedDB|setTimeout|setInterval|history\./);
  assert.match(picker,/onClick=\{\(\) => go\(folder\.key\)\}/);
  assert.equal((picker.match(/await onConfirm\(destination\)/g)||[]).length,1);
  assert.match(picker,/submitLock\.current \|\| !canMove/);
  assert.match(picker,/Mover aquí/);
  for(const s of callers)assert.equal((s.match(/<MoveDestinationPicker\b/g)||[]).length,1);
});

test('shared MOVE module stays independent of gallery and audio feature internals',()=>{
  const helper=readFileSync('src/components/common/move-destination.ts','utf8');
  const picker=readFileSync('src/components/common/MoveDestinationPicker.tsx','utf8');
  assert.doesNotMatch(helper+picker,/from ['"][^'"]*features\//);
  assert.doesNotMatch(helper,/\bfetch\(|indexedDB|localStorage|window\./);
  assert.deepEqual(buildMoveDestinationIndex([{key:'z',name:'Z'},{key:'a',name:'A'}]).children.get(null).map(f=>f.key),['a','z']);
});


test('GAL03A existing cover traversal also indexes ordered media without a new scan per folder',()=>{
 const folders=[{key:'a',parentKey:null},{key:'b',parentKey:'a'}];
 const records=[
  {key:'root',folderKey:null,uploadedAt:'2026-12-01'},
  {key:'first',folderKey:'a',uploadedAt:'2026-12-01'},
  {key:'legacy',uploadedAt:'2026-12-02'},
  {key:'second',folderKey:'a',uploadedAt:'2026-12-03'},
  {key:'orphan',folderKey:'missing',uploadedAt:'2026-12-04'},
  {key:'empty-string',folderKey:'',uploadedAt:'2026-12-05'},
  {key:'first',folderKey:'a',uploadedAt:'2026-12-06'},
 ];
 const index=buildAlbumCoverIndex(folders,records);
 for(const key of [null,'a','b','missing','','absent']){
  const actual=index.mediaByFolder.get(key)??[],expected=selectFolderMedia(records,key);
  assert.deepEqual(actual,expected);
  actual.forEach((item,i)=>assert.equal(item,expected[i]));
 }
 assert.deepEqual(index.directCovers.get('a').map(x=>x.uploadedAt),['2026-12-06','2026-12-03','2026-12-01']);
 assert.equal(index.directCounts.get('a'),3);
 const moved=records.map(item=>item===records[1]?{...item,folderKey:'b'}:item);
 const next=buildAlbumCoverIndex(folders,moved);
 assert.deepEqual(next.mediaByFolder.get('a'),[records[3],records[6]]);
 assert.equal(next.mediaByFolder.get('b')[0],moved[1]);
 assert.equal(index.mediaByFolder.get('a')[0],records[1],'prior view remains unchanged');
 assert.equal(buildAlbumCoverIndex([],[]).mediaByFolder.size,0);
 let visits=0;
 const large=Array.from({length:10406},(_,i)=>({key:'m'+i,uploadedAt:'2026-12-01',get folderKey(){visits++;return 'f'+(i%128)}}));
 const largeIndex=buildAlbumCoverIndex([],large);
 const before=visits;
 for(let i=0;i<128;i++)assert.ok(largeIndex.mediaByFolder.get('f'+i).length);
 assert.equal(visits,before,'subsequent folder navigation requires no catalog record access');
 assert.equal([...largeIndex.mediaByFolder.values()].reduce((n,items)=>n+items.length,0),10406);
 const hook=readFileSync(new URL('../src/features/gallery/useGalleryCatalogView.ts',import.meta.url),'utf8');
 assert.match(hook,/albumCoverIndex\.mediaByFolder\.get\(currentFolderKey\)/);
 assert.doesNotMatch(hook,/selectFolderMedia\(/);
});
