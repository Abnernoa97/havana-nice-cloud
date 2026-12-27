import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const source=read('src/app/view-projections.ts');
const {
  normalizeAppRoutePath,resolveAppPublicPage,connectedStorageBytes,usedStorageBytes,
  freeStorageBytes,trashStorageBytes,selectedTrashStorageBytes,findTrashViewerMedia,
  galleryViewDensityClass,mediaSelectedForDownload,
}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'strip'})).toString('base64'));

test('cleanup 01: route path strips trailing separators only, retaining root',()=>{
  assert.equal(normalizeAppRoutePath('/about////'),'/about');
  assert.equal(normalizeAppRoutePath('/'),'/');
  assert.equal(normalizeAppRoutePath('////'),'/');
  assert.equal(normalizeAppRoutePath('/about/?x'),'/about/?x');
  assert.equal(normalizeAppRoutePath('/About/'),'/About');
});
test('cleanup 02: only three exact public paths match without case folding',()=>{
  assert.equal(resolveAppPublicPage('/about'),'ABOUT');
  assert.equal(resolveAppPublicPage('/privacy'),'PRIVACY');
  assert.equal(resolveAppPublicPage('/terms'),'TERMS');
  assert.equal(resolveAppPublicPage('/About'),null);
  assert.equal(resolveAppPublicPage('/'),null);
  assert.equal(resolveAppPublicPage('/about/'),null);
});
const quotas=[
  {quotaLimit:100,quotaUsage:35},
  {quotaLimit:null,quotaUsage:null},
  {quotaLimit:300,quotaUsage:95},
];
test('cleanup 03: connected quota sum has no side effects or rounding',()=>{
  assert.equal(connectedStorageBytes(quotas),400);
  assert.equal(connectedStorageBytes([]),0);
  assert.equal(connectedStorageBytes([{quotaLimit:1.5,quotaUsage:null}]),1.5);
});
test('cleanup 04: usage quota sum excludes missing values',()=>{
  assert.equal(usedStorageBytes(quotas),130);
  assert.equal(usedStorageBytes([]),0);
  assert.equal(usedStorageBytes([{quotaLimit:null,quotaUsage:1.25}]),1.25);
});
test('cleanup 05: available quota clamp preserves historical max-zero fallback',()=>{
  assert.equal(freeStorageBytes(400,130),270);
  assert.equal(freeStorageBytes(10,50),0);
  assert.equal(freeStorageBytes(0,0),0);
});
const trash=[{key:'a',size:20},{key:'b',size:50},{key:'c',size:30}];
test('cleanup 06: trash total includes each record size once',()=>{
  assert.equal(trashStorageBytes(trash),100);
  assert.equal(trashStorageBytes([]),0);
});
test('cleanup 07: selected trash byte sum de-duplicates selected keys only',()=>{
  const before=JSON.stringify(trash);
  assert.equal(selectedTrashStorageBytes(trash,['a','a','c']),50);
  assert.equal(selectedTrashStorageBytes(trash,['not-found']),0);
  assert.equal(selectedTrashStorageBytes(trash,null),0);
  assert.equal(selectedTrashStorageBytes(trash,[]),0);
  assert.equal(JSON.stringify(trash),before);
});
test('cleanup 08: trash viewer returns the same item reference and null on missing',()=>{
  assert.strictEqual(findTrashViewerMedia(trash,'b'),trash[1]);
  assert.equal(findTrashViewerMedia(trash,'unknown'),null);
  assert.equal(findTrashViewerMedia(trash,null),null);
  assert.equal(findTrashViewerMedia(trash,''),null);
});
test('cleanup 09: gallery and trash share original density classes',()=>{
  assert.deepEqual([0,1,2,3].map(galleryViewDensityClass),[
    'view-list','view-large','view-medium','view-small',
  ]);
  assert.equal(galleryViewDensityClass(5),undefined);
});
test('cleanup 10: downloads preserve original source order and references',()=>{
  const items=[{key:'a',size:1},{key:'b',size:2},{key:'c',size:3}];
  const before=JSON.stringify(items);
  const selected=mediaSelectedForDownload(items,['c','a','c']);
  assert.deepEqual(selected.map(x=>x.key),['a','c']);
  assert.strictEqual(selected[0],items[0]);
  assert.notStrictEqual(selected,items);
  assert.equal(JSON.stringify(items),before);
  assert.deepEqual(mediaSelectedForDownload(items,[]),[]);
});
test('all derived App projections remain pure, keeping existing hooks and IO owners',()=>{
  const app=readAppImplementation();
  assert.match(app,/const path = normalizeAppRoutePath\(window\.location\.pathname\)/);
  assert.match(app,/const publicPage: PublicPage \| null = resolveAppPublicPage\(path\)/);
  assert.match(app,/\(\) => connectedStorageBytes\(googleAccounts\)/);
  assert.match(app,/\(\) => usedStorageBytes\(googleAccounts\)/);
  assert.match(app,/\(\) => trashStorageBytes\(trashItems\)/);
  assert.match(app,/\(\) => selectedTrashStorageBytes\(trashItems, trashDeleteKeys\)/);
  assert.match(app,/galleryViewDensityClass\(viewDensity\)/);
  assert.match(app,/galleryViewDensityClass\(trashViewDensity\)/);
  assert.match(app,/mediaSelectedForDownload\(mediaItems, selectedMediaKeys\)/);
  assert.doesNotMatch(source,/\bfetch\(|\blocalStorage\b|\bsessionStorage\b|\bwindow\.|\bdocument\.|\bindexedDB\b|\buseEffect\(|\buseMemo\(|\buseState\(/);
});
