import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isEligiblePlaybackVariant,
  resolveVideoPlaybackKey,
} from '../src/video-compatible-link-test-build.mjs';

// Only synthetic IDs. No actual video, Drive, Cloudflare or private accounts.
const original=Object.freeze({
  key:'video-original',name:'20260726_125627.mp4',mimeType:'video/mp4',accountId:'account-a',
  folderKey:'album-a',trashedAt:null,compatibleVideoKey:'video-sdr',
});
const alternate=Object.freeze({
  key:'video-sdr',name:'20260726_125627_compatible.mp4',mimeType:'video/mp4',accountId:'account-a',
  folderKey:'album-a',trashedAt:null,compatibleVideoKey:null,
});
const scenarios=[
  ['valid H.264-candidate entry already uploaded',alternate,true],
  ['same video cannot alias itself',original,false],
  ['unrelated MP4 does not match source filename',{...alternate,name:'another_video.mp4'},false],
  ['alternate is not in catalog',null,false],
  ['alternate is a photo',{...alternate,mimeType:'image/jpeg'},false],
  ['alternate is another video container',{...alternate,mimeType:'video/quicktime'},false],
  ['alternate in a different Google account',{...alternate,accountId:'account-b'},false],
  ['alternate in a different album',{...alternate,folderKey:'album-b'},false],
  ['alternate has been put in trash',{...alternate,trashedAt:'2026-01-01'},false],
  ['alternate is already linked as original to another variant',{...alternate,compatibleVideoKey:'third'},false],
];
for(const [label,variant,wanted] of scenarios)
  assert.equal(isEligiblePlaybackVariant(original,variant),wanted,label);
assert.equal(resolveVideoPlaybackKey(original,[original,alternate]),alternate.key);
assert.equal(resolveVideoPlaybackKey(original,[original]),original.key);
assert.equal(resolveVideoPlaybackKey({...original,compatibleVideoKey:null},[original,alternate]),original.key);
assert.equal(resolveVideoPlaybackKey(original,[original,{...alternate,trashedAt:'2026-01-01'}]),original.key);
assert.equal(resolveVideoPlaybackKey(original,[original,{...alternate,accountId:'account-b'}]),original.key);
assert.equal(resolveVideoPlaybackKey({...original,trashedAt:'2026-01-01'},[alternate]),original.key);
assert.equal(isEligiblePlaybackVariant({...original,mimeType:'image/png'},alternate),false);
assert.equal(isEligiblePlaybackVariant({...original,trashedAt:'2026-01-01'},alternate),false);

// Both native and web playback select the alternate; download still uses the
// original. Media3 Android binaries and native behavior need NO update.
const web=readFileSync('src/main.tsx','utf8');
const native=web.slice(web.indexOf('window.HavanaNativeMedia.openVideos('),web.indexOf('window.HavanaNativeMedia.openVideos(')+750);
assert(native.includes('resolveVideoPlaybackKey(video, mediaItems)'));
assert(native.includes('posterUrl: `/api/media/${encodeURIComponent(video.key)}/thumbnail`'));
assert(web.includes('className="viewerVideo"\n                        src={`/api/media/${encodeURIComponent(resolveVideoPlaybackKey(item, mediaItems))}/content`}'));
assert(web.includes('src={`/api/media/${encodeURIComponent(resolveVideoPlaybackKey(selectedMedia, mediaItems))}/content`}'));
assert(web.includes('link_not_confirmed') && web.includes('compatibleVideoSaving'));
assert(web.includes("originalKey: original.key, compatibleKey: chosenKey"));
assert(web.includes('?download=1'), 'original download endpoint must remain');

const worker=readFileSync('worker/index.ts','utf8');
assert(worker.includes("url.pathname === '/api/media/video-compatible' && request.method === 'POST'"));
assert(worker.indexOf("if (!authenticated)")<worker.indexOf("url.pathname === '/api/media/video-compatible'"), 'auth guard precedes metadata endpoint');
assert(worker.includes('isEligiblePlaybackVariant(original, candidate)'),'server must reject incorrect account/folder/video entries');
assert(worker.includes('await store.updateMedia({ ...original, compatibleVideoKey: compatibleKey })'),'mutate only original metadata');
assert(worker.includes('if ((original.compatibleVideoKey ?? null) !== compatibleKey)'),'avoid unnecessary write and catalog invalidation');
assert(worker.includes('...existing,\n          name: file.name?.trim()'),'Drive import must preserve compatibility link');
const endpoint=worker.slice(worker.indexOf("if (url.pathname === '/api/media/video-compatible'"),worker.indexOf("if (url.pathname === '/api/media')"));
assert(!/fetch\s*\(|deleteMedia|trashMedia|registerMedia\(|drive\/v3|refreshGoogleAccessToken|initiateDriveUpload/.test(endpoint),
  'link endpoint has no media network transfer, Drive write or destructive operation');
const nativeSource=readFileSync('android/app/src/main/java/com/havananice/cloud/NativeVideoActivity.kt','utf8');
assert(nativeSource.includes('player.setMediaItems('),'old native Media3 accepts web URL payload');
console.log('PASS: 18 synthetic variant cases and web/native/worker integration protections.');
