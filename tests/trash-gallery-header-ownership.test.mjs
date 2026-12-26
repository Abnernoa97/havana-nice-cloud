import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readAppImplementation();
const screen=readFileSync('src/features/trash/TrashGalleryHeader.tsx','utf8');
test('Trash header has one real view owner, while App owns destructive operations and history',()=>{
  assert.equal((readFileSync('src/features/trash/TrashGalleryScreen.tsx','utf8').match(/<TrashGalleryHeader\b/g)||[]).length,1);
  assert.equal((screen.match(/className="trashGalleryHeader"/g)||[]).length,1);
  assert.match(app,/onDelete: \(\) => setTrashDeleteKeys\(trashSelectedKeys\)/);
  assert.match(app,/onRestore: \(\) => void restoreTrashItems\(trashSelectedKeys\)/);
  assert.match(app,/onEmpty: \(\) => setTrashDeleteKeys\(trashItems\.map/);
  assert.doesNotMatch(screen,/fetch\(|indexedDB|localStorage|window\.history|permanentlyDeleteTrashItems/);
  for (const text of ['Lista','Grande','Mediana','Pequeña','RESTAURAR','BORRAR','VACIAR','TODO']) assert.ok(screen.includes(text));
});
