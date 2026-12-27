import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readAppImplementation();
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


test('GAL03B shares presentation formatting without changing labels or thumbnail permissions',()=>{
 const tile=readFileSync('src/features/gallery/GalleryMediaTile.tsx','utf8');
 const declaration=screen.match(/const dateFormatter = media\.length > 1 \? new Intl\.DateTimeFormat\([\s\S]*?\) : undefined;/)?.[0];
 assert.ok(declaration);
 const create=new Function('media',declaration+';return dateFormatter;');
 const fmt=create([{},{}]);assert.equal(create([]),undefined);assert.equal(create([{}]),undefined);
 assert.match(screen,/dateFormatter=\{dateFormatter\}/);
 const start=tile.indexOf('  const isVideo ='),end=tile.indexOf('  return (',start);
 assert.ok(start>=0&&end>start);
 let sizes=0,durations=0;
 const labels=new Function('item','duration','dateFormatter','formatFileSize','formatDuration',tile.slice(start,end)+';return {dateLabel,sizeLabel,durationLabel};');
 for(const dateFormatter of [fmt,undefined])for(const uploadedAt of ['2026-12-14T00:00:00Z','2024-02-29T12:00:00Z','invalid',''])for(const mimeType of ['image/jpeg','video/mp4']){
   const old=new Date(uploadedAt).toLocaleDateString('es-MX',{day:'2-digit',month:'short',year:'numeric'});
   const before=[sizes,durations];
   const result=labels({uploadedAt,mimeType,size:1024},61,dateFormatter,x=>{sizes++;return x+' bytes';},x=>{durations++;return String(x);});
   assert.deepEqual(result,{dateLabel:old,sizeLabel:'1024 bytes',durationLabel:mimeType==='video/mp4'?'61':''});
   assert.equal(sizes-before[0],1);assert.equal(durations-before[1],mimeType==='video/mp4'?1:0);
 }
 assert.match(tile,/<GalleryThumbnail localMode=\{localMode\} authenticatedItem=\{authenticatedItem\} item=\{item\} \/>/);
 assert.doesNotMatch(tile,/React\.memo|memo\(|fetch\(|localStorage|indexedDB/);
});
