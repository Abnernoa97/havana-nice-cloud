import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readAppImplementation();
const screen=readFileSync('src/features/viewer/ViewerMediaCarousel.tsx','utf8');
test('viewer is one carousel with existing neighboring photo and streaming video behavior',()=>{
 assert.equal((app.match(/<ViewerMediaCarousel\b/g)||[]).length,1);
 assert.equal((screen.match(/<ViewerPhotoSurface\b/g)||[]).length,1);
 assert.match(screen,/prepareLocal=\{Math\.abs\(slideIndex - index\) <= 1\}/);
 assert.match(screen,/src=\{activeVideoSrc\}/);
 assert.match(screen,/localVideo\?\.url \|\| originalMediaContentUrl\(item,navigator\.onLine!==false\)/);
 assert.match(screen,/import \{ originalMediaContentUrl \} from '\.\.\/\.\.\/services\/original-media-url'/);
 assert.match(screen,/className="viewerVideo viewerVideoPoster"/);
 assert.match(app,/onScroll=\{handleViewerCarouselScroll\}/);
 assert.match(app,/viewerVideoRefs\.current\[key\] = node/);
 assert.match(app,/onVideoError=\{\(item, video\) => \{/);
 assert.doesNotMatch(screen,/\bfetch\(|window\.history|localStorage|useState\(|addEventListener\(|new Worker\(/);
});
