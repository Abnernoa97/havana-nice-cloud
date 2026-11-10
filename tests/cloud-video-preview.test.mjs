import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const text=read('worker/video-preview-policy.ts');
const contract=await import('data:text/javascript;base64,'+
  Buffer.from(stripTypeScriptTypes(text,{mode:'strip'})).toString('base64'));
const {
  VIDEO_PREVIEW_PREFIX,VIDEO_PREVIEW_MAX_BYTES,VIDEO_PREVIEW_CHUNK_BYTES,
  matchesVideoPreviewSource,isVideoPreviewPayload,isVideoPreviewKey,sourceVideoRevision,
}=contract;
const source={
 key:'c24f0f9e-c07c-43df-af50-2c54c760ea93',
 remoteId:'drive-original',accountId:'drive-account',size:2_000_000_000,
 mimeType:'video/mp4',uploadedAt:'2026-11-10',
 driveModifiedAt:'2026-11-10T00:00:00.000Z',
};
const preview={
 sourceKey:source.key,sourceRemoteId:source.remoteId,
 sourceAccountId:source.accountId,sourceSize:source.size,
 sourceModifiedAt:source.driveModifiedAt,accountId:source.accountId,
 remoteId:'drive-preview',name:'.hn-video-preview-'+source.key+'.webm',
 mimeType:'video/webm',size:15_000_000,createdAt:'2026-11-10',
};

test('VIDEO light preview is a distinct Drive object with version-checked original ownership',()=>{
  assert.equal(VIDEO_PREVIEW_PREFIX,'video-preview:');
  assert.equal(VIDEO_PREVIEW_MAX_BYTES,192*1024*1024);
  assert.equal(VIDEO_PREVIEW_CHUNK_BYTES,4*1024*1024);
  assert.equal(sourceVideoRevision(source),source.driveModifiedAt);
  assert.equal(matchesVideoPreviewSource(preview,source),true);
  for(const changed of [
    {...source,remoteId:'another'},
    {...source,accountId:'another'},
    {...source,size:source.size+1},
    {...source,driveModifiedAt:'2026-11-11'},
    {...source,mimeType:'image/jpeg'},
    {...source,trashedAt:'now'},
    {...source,driveTrashed:true},
  ]) assert.equal(matchesVideoPreviewSource(preview,changed),false);
  assert.equal(matchesVideoPreviewSource(null,source),false);
  assert.equal(matchesVideoPreviewSource(preview,null),false);
});

test('VIDEO preview upload accepts WebM copies only and caps memory before any Drive session',()=>{
  assert.equal(isVideoPreviewKey(source.key),true);
  for(const key of [null,undefined,'../../../secret','', 'bad']) assert.equal(isVideoPreviewKey(key),false);
  const name='.hn-video-preview-'+source.key+'.webm';
  assert.equal(isVideoPreviewPayload(name,'video/webm',VIDEO_PREVIEW_MAX_BYTES),true);
  for(const [n,type,size] of [
    ['original.mp4','video/webm',1],
    [name,'video/mp4',1],
    [name,'video/webm',0],
    [name,'video/webm',VIDEO_PREVIEW_MAX_BYTES+1],
    [name,'video/webm',NaN],
    [name,'video/webm',Infinity],
    [name,'video/webm',1.2],
    ['../../'+name,'video/webm',1],
  ]) assert.equal(isVideoPreviewPayload(n,type,size),false);
});

test('Worker VIDEO preview path is authenticated, isolated, original-preserving and quota-gated',()=>{
  const worker=read('worker/index.ts');
  const main=worker.indexOf("if (!authenticated) {");
  const list=worker.indexOf("if (url.pathname === '/api/video-preview/list'");
  const stream=worker.indexOf('const videoPreviewContentMatch = url.pathname.match(');
  const start=worker.indexOf("if (url.pathname === '/api/video-preview/upload/session'");
  const chunks=worker.indexOf("if ((url.pathname === '/api/google/upload/chunk'");
  assert.ok(main>0&&list>main&&stream>main&&start>main&&chunks>start);
  const route=worker.slice(start,chunks);
  assert.match(route,/isVideoPreviewPayload\(name, type, size\)/);
  assert.match(route,/store\.getMedia\(sourceKey\)/);
  assert.match(route,/matchesVideoPreviewSource\(existing, original\)/);
  assert.match(route,/eligibleDriveUploadAccounts\(\[account\], size\)/);
  assert.match(route,/initiateDriveUpload\(token, name, 'video\/webm', size\)/);
  assert.match(route,/category: 'video-preview'/);
  assert.doesNotMatch(route,/\/api\/opfs\/|R2|caches\.default|registerMediaIdempotent/);
  const chunkRoute=worker.slice(chunks,worker.indexOf("if (url.pathname === '/api/oauth/google/start')",chunks));
  assert.match(chunkRoute,/\(upload\.category === 'video-preview'\) !== previewChunk/);
  assert.match(chunkRoute,/registerVideoPreviewFromUpload\(completedUpload, file\)/);
  assert.match(chunkRoute,/registerVideoPreviewFromUpload\(upload, null\)/);
  assert.match(chunkRoute,/previewChunk && length > VIDEO_PREVIEW_CHUNK_BYTES/);
  assert.ok(worker.includes("if (file.name && /^\\.hn-video-preview"),'Drive scan skips private preview objects');
  const write=worker.indexOf('async registerVideoPreviewFromUpload(');
  const stop=worker.indexOf('async registerMediaIdempotent(',write);
  const sourceRegistration=worker.slice(write,stop);
  assert.match(sourceRegistration,/matchesVideoPreviewSource\(record, original\)/);
  assert.match(sourceRegistration,/VIDEO_PREVIEW_PREFIX \+ record\.sourceKey/);
  assert.doesNotMatch(sourceRegistration,/registerMedia|catalogChanged|caches\.default|R2|OPFS/);
  const download=worker.indexOf("if (url.searchParams.get('download') === '1')");
  assert.ok(download>stream,'existing authenticated original download remains');
  const streamRoute=worker.slice(stream,worker.indexOf('Range-capable, authenticated AUDIO stream',stream));
  assert.match(streamRoute,/matchesVideoPreviewSource\(preview, original\)/);
  assert.match(streamRoute,/content-type': 'video\/webm'/);
  assert.match(streamRoute,/status: remote\.status/);
  assert.match(streamRoute,/cache-control': 'private, no-store, no-transform'/);
  assert.doesNotMatch(streamRoute,/caches\.default|OPFS|R2/);
});

test('React uses the existing encoder in memory and retains original in both web and native video viewers',()=>{
  const client=read('src/features/video/cloud-video-preview.ts');
  const upload=read('src/features/video/cloud-video-preview-upload.ts');
  const encoder=read('src/services/video-compression.ts');
  const viewer=read('src/features/viewer/ViewerMediaCarousel.tsx');
  const details=read('src/features/viewer/ViewerDetailsSheet.tsx');
  const app=read('src/app/App.tsx');
  assert.match(upload,/maxHeight: 720/);
  assert.match(upload,/bitsPerSecond: 1_100_000/);
  assert.match(upload,/onChunk: async part =>/);
  assert.match(upload,/if \(bytes > VIDEO_PREVIEW_MAX_BYTES\)/);
  assert.match(upload,/new Blob\(chunks, \{ type: output\.mimeType \}\)/);
  assert.match(upload,/\/api\/video-preview\/upload\/session/);
  assert.match(upload,/\/api\/video-preview\/upload\/chunk/);
  assert.match(encoder,/options\.maxHeight && video\.videoHeight > options\.maxHeight/);
  assert.match(encoder,/canvas\.captureStream\(24\)/);
  assert.match(encoder,/sourceStream\.getAudioTracks\(\)/);
  assert.match(viewer,/matchesVideoPreviewSource\(cloudPreview, item\)/);
  assert.match(viewer,/localVideo\?\.url \|\| remoteVideoSrc/);
  assert.match(viewer,/preload=\{localVideo\?\.url \? 'auto' : 'none'\}/);
  assert.match(details,/CREAR VERSIÓN LIGERA · 720P/);
  assert.match(details,/onCancelPreview/);
  assert.match(app,/fetchCloudVideoPreviews\(\)/);
  assert.match(app,/createCloudVideoPreview\(item,/);
  assert.match(app,/cloudVideoPreviewContentUrl\(video\.key, cloudVideoPreviews\[video\.key\]\.remoteId\)/);
  assert.match(app,/onDownload=\{\(\) => downloadMediaRecords\(\[viewerMedia\]\)\}/);
  assert.match(client,/await import\('\.\/cloud-video-preview-upload'\)/);
  for(const file of [client,upload,details,viewer]) {
    assert.doesNotMatch(file,/\bindexedDB\b|\bcaches\.open\b|\/api\/opfs\/video|\/cdn-cgi\/stream/);
  }
  assert.doesNotMatch(client,/env\.R2|R2_BUCKET|fetch\(['"]\/api\/r2/);
});
