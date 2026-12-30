import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const root='android/app/src/main/java/com/havananice/cloud/photos/';
test('native photo source uses existing provider routes and exact derivative descriptor',()=>{
 const src=read(root+'NativePhotoSourcePolicy.kt');
 assert.match(src,/metadata.provider!="drime"\|\|row.accountId!="drime:primary"/);
 assert.match(src,/row.revision==identity.revision/);
 assert.match(src,/addQueryParameter\("drimeId",metadata.remoteId\)/);
 assert.match(src,/Expected\(size,sha\)/);
 assert.match(src,/Source\(direct\("display"\),hd.first,hd.second,fallback\)/);
 assert.doesNotMatch(src,/direct\("content"\)|canonical\("content"\)/);
});
test('candidate transfer stays private, bounded, revalidates access and uses no catalog item request',()=>{
 const src=read(root+'NativePhotoTransfer.kt');
 assert.match(src,/store.openVerified\(identity\)/);
 assert.match(src,/auth.isCurrent\(app,catalog,network\)/);
 assert.match(src,/store.canFit\(budget,stagingBytes=budget\)/);
 assert.match(src,/32\*1024/);
 assert.match(src,/output.fd.sync\(\)/);
 assert.match(src,/expected==null\|\|sha==expected.sha/);
 assert.match(src,/stillAuthorized=::authorized/);
 assert.match(src,/429,503->return Outcome.LIMITED/);
 assert.doesNotMatch(src,/api\/catalog|readBytes\(|Base64|WorkManager/);
});
test('no transfer activation, guard is additive to existing verified importer',()=>{
 const store=read(root+'NativePhotoStore.kt');
 const body=store.slice(store.indexOf('fun importVerified'),store.indexOf('fun readPilot'));
 assert.match(body,/stillAuthorized: \(\(\) -> Boolean\)\? = null/);
 assert.match(body,/check\(stillAuthorized\?\.invoke\(\) != false\)\s+db.setTransactionSuccessful\(\)/);
 for(const p of ['NativePhotoMessages.kt','NativePhotoRepairWorker.kt'])assert.doesNotMatch(read(root+p),/NativePhotoTransfer\(/);
 assert.doesNotMatch(read('src/features/offline/runPhotoSync.ts'),/NativePhotoTransfer/);
});
test('Google native delivery uses existing route metadata witness, not extra catalog requests',()=>{
 const src=read(root+'NativePhotoSourcePolicy.kt');
 assert.match(src,/metadata.driveRevision==row.revision/);
 assert.match(src,/x-hn-google-thumb/);assert.match(src,/x-hn-google-preview/);
 const transfer=read(root+'NativePhotoTransfer.kt');
 assert.match(transfer,/candidate.acceptsGoogle\(response.header\(candidate.google.header\)\)/);
 assert.match(transfer,/if\(!candidate.hasProof\(\)\)return Outcome.UNVERIFIED_SOURCE/);
 assert.match(transfer,/412->return Outcome.UNVERIFIED_SOURCE/);
 const worker=read('worker/media/delivery-routes.ts');
 const preview=worker.slice(worker.indexOf('const mediaPreviewMatch'),worker.indexOf('const mediaThumbnailMatch'));
 assert.match(preview,/nativePhoto\?'thumbnailLink,modifiedTime':'thumbnailLink'/);
 assert.match(preview,/metadata.modifiedTime!==revision/);
 assert.match(preview,/headers.set\('x-hn-google-preview'/);
 assert.equal((preview.match(/store.getMedia\(/g)||[]).length,1);
 assert.equal((preview.match(/store.getGoogleDeliveryAccount\(/g)||[]).length,1);
 assert.equal((preview.match(/metadataResult = await fetch\(/g)||[]).length,1);
});
test('candidate queue uses confirmed ledger and cancellation, cannot activate from old flow',()=>{
 const queue=read(root+'NativePhotoQueue.kt'),transfer=read(root+'NativePhotoTransfer.kt');
 assert.match(queue,/active.compareAndSet\(null,cancellation\)/);
 assert.match(queue,/NativePhotoSyncJournal.start\(app,catalog,owner\)/);
 assert.match(queue,/finalPlan.pending.isEmpty\(\)/);
 assert.match(queue,/NativePhotoSyncJournal.finish/);
 assert.match(queue,/failures>=3/);
 assert.match(transfer,/active\?\.cancel\(\)/);
 assert.match(transfer,/if\(!cancellation.attach\(call\)\)return Outcome.PAUSED/);
 assert.match(transfer,/store.openChunkRead\(identity.copy\(kind="thumbnail"\)\)/);
 assert.match(read(root+'NativePhotoQueueController.kt'),/const val ENABLED = false/);
 assert.match(read(root+'NativePhotoMessages.kt'),/if \(!NativePhotoQueueFeature.ENABLED\)/);
 assert.match(read(root+'NativePhotoRepairWorker.kt'),/if \(NativePhotoQueueFeature.ENABLED\) return@withContext Result.success/);
 assert.match(read('src/features/offline/runPhotoSync.ts'),/supportsNativePhotoQueue\?\.\(\)===true/);
});

test('native photo run uses an independent, cancellable device exchange without persistent or WebView cookie',()=>{
 const src=read(root+'NativePhotoRunSession.kt'),queue=read(root+'NativePhotoQueue.kt'),transfer=read(root+'NativePhotoTransfer.kt');
 const controller=read(root+'NativePhotoQueueController.kt'),bridge=read(root+'NativePhotoMessages.kt');
 assert.match(src,/NativeDeviceCredential.read\(app\).token\?:return null/);
 assert.match(src,/AppConfig.BASE_URL\+"\/api\/auth\/device"/);
 assert.match(src,/network.client\(25,wifiOnly\).newCall/);
 assert.match(src,/if\(!cancellation.attach\(call\)\)return null/);
 assert.match(src,/finally \{ cancellation.detach\(call\) \}/);
 assert.match(src,/NativeOfflineAccess.read\(app\)==grant/);
 assert.match(src,/response.code!=200\|\|!admitted\(\)/);
 assert.match(src,/header\(PROTOCOL_HEADER,PROTOCOL\)/);
 assert.ok(src.indexOf('if(!acceptsProtocol(response.headers(PROTOCOL_HEADER)))')<src.indexOf('val parsed=parseCookie'));

 assert.match(controller,/NativeOfflineAccess.currentBinding\(app\)/);
 assert.equal((controller.match(/NativePhotoRunSession.open\(/g)||[]).length,1);
 assert.match(transfer,/network.request\(candidate.url,auth.cookie\)/);
 assert.doesNotMatch(queue+transfer,/sessionCookie\(|CookieManager|NativeDeviceCredential/);
 assert.match(bridge,/credentialGeneration==credentialEpoch/);
 assert.match(bridge,/credentialGeneration\+\+; NativePhotoQueueController.cancelAll\(\)/);
 const auth=read('worker/auth/routes.ts');
 const device=auth.slice(auth.indexOf("url.pathname === '/api/auth/device'"),auth.indexOf("url.pathname === '/api/auth/login'"));
 assert.match(device,/deviceTokenMatches/);
 assert.match(device,/createSessionCookie/);
 assert.doesNotMatch(device,/getStore\(|recordLoginFailure|clearLoginFailures/);
});

test('legacy Drime grid is a distinct physical view and cannot complete the official photo plan',()=>{
 const src=read(root+'NativePhotoSourcePolicy.kt'),transfer=read(root+'NativePhotoTransfer.kt');
 const queue=read(root+'NativePhotoQueue.kt'),retention=read(root+'NativeThumbnailRetention.kt');
 assert.match(src,/identity.kind=="thumbnail"&&metadata.thumbnail==null/);
 assert.match(src,/NativeThumbnailRetentionPolicy.gridIdentity\(row\)/);
 assert.match(src,/fun hasProof\(\)=expected!=null\|\|google!=null/);
 const legacy=transfer.slice(transfer.indexOf('private fun copyLegacyGrid'),transfer.indexOf('internal data class Receipt'));
 assert.match(legacy,/store.openVerified\(grid.target\)/);
 assert.match(legacy,/response.header\("x-hn-drime-native-grid"\)!=grid.witness/);
 assert.match(legacy,/length !in 4L..NativeThumbnailRetentionPolicy.MAX.toLong\(\)/);
 assert.match(legacy,/store.importVerified\(grid.target/);
 assert.doesNotMatch(legacy,/store.importVerified\(original|\/content|\/preview/);
 assert.match(queue,/Outcome.GRID_UNAVAILABLE->\{[\s\S]*?unverified=progress.unverified\+1/);
 assert.match(retention,/grid-v1","thumbnail"/);
 assert.match(transfer,/store.openVerified\(identity\)\?\.use \{ true \}==true->Outcome.READY/);
});
