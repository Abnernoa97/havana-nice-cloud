import { readAppImplementation } from './helpers/app-source.mjs';
import { readWorkerImplementation } from './helpers/worker-source.mjs';
// CI-only verification note: the gallery route includes the guarded one-video web probe; this file must not trigger a Cloudflare production build when updated alone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  NATIVE_VIDEO_OFFLINE_OPEN_STORAGE,
  nativeVideoContentUrl,
  originalMediaContentUrl,
  noteNativeVideoOpenedOffline,
  readPreviouslyOpenedOfflineVideos,
} from '../src/native-video-cache-recovery-test-build.mjs';

const a = {key:'id-incident',name:'20260726_125627.mp4'};
const b = {key:'id-working',name:'video-working.mp4'};
const c = {key:'id-offline',name:'video-offline.mp4'};
const plain = key => `/api/media/${encodeURIComponent(key)}/content`;
const store = new Map();
const local = {
  getItem: key => store.get(key) ?? null,
  setItem: (key,value) => store.set(key,value),
};

// The previously affected file must get a fresh stable URL once online,
// even though its offline attempt happened before this patch existed.
assert.equal(nativeVideoContentUrl(a,false,new Set()),plain(a.key)+'?hn_native_cache_recovery=20261012');
assert.equal(nativeVideoContentUrl(a,false,new Set()),nativeVideoContentUrl(a,false,new Set()),'stable URL: no infinite cache miss');
assert.equal(nativeVideoContentUrl(a,true,new Set()),plain(a.key),'offline playback must never waste another cache key');

// Every other normal video keeps its original URL, HTTP transfer and cache.
assert.equal(nativeVideoContentUrl(b,false,new Set()),plain(b.key));
assert.equal(nativeVideoContentUrl(b,true,new Set()),plain(b.key));
assert.equal(nativeVideoContentUrl({...a,key:'different',name:'similar_video.mp4'},false,new Set()),plain('different'));

// Future interrupted offline opens leave a per-video receipt, so on reconnect
// ONLY that video's future playback skips the old potentially partial entry.
noteNativeVideoOpenedOffline(c.key,local);
assert.deepEqual([...readPreviouslyOpenedOfflineVideos(local)],[c.key]);
assert.equal(nativeVideoContentUrl(c,true,readPreviouslyOpenedOfflineVideos(local)),plain(c.key));
assert.equal(nativeVideoContentUrl(c,false,readPreviouslyOpenedOfflineVideos(local)),
  plain(c.key)+'?hn_native_cache_recovery=20261012');
assert.equal(nativeVideoContentUrl(b,false,readPreviouslyOpenedOfflineVideos(local)),plain(b.key));
noteNativeVideoOpenedOffline(c.key,local);
assert.deepEqual([...readPreviouslyOpenedOfflineVideos(local)],[c.key],'no duplicate receipts');
assert.equal(store.has(NATIVE_VIDEO_OFFLINE_OPEN_STORAGE),true);
for(let i=0;i<60;i++)noteNativeVideoOpenedOffline('video-'+i,local);
assert.equal(readPreviouslyOpenedOfflineVideos(local).size,32,'bound local metadata');
assert.equal(nativeVideoContentUrl({key:'a b&c',name:'video.mp4'},false,new Set()),plain('a b&c'));

// No dependence on storage support, private app data or network.
assert.deepEqual([...readPreviouslyOpenedOfflineVideos(null)],[]);
assert.doesNotThrow(()=>noteNativeVideoOpenedOffline('x',null));
const broken={getItem:()=>{throw Error('blocked')},setItem:()=>{throw Error('blocked')}};
assert.deepEqual([...readPreviouslyOpenedOfflineVideos(broken)],[]);
assert.doesNotThrow(()=>noteNativeVideoOpenedOffline('x',broken));
assert.deepEqual([...readPreviouslyOpenedOfflineVideos({getItem:()=>'{not-json'})],[]);

const main=readAppImplementation();
const native=readFileSync('android/app/src/main/java/com/havananice/cloud/video/NativeVideoActivity.kt','utf8');
const worker=readWorkerImplementation();
const handler=main.slice(main.indexOf('if (isVideo && window.HavanaNativeMedia?.isAvailable?.()'),
 main.indexOf('const index = visibleMedia.findIndex',main.indexOf('if (isVideo && window.HavanaNativeMedia?.isAvailable?.()')));
assert(handler.includes('!shouldProbeWithExistingWebViewer(item, true)'), 'existing single-video web probe must be preserved');
assert(handler.includes('offlineMode || navigator.onLine === false'),'respect existing offline mode');
assert(handler.includes('noteNativeVideoOpenedOffline(item.key, recoveryStorage)'));
assert(handler.includes('readPreviouslyOpenedOfflineVideos(recoveryStorage)'));
assert(handler.includes('url: nativeVideoContentUrl(video, noConnection, offlineOpenedKeys)'));
assert(handler.includes('name: video.name') && handler.includes('key: video.key'),'preserve media identity');
assert(handler.includes('posterUrl: mediaPosterUrl(video,navigator.onLine!==false)'),'same authenticated poster path, direct Drime locator when connected');
const sources=readFileSync('android/app/src/main/java/com/havananice/cloud/video/NativeVideoSources.kt','utf8');
assert(native.includes('NativeVideoSources.network(this, mediaCookie) { simpleCache = it }') &&
  sources.includes('File(context.cacheDir, "hn_video_cache")') &&
  sources.includes('LeastRecentlyUsedCacheEvictor(512L * 1024L * 1024L)') &&
  sources.includes('.setCache(simpleCache)'),'native cache still present and unchanged');
assert(worker.includes('url.pathname.match(/^\\/api\\/media\\/([^/]+)\\/content$/)'),
  'Worker path must ignore recovery query and serve the original');
assert(worker.includes('media.remoteId'));
assert(worker.includes('url.searchParams.get(\'download\') === \'1\''),'original download remains separate');
// The change must NEVER contain a media write/delete, conversion or upload.
const helper=readFileSync('src/features/media/native-video-cache-recovery.ts','utf8');
assert(!/fetch\s*\(|CacheStorage|caches\.delete|\.delete\(|ffmpeg|transcod|drive\.files\.update/i.test(helper));
console.log('PASS: URL-scope, offline-to-online recovery, exact legacy case, stable cache key, 32-item bound, original media preservation.');

const direct={key:'drime:one',name:'video.mp4',storageProvider:'drime',accountId:'drime:primary',remoteId:'123',remoteHash:'abc_123',size:2048};
const directUrl=plain(direct.key)+'?drimeId=123&drimeHash=abc_123&drimeSize=2048';
assert.equal(originalMediaContentUrl(direct),directUrl);
assert.equal(nativeVideoContentUrl(direct,true,new Set()),directUrl,'catalog recovery must not prevent connected Drime video');
assert.equal(originalMediaContentUrl(direct,false),plain(direct.key));
for(const patch of [{remoteId:'abc'},{remoteHash:'bad&hash'},{size:-1},{trashedAt:'now'},{accountId:'drime:other'},{storageProvider:'google-drive'}])assert.equal(originalMediaContentUrl({...direct,...patch}),plain(direct.key));
assert.equal(originalMediaContentUrl(b),plain(b.key));

// A SQL catalog failure must not enter native/OPFS offline preparation for a connected Drime original.
assert(main.includes("const directDrimeOnline = navigator.onLine !== false && originalMediaContentUrl(item).includes('?drimeId=');"));
assert(main.includes('const noConnectionForVideo = (offlineMode || navigator.onLine === false) && !directDrimeOnline;'));
assert(handler.includes('const noConnection = (offlineMode || navigator.onLine === false) && !directDrimeOnline;'));
assert(main.includes("viewerMedia && navigator.onLine !== false && originalMediaContentUrl(viewerMedia).includes('?drimeId=')"));
