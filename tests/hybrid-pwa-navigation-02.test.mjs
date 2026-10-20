import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildGalleryNavigationIndex} from '../src/gallery-navigation-index-test-build.mjs';

// Synthetic fixtures exclusively. Never touch original photos, WebView, backend.
const folders = Array.from({length: 6000}, (_, n) => ({
  key: 'folder-'+n,
  name: 'Álbum '+n,
  parentKey: n < 60 ? null : 'folder-'+((n % 60)),
  sortOrder: n,
}));
const media = Array.from({length: 9000}, (_, n) => ({
  key: 'photo-'+n,
  folderKey: n % 13 === 0 ? null : n % 17 === 0 ? undefined : 'folder-'+(n % 6000),
  mimeType: 'image/jpeg',
  accountId: 'test-only',
}));
const beforeFolders = JSON.stringify(folders);
const beforeMedia = JSON.stringify(media);
const idx = buildGalleryNavigationIndex(folders,media);

assert.strictEqual(idx.folderByKey.get('folder-3000'), folders[3000]);
for (const key of [null,'folder-0','folder-1','folder-9','folder-59','folder-4000','missing-folder']) {
  const existingFolders = folders.filter(f=>f.parentKey===key);
  const existingMedia = media.filter(m=>(m.folderKey??null)===key);
  assert.deepEqual(idx.childrenByParent.get(key)??[],existingFolders,
    'same children and original source order for '+key);
  assert.deepEqual(idx.mediaByParent.get(key)??[],existingMedia,
    'same media and root-null behavior for '+key);
  if (key!==null) {
    assert.strictEqual(idx.folderByKey.get(key),folders.find(f=>f.key===key));
  }
}

// The previous childFolders.find() found the FIRST duplicate. New indexes
// must never silently prefer the last one, including during drag.
const first = {key:'duplicate',name:'first',parentKey:null};
const second = {key:'duplicate',name:'second',parentKey:null};
const dup = buildGalleryNavigationIndex([first,second],[]);
assert.strictEqual(dup.folderByKey.get('duplicate'),first);
assert.deepEqual(dup.childrenByParent.get(null),[first,second]);
assert.strictEqual(dup.childrenByParent.get(null).find(x=>x.key==='duplicate'),first);

// Fresh catalog means fresh buckets; old references remain read-only and
// can never gain newly moved records due to index mutations.
const moved = {...media[1], folderKey:'folder-55'};
const replacement = media.map((m,i)=>i===1?moved:m);
const updated = buildGalleryNavigationIndex(folders,replacement);
assert.strictEqual(updated.mediaByParent.get('folder-55').includes(moved),true);
assert.strictEqual(updated.mediaByParent.get('folder-55').includes(media[1]),false);
assert.notStrictEqual(idx.mediaByParent,updated.mediaByParent);
assert.equal(JSON.stringify(folders),beforeFolders);
assert.equal(JSON.stringify(media),beforeMedia);

const src = readFileSync('src/main.tsx','utf8');
assert(src.includes("buildGalleryNavigationIndex(folders, mediaItems)"));
assert(src.includes("galleryNavigationIndex.childrenByParent.get(currentFolderKey)"));
assert(src.includes("galleryNavigationIndex.mediaByParent.get(currentFolderKey)"));
assert(src.includes("galleryNavigationIndex.folderByKey.get(currentFolderKey)"));
assert(src.includes("childFolderLookup.get(key)"));
assert(src.includes("if (!lookup.has(folder.key)) lookup.set(folder.key, folder);"));
assert(src.includes("onPointerMove={trackFolderLongPress}"));
assert(src.includes("onPointerMove={trackMediaLongPress}"));
assert(src.includes("<nav className=\"bottomDock\""));
assert(src.includes("viewerNeedsPositionRef.current = true"));
console.log('PASS: indexed album navigation, 6000 folders / 9000 media, stable first-match order, root, replacements, unchanged visual/gesture code.');
