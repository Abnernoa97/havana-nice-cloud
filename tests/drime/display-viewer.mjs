import { readAppImplementation } from '../helpers/app-source.mjs';
import { readWorkerImplementation } from '../helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {bytes,item,intent} from './display-fixture.mjs';

const historical=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync('src/features/drime/historical-source.ts','utf8'),{mode:'strip'})).toString('base64'));
test('C14 admits only existing exact original bytes with live Drime identity, no network',async()=>{
 const source=new Blob([bytes],{type:'image/jpeg'});
 const photo={...item,key:'drime:00000000-0000-4000-8000-000000000001',size:source.size,sha256Checksum:intent.sha256};
 const file=await historical.verifiedHistoricalDrimeSource(photo,source,()=>photo,()=>true);
 assert.ok(file instanceof File);assert.equal(file.size,source.size);assert.equal(file.type,source.type);assert.deepEqual(new Uint8Array(await file.arrayBuffer()),bytes);
 for(const patch of [{storageProvider:'google-drive'},{accountId:'wrong'},{trashedAt:'now'},{driveTrashed:true},{remoteHash:'changed'},{uploadedAt:'changed'},{drimeDisplayPreview:{remoteId:'3'}},{sha256Checksum:'c'.repeat(64)}]){
  assert.equal(await historical.verifiedHistoricalDrimeSource(photo,source,()=>({...photo,...patch}),()=>true),undefined);
 }
 assert.equal(await historical.verifiedHistoricalDrimeSource(photo,source,()=>photo,()=>false),undefined);
 assert.equal(await historical.verifiedHistoricalDrimeSource(photo,source.slice(0,10,'image/jpeg'),()=>photo,()=>true),undefined);
 const corrupt=bytes.slice();corrupt[10]^=1;
 assert.equal(await historical.verifiedHistoricalDrimeSource(photo,new Blob([corrupt],{type:'image/jpeg'}),()=>photo,()=>true),undefined);
 let reads=0;assert.equal(await historical.verifiedHistoricalDrimeSource(photo,source,()=>++reads===1?photo:{...photo,trashedAt:'now'},()=>true),undefined);
 const tooLarge={...photo,size:historical.HISTORICAL_DRIME_SOURCE_MAX+1};
 assert.equal(await historical.verifiedHistoricalDrimeSource(tooLarge,source,()=>tooLarge,()=>true),undefined);
 const c=readFileSync('src/features/drime/historical-source.ts','utf8');
 assert.doesNotMatch(c,/fetch\(|localStorage|indexedDB|setTimeout|setInterval/);
});

test('historical HD bridge is lazy and only reuses decoded active Drime original, never requests content',()=>{
 const viewer=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const bridge=readFileSync('src/features/drime/historical-display.ts','utf8');
 const upload=readFileSync('src/features/drime/display-upload.ts','utf8');
 assert.match(viewer,/localMode==='online'/);
 assert.match(viewer,/decodedOriginal===originalSrc/);
 assert.match(viewer,/historicalAttempt.current===attempt/);
 const app=readAppImplementation();
 const carousel=readFileSync('src/features/viewer/ViewerMediaCarousel.tsx','utf8');
 assert.doesNotMatch(viewer,/import\([^\n]*drime\/historical-display/);
 assert.match(app,/import\('\.\.\/features\/drime\/historical-display'\)/);
 assert.match(app,/prepareHistoricalDisplay=\{prepareHistoricalDrimeDisplay\}/);
 assert.match(carousel,/prepareHistoricalDisplay=\{prepareHistoricalDisplay\}/);
 assert.match(viewer,/void prepareHistoricalDisplay\(item,originalSrc,/);
 assert.match(viewer,/return\(\)=>controller.abort\(\)/);
 assert.match(bridge,/ownedUrl.startsWith\('blob:'\+location.origin\+'\/'\)/);
 assert.match(bridge,/if\(!await canPrepare\(\)\|\|!valid\(\)\)return/);
 assert.match(bridge,/fetch\(ownedUrl,\{signal\}\)/);
 assert.match(bridge,/verifiedHistoricalDrimeSource\(item,source,readLive,valid\)/);
 assert.match(bridge,/tryDisplayUpload\(file,item.key.slice\('drime:'.length\),item.sha256Checksum,valid\)/);
 assert.equal((bridge.match(/await fetch\(/g)||[]).length,2);
 assert.doesNotMatch(bridge,/fetch\([^\n]*\/content|localStorage|indexedDB|setInterval/);
 assert.match(upload,/if\(!preview\|\|!stillCurrent\(\)\)return/);
});

test('C15 decoded HD is an independent visible layer, clears on identity or slide change and preserves original zoom',()=>{
 const v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const layer=readFileSync('src/features/viewer/DrimeDisplayLayer.tsx','utf8');
 assert.match(v,/\[visibleHd,setVisibleHd\]=useState\(false\)/);
 assert.doesNotMatch(v,/import[^\n]*drime-display-proof/);
 assert.match(v,/onVisibilityChange=\{setVisibleHd\}/);
 assert.match(v,/\(!displayFailed&&!recoveringCatalog&&drimeRemote.status!=='limited'&&drimeRemote.status!=='error'\) \|\| remoteAccessDenied \|\| visibleHd/);
  assert.match(v,/!canRequestOriginal \|\| navigator.onLine === false/);
 assert.match(v,/!visibleDisplay && !visibleHd && !originalReady/);
 assert.match(layer,/const imageUrl=sessionUrl\|\|image.url/);
 assert.match(layer,/visible=Boolean\(canRead&&imageUrl&&decoded===imageUrl\)/);
 const gestures=readFileSync('src/features/viewer/usePhotoGestures.ts','utf8');
 assert.match(gestures,/scale >= 2\.25 && !originalRequestedRef.current/);
 assert.match(v,/usePhotoGestures\(\{/);
 assert.match(gestures,/if\(hdRef.current\)hdRef.current.style.transform=value/);
 assert.match(layer,/await node.decode\(\)/);
 assert.match(layer,/onVisibilityChange\(visible\)/);
 assert.match(layer,/return\(\)=>onVisibilityChange\(false\)/);
 assert.match(layer,/\[visible,proofKey,imageUrl,onVisibilityChange\]/);
});

test('C14 rechecks the exact historical source identity throughout encoding and before upload',()=>{
 const photo={...item,key:'drime:00000000-0000-4000-8000-000000000001',size:bytes.length,sha256Checksum:intent.sha256};
 assert.equal(historical.historicalDrimeSourceCurrent(photo,photo),true);
 for(const patch of [{remoteId:'9'},{remoteHash:'new'},{size:photo.size+1},{mimeType:'image/png'},{sha256Checksum:undefined},{uploadedAt:'new'},{trashedAt:'now'},{drimeDisplayPreview:{remoteId:'9'}}]){
  assert.equal(historical.historicalDrimeSourceCurrent(photo,{...photo,...patch}),false);
 }
 assert.equal(historical.historicalDrimeSourceCurrent(photo,undefined),false);
 const bridge=readFileSync('src/features/drime/historical-display.ts','utf8');
 assert.match(bridge,/const valid=\(\)=>[^\n]+historicalDrimeSourceCurrent\(item,readLive\(\)\)/);
 assert.match(bridge,/tryDisplayUpload\(file,item.key.slice\('drime:'.length\),item.sha256Checksum,valid\)/);
 const uploader=readFileSync('src/features/drime/display-upload.ts','utf8');
 assert.ok(uploader.indexOf('if(!preview||!stillCurrent())return;')<uploader.indexOf("await fetch('/api/drime/upload/display'"));
});

test('native-confirmed Drime uploads use the same canonical source proof as PWA; legacy without SHA is excluded',async()=>{
 const coordinator=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync('integrations/drime/coordinator.ts','utf8'),{mode:'strip'})).toString('base64'));
 const spec={id:'00000000-0000-4000-8000-000000000001',name:'photo.jpg',size:bytes.length,mime:'image/jpeg',sha256:intent.sha256,folderKey:null,eventName:'event'};
 const journal={...coordinator.newDrimeJournal(spec,0),stage:'verified',remote:{remoteId:'1',remoteHash:'original',name:spec.name,size:spec.size,mimeType:spec.mime,privateEntry:true}};
 const photo=coordinator.projectDrimeMedia(journal,true,'2026-12-07');
 const file=await historical.verifiedHistoricalDrimeSource(photo,new Blob([bytes],{type:'image/jpeg'}),()=>photo,()=>true);
 assert.ok(file instanceof File);
 const old={...photo,sha256Checksum:undefined};
 assert.equal(await historical.verifiedHistoricalDrimeSource(old,new Blob([bytes],{type:'image/jpeg'}),()=>old,()=>true),undefined);
 const native=readFileSync('android/app/src/main/java/com/havananice/cloud/providers/drime/NativeDrimeUpload.kt','utf8');
 const direct=readFileSync('android/app/src/main/java/com/havananice/cloud/providers/drime/direct/NativeDrimeDirectUpload.kt','utf8');
 const api=readFileSync('android/app/src/main/java/com/havananice/cloud/providers/drime/direct/NativeDrimeDirectApi.kt','utf8');
 const engine=readFileSync('android/app/src/main/java/com/havananice/cloud/providers/drime/direct/NativeDrimeDirectEngine.kt','utf8');
 assert.match(native,/original\.drimeSha256 \?: pending\(\)/);
 assert.match(direct,/NativeDrimeSource\(context, original, stopped\)\.checksum\(\)/);
 assert.match(direct,/drimeSha256 = hash/);
 assert.match(api,/\.put\("sha256", sourceHash\)/);
 assert.match(engine,/receipt\.sha256 == sourceHash/);
 assert.match(engine,/receipt\.privateEntry && receipt\.exactObject && receipt\.verified && receipt\.catalogued/);
 assert.match(native,/\.put\("sha256", hash\)/);
 assert.match(native,/receipt\.optString\("sha256Checksum"\), hash, remoteId/);
 assert.match(native,/j\.optString\("stage"\) != "catalogued"\) pending\(\)/);
 const w=readWorkerImplementation();
 assert.match(w,/journal\?\.stage!=='catalogued'\|\|journal\.item\?\.key!=='drime:'\+id\|\|journal\.item\.sha256Checksum!==sha/);
});


test('Drime neighbor retains decoded HD without a cold HD request; exact proof remains mandatory',()=>{
 const v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const layer=readFileSync('src/features/viewer/DrimeDisplayLayer.tsx','utf8');
 assert.match(v,/isDrime && prepareLocal && \(!offlineMode \|\| canRecoverDirect\) && item.drimeDisplayPreview/);
 assert.match(v,/mode=\{localMode\} isActive=\{isActive\}/);
 assert.match(layer,/canRead&&!sessionUrl&&\(isActive\|\|!!proof&&retainedKey===proofKey\)/);
 assert.match(layer,/isActive\?2:1,proofKey/);
 assert.match(layer,/setRetainedKey\(proofKey\)/);
 assert.match(layer,/useDrimeSessionImage\(proof,!!proof\)/);
 assert.doesNotMatch(layer,/warmKey/);
 const gestures=readFileSync('src/features/viewer/usePhotoGestures.ts','utf8');
 assert.match(gestures,/\(!isDrime \|\| !remoteAccessDenied\)/);
  assert.match(gestures,/isActive && canRequestOriginal && scale >= 2\.25/);
});


test('connected quota recovery may request active HD with exact locator, never session memory or a cold neighbor',()=>{
 const layer=readFileSync('src/features/viewer/DrimeDisplayLayer.tsx','utf8');
 const viewer=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const select=new Function('mode','src','drimeCachedSnapshotHint','item','return '+layer.match(/const recoveryHint=(.*);/)[1]);
 for(const mode of [null,'online','pending'])assert.equal(select(mode,'/display?drimeId=1',()=> 'verified',{}),'');
 assert.equal(select('offline','/display',()=> 'verified',{}),'');
 assert.equal(select('offline','/display?drimeId=1',()=> '',{}),'');
 assert.equal(select('offline','/display?drimeId=1',()=> 'verified',{}),'verified');
 assert.match(layer,/proof,!!recoveryHint,undefined,canRead\?item:undefined/);
 assert.match(layer,/useDrimeSessionImage\(proof,!!proof\)/);
 assert.match(viewer,/No se pudo cargar la vista previa/);
});

 test('confirmed active Drime originals do not wait on an absent optional preview',()=>{
 const v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const block=v.slice(v.indexOf('// As with the Google image path'),v.indexOf('// An explicitly opened photo must not wait'));
 assert.match(block,/!isActive \|\| !canRequestOriginal \|\| remoteAccessDenied/);
 assert.match(block,/item\.drimeThumbnail \|\| item\.drimeDisplayPreview/);
 assert.match(block,/originalRequestedRef\.current = true/);
 assert.match(block,/setLoadOriginal\(true\)/);
 });

test('HD01 only a decoded exact online Drime original remains mounted within the existing neighbor window',()=>{
 const v=readFileSync('src/features/viewer/ViewerPhotoSurface.tsx','utf8');
 const g=readFileSync('src/features/viewer/usePhotoGestures.ts','utf8');
 assert.match(v,/continuity=prepareLocal&&!offlineMode&&!queueOriginal&&item.size<=16\*1024\*1024/);
 assert.match(v,/drimePaintContinuityKey\(item,authenticatedItem,localMode===null\?'online':localMode,fileSessionConfirmed,navigator.onLine!==false\)/);
 assert.match(v,/retainedOriginal\?\.proof===continuity&&retainedOriginal.src===originalUrl&&decodedOriginal===originalUrl/);
 assert.match(v,/node.naturalWidth\*node.naturalHeight<=16_000_000/);
 assert.match(v,/\(isActive && requestOriginalNow && canRequestOriginal\) \|\| retainDecodedOriginal/);
 assert.match(v,/setDecodedOriginal\(null\);\s*setRetainedOriginal\(null\);\s*setLoadOriginal\(false\)/);
 assert.match(g,/if\(!retainDecodedOriginal\)\{\s*setDecodedOriginal\(null\);\s*setLoadOriginal\(false\);\s*originalRequestedRef.current = false;/);
 assert.match(v,/queueOriginal && isActive && loadOriginal && canRequestOriginal/);
 assert.match(v,/if\(!continuity\|\|retainedOriginal\?\.proof!==continuity\)setRetainedOriginal\(null\)/);
});
