import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app=readFileSync('src/app/App.tsx','utf8');
const screen=readFileSync('src/features/viewer/ViewerMediaCarousel.tsx','utf8');
test('viewer is one carousel with existing neighboring photo and streaming video behavior',()=>{
 assert.equal((app.match(/<ViewerMediaCarousel\b/g)||[]).length,1);
 assert.equal((screen.match(/<ViewerPhotoSurface\b/g)||[]).length,1);
 assert.match(screen,/prepareLocal=\{Math\.abs\(slideIndex - index\) <= 1\}/);
 assert.match(screen,/src=\{activeVideoSrc\}/);
 assert.match(screen,/localVideo\?\.url \|\| remoteVideoSrc/);
 assert.match(screen,/matchesVideoPreviewSource\(cloudPreview, item\)/);
 assert.match(screen,/cloudVideoPreviewContentUrl\(item\.key, cloudPreview\.remoteId\)/);
 assert.match(screen,/className="viewerVideo viewerVideoPoster"/);
 assert.match(app,/onScroll=\{handleViewerCarouselScroll\}/);
 assert.match(app,/viewerVideoRefs\.current\[key\] = node/);
 assert.match(app,/onVideoError=\{\(item, video\) => \{/);
 assert.doesNotMatch(screen,/\bfetch\(|window\.history|localStorage|useState\(|addEventListener\(|new Worker\(/);
});


test('video initial open displays Cloudflare cached Drive poster without eagerly downloading original',()=>{
  const source=readFileSync('src/features/viewer/ViewerMediaCarousel.tsx','utf8');
  const app=readFileSync('src/app/App.tsx','utf8');
  const worker=readFileSync('worker/index.ts','utf8');
  assert.match(source,/poster=\{\`\/api\/media\/\$\{encodeURIComponent\(item\.key\)\}\/thumbnail\`\}/);
  assert.match(source,/preload=\{localVideo\?\.url \? 'auto' : 'none'\}/);
  assert.doesNotMatch(source,/preload="auto"/);
  assert.match(source,/localVideo\?\.url \|\| remoteVideoSrc/);
  assert.match(source,/remoteVideoSrc = !offlineMode && matchesVideoPreviewSource\(cloudPreview, item\)/);
  assert.match(app,/if \(video\.paused\) void video\.play\(\)\.catch\(\(\) => undefined\)/);
  assert.match(worker,/const mediaThumbnailMatch = url\.pathname\.match/);
  assert.match(worker,/const thumbnailCache = caches\.default;/);
  assert.match(worker,/thumbnailCache\.match\(thumbnailCacheKey\)/);
  assert.doesNotMatch(source,/\/cdn-cgi\/media|\/api\/opfs\/video|fetch\(/);
  assert.match(app,/window\.HavanaNativeMedia\.openVideos\(/);
});
