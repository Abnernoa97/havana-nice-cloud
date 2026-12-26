import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p, import.meta.url),'utf8');
const app=readAppImplementation();
const thumb=read('src/features/gallery/GalleryThumbnail.tsx');
const list=read('src/features/gallery/GalleryAlbumList.tsx');
const tile=read('src/features/gallery/GalleryAlbumTile.tsx');
const css=read('src/styles/gallery/core.css');
const permission=read('src/services/auth-types.ts');

test('online auth starts concurrently with local catalog I/O; thumbnail auth gate remains intact',()=>{
  const start=app.indexOf('const onlineSessionCheck = navigator.onLine');
  const local=app.indexOf('const previous = await loadOfflineCatalogVersion<',start);
  const result=app.indexOf('const sessionCheck = await (onlineSessionCheck ?? requestInitialSession()',local);
  const verified=app.indexOf('try { await loadPrivateData(); }',result);
  assert.ok(start>0 && local>start && result>local && verified>result);
  assert.match(app,/const requestInitialSession = async \(\): Promise<AuthStatus>/);
  assert.match(app,/credentials: 'same-origin', signal: controller.signal/);
  assert.match(app,/status => \(\{ok: true as const, status\}\)/);
  assert.match(app,/error => \(\{ok: false as const, error\}\)/);
  assert.match(app,/if \(!sessionCheck\.ok\) throw sessionCheck\.error/);
  assert.match(permission,/awaitingOnlineSession \? 'pending'/);
  assert.match(app,/setOnlineCatalogVerified\(new Map\(data\.items\.map/);
  assert.match(app,/if \(bootstrapResponse\?\.status === 401 \|\| bootstrapResponse\?\.status === 403\)/);
});

test('first online gallery paint is not blocked by the Offline settings or 6000-key scan',()=>{
  const cached=app.indexOf('if (cached && hasReadableCatalogShape(cached)) {');
  const render=app.indexOf('setAuth({ configured: true, authenticated: true });',cached);
  const segment=app.slice(cached,render);
  assert.match(segment,/void offlinePrefsRead\.then\(prefs => \{ if \(prefs\) setOfflinePrefs\(prefs\); \}\)/);
  assert.doesNotMatch(segment,/await offlineSettings\(\)/);
  assert.doesNotMatch(segment,/prewarmOfflineCopyInventory\(/);
  assert.match(app,/window\.requestIdleCallback\(check, \{timeout: 4000\}\)/);
  assert.match(app,/if \(showStorageInfo \|\| offlineMode\) \{\s*check\(\)/);
  assert.match(app,/window\.cancelIdleCallback\(handle\)/);
  assert.match(app,/window\.clearTimeout\(handle\)/);
});

test('video remote thumbnails never start with the cached catalog before session verification',()=>{
  assert.match(thumb,/const src = localMode === 'pending' \? undefined/);
  assert.doesNotMatch(thumb,/localMode === 'pending' && !isVideo/);
  assert.match(thumb,/!canReadLocal \? remoteSrc/);
  assert.match(thumb,/recordDiagnosticAction\('videoThumbnailRetry'\)/);
  assert.match(thumb,/item\.driveModifiedAt \|\| item\.uploadedAt/);
});

test('only above-the-fold album covers are high priority; video preview uses a static, honest fallback',()=>{
  assert.match(list,/folders\.map\(\(folder, albumIndex\)/);
  assert.match(list,/firstCoverPriority=\{albumIndex < 3\}/);
  assert.match(tile,/priority=\{firstCoverPriority && coverIndex === 0\}/);
  assert.match(thumb,/loading=\{priority \? 'eager' : 'lazy'\}/);
  assert.match(thumb,/fetchPriority=\{priority \? 'high' : 'auto'\}/);
  assert.match(thumb,/isVideo \? 'is-video ' : ''/);
  assert.match(css,/\.albumCover img\.galleryThumbImage\.is-video\.is-pending/);
  assert.match(css,/\.mediaPreview img\.galleryThumbImage\.is-video\.is-pending/);
  assert.doesNotMatch(thumb,/cache\.put|localStorage|indexedDB|prefetch\(/);
});
