import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('native plan reads exact committed catalog stream and attestation, not network',()=>{
 const src=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoPlanner.kt');
 assert.match(src,/SequenceInputStream/);assert.match(src,/DigestInputStream/);
 assert.match(src,/store\.photoCatalogPart\(index\+\+\)/);
 assert.match(src,/attestation\.items==rows\.size/);
 assert.match(src,/digest\.digest\(\).*==catalog\.sha/);
 assert.match(src,/store\.photoCatalog\(\)==catalog/);
 assert.match(src,/store\.verifiedPhotoPage\(after,32\)/);
 assert.doesNotMatch(src,/fetch\(|newCall\(|WorkManager|\.delete\(|importVerified\(/);
});
test('native candidate plan requires grant and current revision; no scheduling or activation',()=>{
 const messages=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoMessages.kt');
 const plan=messages.slice(messages.indexOf('if (op == "photo-plan")'),messages.indexOf('if (op in setOf("sync-run-read"'));
 assert.match(plan,/NativeOfflinePreferences\.read\(activity\)\?\.enabled == true/);
 assert.match(plan,/NativeOfflineAccess\.read\(activity\)\?\.allows/);
 assert.match(plan,/catalog\.etag == request\.getString\("etag"\)/);
 assert.match(plan,/grantEpoch==accessGeneration/);
 assert.match(plan,/NativePhotoPlanner\.plan\(store,catalog,current\)/);
 assert.doesNotMatch(plan,/enqueue\(|\.delete\(|importVerified\(|newCall\(/);
 const flow=read('src/features/offline/runPhotoSync.ts');
 assert.doesNotMatch(flow,/photo-plan|NativePhotoPlanner/);
});
test('pure selector uses identity-bound receipts, visible photos and thumbnails-first tasks',()=>{
 const src=read('android/app/src/main/java/com/havananice/cloud/photos/NativePhotoPendingPlan.kt');
 assert.match(src,/keys\.add\(row\.key\)/);
 assert.match(src,/!row\.mime\.startsWith\("image\/"\) \|\| row\.trashed/);
 assert.match(src,/listOf\("thumbnail","preview"\)/);
 assert.match(src,/NativePhotoIdentity\(checkNotNull\(row\.accountId\),row\.key,row\.revision,kind\)/);
 assert.match(src,/verified\[identity\]/);
 assert.match(src,/ready !in 1\.\.NativePhotoFiles\.MAX_IMAGE_BYTES/);
});

test('optional quality cooldown is local and applied before the bounded tranche, never to missing copies',()=>{
 const base='android/app/src/main/java/com/havananice/cloud/photos/';
 const retry=read(base+'NativePhotoQualityRetry.kt');
 const planner=read(base+'NativePhotoPendingPlan.kt');
 const queue=read(base+'NativePhotoQueue.kt');
 assert.match(retry,/getSharedPreferences\("hn_native_photo_quality_retry_v1"/);
 assert.match(retry,/const val MAX_ENTRIES=4096/);
 assert.doesNotMatch(retry,/SQLiteDatabase|NativePhotoStore|OkHttp|fetch\(/);
 assert.match(planner,/qualityAllowed\(row,identity,upgrade\)/);
 assert.match(queue,/retry\.allows\(NativePhotoQualityRetry.key\(row,id,upgrade\),retryNow\)/);
 assert.match(queue,/for\(identity in plan.pending\)/);
 assert.match(queue,/providerHold=true/);
 assert.match(queue,/Outcome.MISSING,NativePhotoTransfer.Outcome.UNVERIFIED_SOURCE->[\s\S]*?NativePhotoQualityRetry.MISSING_MS/);
});
