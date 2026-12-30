import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const root='android/app/src/main/java/com/havananice/cloud/';
const read=p=>readFileSync(new URL('../'+root+p,import.meta.url),'utf8');
test('offline query extraction retains exact identity and read-only owner delegation',()=>{
 const inv=read('offline/NativeOriginalInventory.kt'),q=read('offline/NativeOriginalQueries.kt');
 assert.match(inv,/queries.policy\(db, kind\)/);
 assert.match(inv,/queries.receipt\(db, media\)/);
 assert.match(q,/id=\? AND kind=\? AND account_id=\? AND media_key=\? AND remote_id=\? AND revision=\?/);
 assert.match(q,/primaryMime==media.mime && primaryBytes==media.bytes && primarySha==media.sourceSha/);
 assert.match(q,/NativeOriginalPolicy.validQuota\(bytes\) && NativeOriginalPolicy.validHours\(hours\)/);
 assert.doesNotMatch(q,/SQLiteOpenHelper|db\.delete\(|db\.update\(|db\.insert|beginTransaction|CookieManager/);
});
test('poster decode remains asynchronous with active item and first-frame guard',()=>{
 const a=read('video/NativeVideoActivity.kt'),p=read('video/NativeVideoPoster.kt');
 assert.match(a,/Thread \{[\s\S]*?NativeVideoPoster.read\(url, mediaCookie\)[\s\S]*?runOnUiThread/);
 assert.match(a,/!isFinishing && !firstFrameRendered && activeKey == expectedKey/);
 assert.match(p,/connectTimeout = 10_000/);
 assert.match(p,/readTimeout = 15_000/);
 assert.match(p,/if \(mediaCookie.isNotBlank\(\)\) setRequestProperty\("Cookie", mediaCookie\)/);
 assert.match(p,/connection.inputStream.use \{ BitmapFactory.decodeStream\(it\) \}/);
 assert.doesNotMatch(p,/ExoPlayer|setImageBitmap|CookieManager/);
});
test('audio chooser keeps MIME, origin, capture and mode restrictions',()=>{
 const a=read('app/MainActivity.kt'),p=read('app/NativeAudioChooserPolicy.kt');
 assert.match(a,/if \(!NativeAudioChooserPolicy.accepts\(webView.url, fileChooserParams\)\) return false/);
 assert.match(p,/fileChooserParams.mode != WebChromeClient.FileChooserParams.MODE_OPEN/);
 assert.match(p,/fileChooserParams.isCaptureEnabled/);
 assert.match(p,/!NativeUrlPolicy\.isCloudOrigin\(pageUrl\.orEmpty\(\)\)/);
 assert.match(p,/"audio\/mpeg"/);
 assert.match(p,/"audio\/mp4"/);
 assert.doesNotMatch(p,/launch\(|onReceiveValue|addJavascriptInterface/);
});


test('original inventory delegates SQL projections and values without surrendering locks or transactions',()=>{
 const inv=read('offline/NativeOriginalInventory.kt'),q=read('offline/NativeOriginalQueries.kt'),v=read('offline/NativeOriginalRecordValues.kt');
 assert.match(inv,/queries.live\(db, lease\)/);
 assert.match(inv,/queries.reservedBytes\(db, kind\)/);
 assert.match(inv,/queries.playbackCandidate\(db, id, binding, now, playbackEpoch\) \?: return null/);
 assert.match(q,/id=\? AND session_binding=\? AND expires_at>\?/);
 assert.match(q,/if \(media.storageId\(\) != id\) return null/);
 assert.match(q,/"verified_at DESC","200"/);
 assert.match(q,/id=\? AND ticket=\? AND kind=\? AND bytes=\? AND deadline=\?/);
 assert.doesNotMatch(q,/db\.delete\(|db\.update\(|db\.insert|beginTransaction|SQLiteOpenHelper/);
 assert.doesNotMatch(v,/SQLiteDatabase|beginTransaction|\.delete\(|\.insert/);
 assert.match(v,/put\("primary_mime",media.mime\); put\("primary_bytes",media.bytes\)/);
 assert.match(inv,/recordValues.receipt\(media, body, verified, now, hours, binding\)/);
 assert.match(inv,/recordValues.lease\(lease\)/);
 assert.match(inv,/if \(!valid\(\) \|\| !live\(db, lease\)\) return@synchronized false/);
 assert.ok(inv.indexOf('db.insertWithOnConflict("original_copies"')<inv.indexOf('prior?.let { originalPaths.resolve'));
 assert.match(inv,/active === a/);
 assert.match(inv,/!live\(db, a\)/);
});


test('original revocation commits database state before deleting only private bodies',()=>{
 const inv=read('offline/NativeOriginalInventory.kt'),c=read('offline/NativeOriginalCleanup.kt');
 const revoke=inv.slice(inv.indexOf('fun revokeAll()'));
 assert.match(revoke,/synchronized\(owner\)/);
 assert.ok(revoke.indexOf('invalidatePending(db)')<revoke.indexOf('db.delete("original_copies"'));
 assert.ok(revoke.indexOf('db.endTransaction()')<revoke.indexOf('cleanup.deleteRevokedBodies()'));
 assert.match(revoke,/playbackEpoch\+\+/);
 const body=c.slice(c.indexOf('fun deleteRevokedBodies()'));
 assert.match(body,/NativeOfflineFiles.Kind.VIDEO,NativeOfflineFiles.Kind.AUDIO/);
 assert.match(body,/originalPaths.resolve\(kind,file.name\) \?: continue/);
 assert.match(body,/if \(!valid.delete\(\)\) ok = false/);
 assert.match(body,/return ok/);
 assert.doesNotMatch(body,/deleteRecursively|SQLiteDatabase|original_copies|original_leases/);
});


test('single upload worker delegates Google transfer without changing durable admission or progress',()=>{
 const w=read('uploads/UploadWorker.kt'),g=read('providers/google/NativeGoogleUpload.kt');
 assert.match(w,/private val googleApi = GoogleDriveUploadApi\(client, statusClient\)/);
 assert.match(w,/NativeGoogleUpload\(applicationContext, googleApi, chunkClient\)/);
 assert.match(w,/googleUpload.upload\(item, cookie, \{ notifyProgress\(\) \}, \{ notifyCurrentStatus\(\) \}, \{ isStopped \}\) \{ accountId, bytes ->/);
 assert.match(w,/UploadStore\.nextPending\(applicationContext, attempted\)/);
 const store=read('uploads/UploadStore.kt');
 const selector=store.slice(store.indexOf('internal fun selectNextPendingUpload'));
 assert.match(selector,/item\.id in attempted/);
 assert.match(selector,/item\.retryCount < current\.retryCount/);
 assert.match(selector,/item\.state != "QUEUED" && item\.state != "UPLOADING"/);
 assert.match(w,/CookieManager.getInstance\(\).getCookie/);
 assert.doesNotMatch(w,/UriChunkRequestBody|queryResumeStatus\(|persistCompletedFile\(/);
 assert.doesNotMatch(g,/CoroutineWorker|CookieManager|NativeDrimeUpload|setForeground|UploadScheduler/);
 assert.match(g,/if \(isStopped\(\)\) throw CancellationException/);
 assert.ok(g.indexOf('item = item.copy(finalChunkUncertain = true)')<g.indexOf('chunkClient.newCall(request)'));
 assert.ok(g.lastIndexOf('item = persistCompletedFile(item, file)')<g.lastIndexOf('google.registerMedia(item, cookie)'));
 assert.match(g,/check\(UploadStore.update\(applicationContext, completed\)\)/);
});


test('photo store retains sole database, synchronized admission and durable commit while delegating projections',()=>{
 const s=read('photos/NativePhotoStore.kt'),q=read('photos/NativePhotoQueries.kt'),v=read('photos/NativePhotoRecordValues.kt');
 assert.match(s,/SQLiteOpenHelper\(context.applicationContext, DB_NAME, null, 11\)/);
 assert.match(s,/NativeOriginalInventory\(this,/);
 assert.match(s,/@Synchronized\s+fun importVerified/);
 assert.match(s,/@Synchronized\s+fun completeRepair/);
 assert.match(s,/queries.receipt\(readableDatabase, identity\)/);
 assert.match(s,/queries.hasRepair\(db, job\)/);
 assert.match(s,/queries.matchingRepair\(db, identity, bytes\)/);
 assert.match(q,/id=\? AND account_id=\? AND media_key=\? AND revision=\? AND kind=\? AND bytes=\?/);
 assert.match(q,/id=\? AND ticket=\?/);
 assert.match(q,/"created_at ASC","8"/);
 assert.doesNotMatch(q,/SQLiteOpenHelper|\.delete\(|\.update\(|\.insert|beginTransaction|CookieManager/);
 assert.doesNotMatch(v,/SQLiteDatabase|SQLiteOpenHelper|beginTransaction|\.delete\(|\.insert/);
 assert.match(v,/put\("ticket", java.util.UUID.randomUUID\(\).toString\(\)\)/);
 assert.match(v,/put\("sha256", sha\)/);
 const body=s.slice(s.indexOf('fun importVerified'),s.indexOf('fun readPilot'));
 assert.ok(body.indexOf('NativePhotoFiles.writeVerified')<body.indexOf('NativePhotoRecordValues.receipt'));
 assert.ok(body.indexOf('writableDatabase.insertWithOnConflict')<body.indexOf('db.delete("photo_repairs"'));
 assert.ok(body.indexOf('db.endTransaction()')<body.indexOf('prior?.let'));
});


test('photo body helpers remain file-only while store owns clear authorization and shared capacity',()=>{
 const s=read('photos/NativePhotoStore.kt'),f=read('photos/NativePhotoFiles.kt');
 assert.match(s,/private val physicalBudget=NativePhotoPhysicalBudget \{ NativePhotoFiles.physicalBytes\(root\) \}/);
 assert.match(s,/private fun physicalBytes\(\): Long\? = physicalBudget.used\(\)/);
 const usage=s.slice(s.indexOf('fun photoUsage()'),s.indexOf('fun setPhotoQuota'));
 assert.ok(usage.indexOf('physicalBudget.invalidate()')<usage.indexOf('checkNotNull(physicalBytes())'));
 const write=s.slice(s.indexOf('fun importVerified('),s.indexOf('fun readPilot('));
 assert.ok(write.indexOf('physicalBudget.added(bytes)')<write.indexOf('db.beginTransaction()'));
 assert.match(write,/if \(file == null\) \{[\s\S]*?physicalBudget.invalidate\(\)/);
 const queue=read('photos/NativePhotoQueue.kt');
 assert.match(queue,/store.beginPhotoAdmissionBatch\(\)/);
 assert.match(queue,/finally \{[\s\S]*?budgetOwner\?\.endPhotoAdmissionBatch\(\)/);
 assert.match(f,/if\(!active \|\| known==null \|\| checks>=128\)/);
 assert.match(f,/if \(!root.exists\(\)\) 0L else root.listFiles\(\)\?\.filter \{ it.isFile \}\?\.sumOf \{ it.length\(\) \}/);
 assert.match(s,/NativePhotoFiles.verifiedFile\(root, saved.fileName, saved.mime, saved.bytes, saved.sha\)/);
 assert.match(f,/if \(!validMetadata\(mime, bytes, sha\)\) return null/);
 assert.match(f,/val file = resolve\(root, fileName\) \?: return null/);
 assert.match(f,/if \(!verify\(file, bytes, sha\)\) return null/);
 const clear=s.slice(s.indexOf('fun clearPilot()'),s.indexOf('companion object'));
 assert.match(s,/@Synchronized\s+fun clearPilot/);
 assert.ok(clear.indexOf('pauseRepairs()')<clear.indexOf('writableDatabase.delete("photo_copies"'));
 assert.ok(clear.indexOf('writableDatabase.delete("photo_copies"')<clear.indexOf('NativePhotoFiles.clearPrivateBodies(root)'));
 assert.match(f,/file.canonicalFile.parentFile != root.canonicalFile \|\| !file.delete\(\)/);
 assert.doesNotMatch(f,/SQLiteDatabase|SQLiteOpenHelper|CookieManager|deleteRecursively/);
});


test('document selection preserves Activity registration order, folder state and origin-gated delegation',()=>{
 const a=read('app/MainActivity.kt'),p=read('app/NativeDocumentPickers.kt');
 assert.match(a,/NativeDocumentPickers\(this, ::notifyWebStatus\)/);
 assert.match(a,/documentPickers.restore\(savedInstanceState\)/);
 assert.match(a,/documentPickers.save\(outState\)/);
 assert.match(a,/documentPickers.cancelLegacyAudioCallback\(\)/);
 assert.match(a,/if \(!isTrustedNativePage\(\)\) return\s+documentPickers.openNativePicker\(/);
 assert.match(a,/if \(!isTrustedNativePage\(\)\) return\s+documentPickers.openNativeAudioPicker\(/);
 assert.ok(a.indexOf('if (!NativeAudioChooserPolicy.accepts(webView.url, fileChooserParams)) return false')<a.indexOf('documentPickers.chooseLegacyAudio(filePathCallback)'));
 assert.equal((p.match(/activity.registerForActivityResult\(/g)||[]).length,3);
 assert.ok(p.indexOf('private val nativeAudioPicker')<p.indexOf('private val audioPicker'));
 assert.ok(p.indexOf('private val audioPicker')<p.indexOf('private val picker'));
 assert.match(p,/category = "audio"/);
 assert.match(p,/uri.scheme == "content"/);
 assert.match(p,/activity.contentResolver.takePersistableUriPermission/);
 assert.match(p,/pendingAudioFileCallback\?\.onReceiveValue\(null\)/);
 assert.doesNotMatch(p,/addJavascriptInterface|evaluateJavascript|CookieManager|NativeUrlPolicy/);
 assert.doesNotMatch(a,/registerForActivityResult\(|OpenableColumns|takePersistableUriPermission/);
});


test('native inventory has no identical Kotlin files and retains explicit storage owners',()=>{
 const files=readdirSync(new URL('../'+root,import.meta.url),{recursive:true}).filter(p=>typeof p==='string'&&p.endsWith('.kt'));
 const contents=files.map(p=>[p,read(p)]);
 assert.equal(new Set(contents.map(([,source])=>source)).size,contents.length,'identical Kotlin files');
 assert.deepEqual(contents.filter(([,source])=>/:\s*SQLiteOpenHelper\(/.test(source)).map(([p])=>p),['photos/NativePhotoStore.kt']);
 assert.deepEqual(contents.filter(([,source])=>/\bSimpleCache\(/.test(source)).map(([p])=>p),['video/NativeVideoSources.kt']);
 assert.deepEqual(contents.filter(([,source])=>/\baddJavascriptInterface\(/.test(source)).map(([p])=>p),['app/MainActivity.kt']);
 assert.doesNotMatch(contents.map(([,source])=>source).join('\n'),/androidx\.viewpager2|\bViewPager2\b|\bPagerAdapter\b/);
 const gradle=readFileSync(new URL('../android/app/build.gradle',import.meta.url),'utf8');
 assert.doesNotMatch(gradle,/androidx\.viewpager2:viewpager2/);
 assert.match(gradle,/applicationId 'com\.havananice\.cloud'/);
 assert.match(gradle,/androidx\.media3:media3-exoplayer/);
 const photos=read('photos/NativePhotoMessages.kt');
 assert.match(photos,/addWebMessageListener\(view, "HavanaNativePhotos", setOf\(AppConfig.BASE_URL\)\)/);
 assert.match(photos,/!isMainFrame \|\| !NativeUrlPolicy.isCloudOrigin\(sourceOrigin.toString\(\)\)/);
 const manifest=readFileSync(new URL('../android/app/src/main/AndroidManifest.xml',import.meta.url),'utf8');
 assert.match(manifest,/android:usesCleartextTraffic="false"/);
 assert.match(manifest,/android:allowBackup="false"/);
});


test('Google quota batching observes only confirmed registrations and flushes between transfers or on drain',()=>{
 const w=read('uploads/UploadWorker.kt'),g=read('providers/google/NativeGoogleUpload.kt');
 const api=read('providers/google/GoogleDriveUploadApi.kt'),p=read('providers/google/NativeGoogleQuotaBatch.kt');
 assert.equal((g.match(/onRegistered\(item.accountId, item.remoteSize \?: item.size\)/g)||[]).length,3);
 assert.equal((g.match(/google.registerMedia\(item, cookie\)\s+UploadStore.markDone\(applicationContext, item.id\)\s+onRegistered\(/g)||[]).length,3);
 assert.doesNotMatch(g,/refreshAccount\(/);
 assert.match(w,/while \(!isStopped\) \{\s+flushGoogleQuotas\(\)/);
 assert.match(w,/flushGoogleQuotas\(force = true\)\s+val drained/);
 assert.match(w,/googleQuotas.record\(accountId, bytes, SystemClock.elapsedRealtime\(\)\)/);
 assert.match(w,/if \(isStopped\) return\s+googleApi.refreshAccount/);
 assert.match(api,/val payload = JSONObject\(\).put\("id", accountId\)/);
 assert.match(api,/runCatching \{\s+statusClient.newCall\(request\).execute\(\).close\(\)/);
 assert.doesNotMatch(p,/CookieManager|SQLite|OkHttp|UploadStore|NativeDrime/);
 assert.match(p,/MAX_FILES = 8/);
 assert.match(p,/MAX_BYTES = 64L \* 1024 \* 1024/);
 assert.match(p,/MAX_AGE_MS = 30_000L/);
});
