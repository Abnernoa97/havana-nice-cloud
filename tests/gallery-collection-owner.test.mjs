import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readFileSync('src/app/App.tsx','utf8');
const screen=readFileSync('src/features/gallery/GalleryCollection.tsx','utf8');
test('one gallery collection owns the same grid/album/media DOM with no new engine',()=>{
 assert.equal((app.match(/<GalleryCollection\b/g)||[]).length,1);
 for(const n of ['GalleryGrid','GalleryAlbumList','GalleryMediaTile']) assert.equal((screen.match(new RegExp('<'+n+'\\b','g'))||[]).length,1,n);
 assert.match(screen,/media\.map\(\(item\)/);
 assert.match(screen,/onMediaOpen\(item\)/);
 assert.match(screen,/galleryVirtualSpacer/);
 assert.match(app,/function openGalleryMedia\(item: MediaRecord\)/);
 assert.match(app,/window\.HavanaNativeMedia\.openVideos\(/);
 assert.match(app,/onMediaOpen=\{openGalleryMedia\}/);
 assert.doesNotMatch(screen,/fetch\(|window\.|indexedDB|localStorage|setInterval|addEventListener/);
});

test('gallery selection builds indexed sets once rather than rescanning thousands of tiles', () => {
 assert.match(screen, /useMemo\(\(\) => new Set\(selectedKeys\), \[selectedKeys\]\)/);
 assert.match(screen, /useMemo\(\(\) => new Set\(draggingKeys\), \[draggingKeys\]\)/);
 assert.match(screen, /selected=\{selectedKeySet\.has\(item\.key\)\}/);
 assert.match(screen, /draggingSource=\{draggingKeySet\.has\(item\.key\)\}/);
 assert.doesNotMatch(screen, /selectedKeys\.includes\(item\.key\)|draggingKeys\.includes\(item\.key\)/);
 const selectedKeys = ['photo-1', 'photo-3302'];
 const selected = new Set(selectedKeys);
 assert.equal(selected.has('photo-1'), selectedKeys.includes('photo-1'));
 assert.equal(selected.has('photo-2'), selectedKeys.includes('photo-2'));
 assert.equal(selected.has('photo-3302'), selectedKeys.includes('photo-3302'));
});
