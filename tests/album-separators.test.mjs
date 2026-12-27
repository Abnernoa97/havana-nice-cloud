import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const {
  albumSeparatorScope, separatorSlot, nextSeparatorSlot, moveAlbumSeparator,
  readAlbumSeparatorLayouts, albumSeparatorSlotAtPoint, ALBUM_SEPARATOR_STORAGE
} = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(
  read('src/features/gallery/album-separators.ts'), { mode: 'strip' }
)).toString('base64'));

test('Separar creates unique gaps starting after the first three albums', () => {
  const items = [];
  for (let i = 0; i < 7; i++) {
    const slot = nextSeparatorSlot(items, 6);
    assert.notEqual(slot, null);
    items.push({ id: String(i), slot });
  }
  assert.deepEqual(items.map(item => item.slot), [3,4,5,2,1,6,0]);
  assert.equal(nextSeparatorSlot(items, 6), null);
  assert.equal(nextSeparatorSlot([], 1), null);
});

test('moving a separator swaps occupied gaps without changing album order', () => {
  const items = [{id:'a',slot:3},{id:'b',slot:5}];
  assert.deepEqual(moveAlbumSeparator(items,'a',5,6), [{id:'a',slot:5},{id:'b',slot:3}]);
  assert.deepEqual(moveAlbumSeparator(items,'a',-100,6), [{id:'a',slot:0},{id:'b',slot:5}]);
  assert.deepEqual(moveAlbumSeparator(items,'a',100,6), [{id:'a',slot:6},{id:'b',slot:5}]);
  assert.equal(moveAlbumSeparator(items,'a',3,6), items);
  assert.deepEqual(items,[{id:'a',slot:3},{id:'b',slot:5}]);
  assert.equal(separatorSlot(15,6),6);
});

test('local layouts survive reload and are independent by parent folder; invalid records are ignored', () => {
  const root = albumSeparatorScope(null);
  const first = albumSeparatorScope('LUXURY EVENT');
  const second = albumSeparatorScope('root');
  const stored = {[root]: [{id:'r',slot:1}], [first]: [{id:'a',slot:3},{id:'a',slot:4},{id:'bad',slot:-2}], [second]: [{id:'b',slot:2}]};
  const restored = readAlbumSeparatorLayouts({getItem(key) {assert.equal(key,ALBUM_SEPARATOR_STORAGE);return JSON.stringify(stored);}});
  assert.deepEqual(restored,{[root]:[{id:'r',slot:1}],[first]:[{id:'a',slot:3}],[second]:[{id:'b',slot:2}]});
  assert.deepEqual(readAlbumSeparatorLayouts({getItem(){throw Error('blocked');}}),{});
  assert.deepEqual(readAlbumSeparatorLayouts({getItem(){return '{';}}),{});
});

test('drop position supports three columns, mixed section rows, and one-column list', () => {
  const tiles = [
    {top:100,bottom:200,left:0,right:100},{top:100,bottom:200,left:100,right:200},{top:100,bottom:200,left:200,right:300},
    {top:250,bottom:350,left:0,right:100},{top:250,bottom:350,left:100,right:200}
  ];
  assert.equal(albumSeparatorSlotAtPoint(tiles,150,90),0);
  assert.equal(albumSeparatorSlotAtPoint(tiles,150,150),2);
  assert.equal(albumSeparatorSlotAtPoint(tiles,150,220),3);
  assert.equal(albumSeparatorSlotAtPoint(tiles,20,260),3);
  assert.equal(albumSeparatorSlotAtPoint(tiles,250,340),5);
  const list = [{top:0,bottom:80,left:0,right:300},{top:90,bottom:170,left:0,right:300}];
  assert.equal(albumSeparatorSlotAtPoint(list,150,85),1);
  assert.equal(albumSeparatorSlotAtPoint(list,150,200),2);
});

test('separator stays visual and does not introduce a new media/network/SQL path', () => {
  const hook = read('src/features/gallery/useAlbumSeparators.ts');
  const component = read('src/features/gallery/AlbumSeparator.tsx');
  const albumList = read('src/features/gallery/GalleryAlbumList.tsx');
  assert.doesNotMatch(hook + component, /fetch\(|\/api\/|IndexedDB|HavanaNative|\.delete\(.*folder/);
  assert.match(albumList, /key=\{folder\.key\}/);
  assert.match(albumList, /key=\{'separator:' \+ separator\.id\}/);
  assert.match(read('src/styles/gallery/album-separators.css'), /grid-column: 1 \/ -1/);
  assert.match(read('src/features/gallery/GalleryViewMenu.tsx'), /<span>Separar<\/span>/);
});
