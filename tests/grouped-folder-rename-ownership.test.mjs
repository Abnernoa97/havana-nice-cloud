import { readAppImplementation } from './helpers/app-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app = readAppImplementation();

test('media grouping preserves ONE rename presentation; folder drop no longer creates a wrapper', () => {
  const begin = app.indexOf('function presentNewGroupedFolder(folder: FolderRecord)');
  assert.ok(begin >= 0, 'one grouped-folder presenter exists');
  assert.equal((app.match(/function presentNewGroupedFolder\(/g) || []).length, 1);
  assert.equal((app.match(/presentNewGroupedFolder\(data\.folder\);/g) || []).length, 1);
  const fragment = app.slice(begin,begin+145);
  assert.match(fragment,/presentFolderAction\(folder, 'rename'\)/);
  assert.equal((app.match(/function presentFolderAction\(/g)||[]).length,1);
  assert.match(app,/function openFolderAction\(folder: FolderRecord\) \{\s*presentFolderAction\(folder, 'details'\)/);
  const owner = app.slice(app.indexOf('function presentFolderAction('), app.indexOf('function presentNewGroupedFolder('));
  for (const marker of [
    'setFolderAction(folder)',
    'setFolderActionMode(mode)',
    'setFolderRename(folder.name)',
    'setShowGalleryMenu(false)',
    'setShowGallerySearch(false)',
    'setActionMedia(null)',
  ]) assert.ok(owner.includes(marker), 'preserved folder sheet presentation: '+marker);
  assert.ok(owner.indexOf('setFolderAction(folder)') < owner.indexOf('setFolderActionMode(mode)'));
  assert.ok(owner.indexOf('setFolderActionMode(mode)') < owner.indexOf('setFolderRename(folder.name)'));
});

test('distinct backend routes, record updates and error handling remain untouched', () => {
  assert.match(app, /postCloudMutation\('\/api\/media\/group'/);
  assert.doesNotMatch(app, /postCloudMutation\('\/api\/folders\/group'/);
  const drop=app.slice(app.indexOf('async function groupDraggedFolders'),app.indexOf('function finishFolderPointer'));
  assert.match(drop,/postCloudMutation\('\/api\/folders\/update'/);
  assert.match(drop,/getFolderDescendantKeys\(sourceKey, folders\)\.has\(targetKey\)/);
  assert.doesNotMatch(drop,/targetAlreadyContainsSomething|presentNewGroupedFolder/);
  assert.match(app, /setMediaItems\(\(current\) => current\.map\(\(item\) => movedByKey/);
  assert.match(app, /void loadPrivateData\(\)/);
  assert.equal((app.match(/flashGalleryMessage\('Carpeta creada · ponle un nombre\.'\)/g) || []).length, 1);
});
