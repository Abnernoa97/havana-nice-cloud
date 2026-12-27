import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const main=readAppImplementation();
const screen=readFileSync('src/features/trash/TrashGalleryScreen.tsx','utf8');
test('Trash screen owns the full view while App keeps all destructive actions',()=>{
 assert.equal((main.match(/<TrashGalleryScreen\b/g)||[]).length,1);
 assert.equal((screen.match(/<TrashGalleryHeader\b/g)||[]).length,1);
 assert.equal((screen.match(/<TrashMediaList\b/g)||[]).length,1);
 assert.match(main,/onRestore: \(\) => void restoreTrashItems\(trashSelectedKeys\)/);
 assert.match(main,/onDelete: \(\) => setTrashDeleteKeys\(trashSelectedKeys\)/);
 assert.match(screen,/La Papelera está vacía/);
 assert.doesNotMatch(screen,/fetch\(|window\.history|localStorage|indexedDB|permanentlyDeleteTrashItems/);
});
