import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {HAVANA_APP_MEDIA_PREFIX,havanaAppAssetKey,summarizeHavanaAppAssets,validateHavanaAppAsset}
 from '../worker/havana-v2-app-space.ts';
test('Separate HAVANA NICE APP namespace never overlaps original catalog',()=>{
 assert.equal(HAVANA_APP_MEDIA_PREFIX,'havana-app:v1:media:');
 for(const p of ['media:','folder:','upload:','google:','remote-media:'])
  assert.equal(HAVANA_APP_MEDIA_PREFIX.startsWith(p),false);
 assert.ok(havanaAppAssetKey('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa').startsWith(HAVANA_APP_MEDIA_PREFIX));
 assert.throws(()=>havanaAppAssetKey('media:personal'));
});
test('Verified photo/video usage counts only ready media and never exposes Drive identities',()=>{
 const asset=(kind,sizeBytes,status='ready')=>({id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  kind,sizeBytes,status,mimeType:kind==='photo'?'image/jpeg':'video/mp4',
  driveAccountId:'secret-account',driveRemoteId:'secret-file',createdAt:'2026-10-27'});
 const photo=asset('photo',5_000_000),video=asset('video',12_000_000);
 assert.equal(validateHavanaAppAsset(photo),true);
 assert.equal(validateHavanaAppAsset(video),true);
 assert.equal(validateHavanaAppAsset(asset('audio',100)),false);
 assert.deepEqual(summarizeHavanaAppAssets([photo,video,asset('video',500,'deleting')]),{
  space:'havana-nice-app',photoCount:1,videoCount:1,totalBytes:17_000_000,
  state:'reserved',uploadEnabled:false});
 assert.deepEqual(summarizeHavanaAppAssets([]),{
  space:'havana-nice-app',photoCount:0,videoCount:0,totalBytes:0,
  state:'reserved',uploadEnabled:false});
 assert.equal(JSON.stringify(summarizeHavanaAppAssets([photo])).includes('secret'),false);
});
test('Status route remains behind existing authentication and read-only',()=>{
 const source=readFileSync(new URL('../worker/index.ts',import.meta.url),'utf8');
 const at=source.indexOf("if (url.pathname === '/api/havana-nice-app/status'");
 assert.ok(at>source.indexOf('if (!authenticated)'));
 const route=source.slice(at,at+680);
 assert.match(route,/request.method === 'GET'/);
 assert.match(route,/getHavanaNiceAppStatus/);
 assert.doesNotMatch(route,/DELETE|POST|refreshGoogleAccessToken|registerMedia/);
 assert.match(source,/this.ctx.storage.list\(\{prefix:HAVANA_APP_MEDIA_PREFIX\}\)/);
});
