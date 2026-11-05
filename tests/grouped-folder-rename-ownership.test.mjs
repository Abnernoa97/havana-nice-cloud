import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');

test('grouping files and grouping folders share ONE new-folder rename presentation', () => {
  const begin = app.indexOf('function presentNewGroupedFolder(folder: FolderRecord)');
  assert.ok(begin >= 0, 'one grouped-folder presenter exists');
  assert.equal((app.match(/function presentNewGroupedFolder\(/g) || []).length, 1);
  assert.equal((app.match(/presentNewGroupedFolder\(data\.folder\);/g) || []).length, 2);
  const fragment = app.slice(begin,begin+450);
  for (const marker of [
    'setFolderAction(folder)',
    "setFolderActionMode('rename')",
    'setFolderRename(folder.name)',
    'setShowGalleryMenu(false)',
    'setShowGallerySearch(false)',
    'setActionMedia(null)',
  ]) assert.ok(fragment.includes(marker), 'preserved rename UI operation: '+marker);
});

test('distinct backend routes, record updates and error handling remain untouched', () => {
  assert.match(app, /postCloudMutation\('\/api\/media\/group'/);
  assert.match(app, /postCloudMutation\('\/api\/folders\/group'/);
  assert.match(app, /setMediaItems\(\(current\) => current\.map\(\(item\) => movedByKey/);
  assert.match(app, /void loadPrivateData\(\)/);
  assert.equal((app.match(/flashGalleryMessage\('Carpeta creada · ponle un nombre\.'\)/g) || []).length, 2);
});
