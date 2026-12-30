import { readAppImplementation } from './helpers/app-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const root='android/app/src/main/java/com/havananice/cloud/';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const photoSchema=read(root+'photos/NativePhotoSchema.kt');
const photoQueries=read(root+'photos/NativePhotoQueries.kt');
const originalSchema=read(root+'offline/NativeOriginalSchema.kt');
test('native photo repair uses one durable queue, non-destructive upgrade, and bounded Wi-Fi work',()=>{
 const store=read(root+'photos/NativePhotoStore.kt'),worker=read(root+'photos/NativePhotoRepairWorker.kt'),network=read(root+'offline/NativeOfflineNetwork.kt');
 assert.match(photoSchema,/if \(oldVersion == 1\) createRepairQueue\(db\)/);
 assert.match(photoSchema,/require\(oldVersion in 1\.\.10 && newVersion == 11\)/);
 assert.match(photoSchema,/createRepairPolicy\(db\)/);
 assert.doesNotMatch(store,/DROP TABLE|deleteRecursively/);
 assert.match(store,/if \(count >= 32\) return 0/);
 assert.match(store,/SQLiteDatabase\.CONFLICT_IGNORE/);
 assert.match(store,/id=\? AND ticket=\?/);
 assert.match(store,/if \(!hasRepair\(job\) \|\| data\.size\.toLong\(\) != job\.bytes\) return false/);
 assert.match(store,/pauseRepairs\(\)\s+writableDatabase\.delete\("photo_copies"/);
 assert.match(store,/if \(job\.attempts >= 2\) discardRepair/);
 assert.match(worker,/CoroutineWorker/);
 assert.match(worker,/NetworkType\.UNMETERED/);
 assert.match(network,/TRANSPORT_WIFI/);
 assert.match(network,/NET_CAPABILITY_NOT_METERED/);
 assert.match(network,/NET_CAPABILITY_VALIDATED/);
 assert.match(network,/socketFactory\(network\.socketFactory\)/);
 assert.match(network,/\.dns\(object : Dns \{/);
 assert.match(network,/network\.getAllByName\(hostname\)/);
 assert.match(worker,/setRequiresStorageNotLow\(true\)/);
 assert.match(worker,/if \(runAttemptCount >= 5\) return@withContext Result\.failure/);
 assert.match(worker,/!store\.canFit\(job\.bytes, job\)/);
 assert.match(worker,/ExistingWorkPolicy\.APPEND_OR_REPLACE else ExistingWorkPolicy\.KEEP/);
});
test('download revalidates authorized catalog and revision before a bounded native commit',()=>{
 const worker=read(root+'photos/NativePhotoRepairWorker.kt');
 assert.match(worker,/addPathSegments\("api\/catalog\/item"\)/);
 assert.doesNotMatch(worker,/\/api\/bootstrap/);
 assert.equal((worker.match(/if \(!matchesPhoto\(job\.identity,session\)\) throw Stale/g)||[]).length,2);
 assert.match(worker,/cookie\(\) != session/);
 assert.match(worker,/item\.optString\("accountId"\) == id\.accountId && revision == id\.revision/);
 assert.match(worker,/if \(response\.code != 200\) throw IOException\("catalog_item_unavailable"\)/);
 assert.match(worker,/addPathSegment\(id\.mediaKey\)\.addPathSegment\(id\.kind\)/);
 assert.match(worker,/LEGACY-ORIGINAL/);
 assert.match(worker,/out\.size\(\)\.toLong\(\)\+read > job\.bytes/);
 assert.match(worker,/response\.code in listOf\(401,403\)/);
 assert.match(worker,/catch \(e: Unauthorized\) \{\s+store\.pauseRepairs\(\)/);
 assert.doesNotMatch(worker,/\/content|\/api\/audio|drive\.google|SharedPreferences/);
});
test('web calls repair only for opted-in authenticated missing existing body; old APKs are unaffected',()=>{
 const cache=read('src/features/offline/cache.ts'),port=read('src/features/offline/native-photo-port.ts'),activity=read(root+'app/MainActivity.kt'),messages=read(root+'photos/NativePhotoMessages.kt');
 assert.match(cache,/receipt\.bytes, access\.mode === 'authenticated', settings\.autoWifi === true/);
 assert.match(port,/supportsNativePhotoRepair\?\.\(\) === true/);
 assert.match(port,/!web && authenticated && autoWifi && supportsRepair\(\) && !blocked/);
 assert.match(port,/if \(!bridge\(\) \|\| !supportsRepair\(\)\) return/);
 assert.match(messages,/op == "repair" && repairsPaused/);
 assert.match(messages,/NativePhotoRepairScheduler\.cancel\(activity\)/);
 assert.match(activity,/photoMessages\?\.ensureRepairs\(\)/);
 assert.match(readAppImplementation(),/autoWifi \? Promise\.resolve\(\) : setPhotoRepairWifi\(false\)/);
});

test('storage pressure reclaims only aged temporary writes and preserves finalized photos without receipts',()=>{
 const store=read(root+'photos/NativePhotoStore.kt'),files=read(root+'photos/NativePhotoFiles.kt');
 assert.match(store,/if \(fits\(\)\) return true/);
 assert.match(store,/queries\.referencedFiles\(readableDatabase\)/);
 assert.match(photoQueries,/db\.query\("photo_copies", arrayOf\("file_name"\)/);
 assert.match(store,/NativePhotoFiles\.reclaimOrphans\(root, referenced, System\.currentTimeMillis\(\)\)/);
 assert.match(files,/file\.name in referenced/);
 assert.match(files,/if \(file\.name in referenced \|\| !tempPattern\.matches\(file\.name\)\) continue/);
 const cleanup=files.slice(files.indexOf('fun reclaimOrphans'),files.indexOf('fun physicalBytes'));
 assert.doesNotMatch(cleanup,/filePattern\.matches/);
 assert.match(files,/Files\.isSymbolicLink/);
 assert.match(files,/modified > now - ORPHAN_GRACE_MS/);
});

test('Wi-Fi disable is durable and invalidates outstanding repair tickets atomically',()=>{
 const store=read(root+'photos/NativePhotoStore.kt'),messages=read(root+'photos/NativePhotoMessages.kt');
 assert.match(photoSchema,/CREATE TABLE photo_repair_policy/);
 const setting=store.slice(store.indexOf('fun setRepairsEnabled'),store.indexOf('private fun receipt('));
 assert.ok(setting.indexOf('db.beginTransaction()')<setting.indexOf('db.update("photo_repair_policy"'));
 assert.ok(setting.indexOf('db.delete("photo_repairs"')<setting.indexOf('db.setTransactionSuccessful()'));
 assert.match(setting,/if \(!enabled\) db.delete/);
 assert.match(store,/if \(!repairsEnabled\(db\)\) return 0/);
 assert.match(store,/if \(!repairsEnabled\(db\)\) return emptyList\(\)/);
 assert.match(store,/if \(!repairsEnabled\(readableDatabase\)\) return false/);
 assert.ok(messages.indexOf('setRepairsEnabled(enabled)')<messages.indexOf('if (!enabled) NativePhotoRepairScheduler.cancel'));
});

test('one store reserves capacity for pending repair tickets and credits only the active ticket',()=>{
 const store=read(root+'photos/NativePhotoStore.kt'),files=read(root+'photos/NativePhotoFiles.kt');
 assert.match(photoQueries,/SELECT COALESCE\(SUM\(bytes\),0\) FROM photo_repairs/);
 assert.match(store,/repair\.bytes != bytes \|\| !hasRepair\(repair\)/);
 assert.match(store,/reserved - \(repair\?\.bytes \?: 0L\)/);
 assert.match(store,/fitsCapacity\(used, freeAfterOriginalReservations, outstanding, bytes, quota, stagingBytes\)/);
 assert.match(store,/importVerified\(job\.identity, mime, job\.bytes, NativePhotoFiles\.sha256\(data\), it, repair = job\)/);
 assert.match(files,/free >= FREE_RESERVE_BYTES \+ reserved \+ incoming/);
});

test('network repair preserves the previous verified digest and identity even when its body is lost',()=>{
 const store=read(root+'photos/NativePhotoStore.kt');
 assert.match(store,/repair\.identity != identity \|\| repair\.bytes != bytes \|\| !hasRepair\(repair\)/);
 const guard='if (prior != null && (prior.sha != sha || prior.bytes != bytes || prior.mime != mime)) return false';
 assert.ok(store.includes(guard));
 assert.ok(store.indexOf(guard)<store.indexOf('NativePhotoFiles.writeVerified(root, source, bytes, sha)'));
});

test('verified web import satisfies only its own repair reservation in the receipt transaction',()=>{
 const store=read(root+'photos/NativePhotoStore.kt');
 assert.match(store,/val reservation = repair \?: matchingRepair\(identity, bytes\)/);
 assert.match(store,/if \(matches && reservation != null\) discardRepair\(reservation\)/);
 assert.match(store,/if \(!canFit\(bytes, reservation\)\) \{\s*onCapacityDenied\(\)\s*return false/);
 assert.match(photoQueries,/id=\? AND account_id=\? AND media_key=\? AND revision=\? AND kind=\? AND bytes=\?/);
 const body=store.slice(store.indexOf('val file = NativePhotoFiles.writeVerified'),store.indexOf('fun readPilot'));
 assert.ok(body.indexOf('db.beginTransaction()')<body.indexOf('writableDatabase.insertWithOnConflict'));
 assert.ok(body.indexOf('writableDatabase.insertWithOnConflict')<body.indexOf('db.delete("photo_repairs"'));
 assert.ok(body.indexOf('db.delete("photo_repairs"')<body.indexOf('db.setTransactionSuccessful()'));
 assert.ok(body.indexOf('db.endTransaction()')<body.indexOf('prior?.let'));
});

test('abandoned reservations expire independently of verified photo retention',()=>{
 const store=read(root+'photos/NativePhotoStore.kt');
 assert.match(store,/REPAIR_TICKET_MAX_AGE_MS = 24L \* 60 \* 60 \* 1000/);
 const prune=store.slice(store.indexOf('private fun pruneExpiredRepairs'),store.indexOf('private fun matchingRepair'));
 assert.match(prune,/db\.delete\("photo_repairs", "created_at <= \?", arrayOf\(\(now - REPAIR_TICKET_MAX_AGE_MS\)\.toString\(\)\)\)/);
 assert.doesNotMatch(prune,/photo_copies|root\.|File\(/);
 for(const [start,end] of [['fun canFit','data class Repair'],['fun matchingRepair','fun queueRepair'],['fun pendingRepairs','fun hasRepair'],['fun hasRepair','fun discardRepair']]){
   const body=store.slice(store.indexOf(start),store.indexOf(end));
   assert.match(body,/pruneExpiredRepairs\(db\)/);
 }
 assert.match(store,/if \(!hasRepair\(job\) \|\| data\.size\.toLong\(\) != job\.bytes\) return false/);
});

test('repair admission and worker share exact identity and integrity preflight',()=>{
 const store=read(root+'photos/NativePhotoStore.kt'),worker=read(root+'photos/NativePhotoRepairWorker.kt');
 const preflight=store.slice(store.indexOf('fun needsRepair'),store.indexOf('fun importVerified'));
 assert.match(preflight,/val saved = receipt\(identity\) \?: return true/);
 assert.match(preflight,/saved\.bytes != bytes \|\| !NativePhotoFiles\.validMetadata/);
 assert.match(preflight,/return verifiedFile\(saved\) == null/);
 assert.doesNotMatch(preflight,/delete\(|writeVerified/);
 assert.match(store,/if \(!needsRepair\(identity, bytes\) \|\| !canFit\(bytes\)\) return 0/);
 assert.match(worker,/!store\.needsRepair\(job\.identity, job\.bytes\) \|\| !store\.canFit\(job\.bytes, job\)/);
 assert.match(store,/verifiedFile\(saved\)\?\.inputStream\(\)/);
 assert.match(store,/if \(verifiedFile\(prior\) != null\)/);
});

test('native photo quota is independently persisted, bounded and never evicts verified bodies',()=>{
 const store=read(root+'photos/NativePhotoStore.kt'),files=read(root+'photos/NativePhotoFiles.kt'),messages=read(root+'photos/NativePhotoMessages.kt');
 assert.match(photoSchema,/ALTER TABLE photo_repair_policy ADD COLUMN max_photo_bytes/);
 assert.match(photoSchema,/if \(oldVersion <= 2\) createRepairPolicy\(db\)/);
 assert.match(photoSchema,/addPhotoQuota\(db\)/);
 assert.match(store,/val quota = photoQuota\(db\)/);
 assert.match(files,/!validQuota\(quota\)/);
 const setter=store.slice(store.indexOf('fun setPhotoQuota'),store.indexOf('private fun repairsEnabled'));
 assert.match(setter,/if \(bytes < prior\) db.delete\("photo_repairs", null, null\)/);
 assert.doesNotMatch(setter,/photo_copies|root\.|File\(/);
 assert.match(messages,/op == "quota-read" \|\| op == "quota-set"/);
 assert.match(messages,/store.setPhotoQuota\(request.optLong\("quota", -1\)\)/);
 const port=read('src/features/offline/native-photo-port.ts'),ui=read('src/features/offline/OfflineProfileSection.tsx');
 assert.match(port,/readNativePhotoQuota/);
 assert.match(port,/reply\.quota !== quota/);
 assert.match(ui,/nativeQuota !== null/);
 assert.match(ui,/offlinePrefs\.maxBytes/);
 assert.match(ui,/Límite adicional de fotos nativas/);
});

test('native usage snapshot and capacity gate share physical and reserved counters',()=>{
 const store=read(root+'photos/NativePhotoStore.kt'),messages=read(root+'photos/NativePhotoMessages.kt');
 assert.match(store,/fun physicalBytes\(\): Long\?/);
 assert.match(store,/return PhotoUsage\(photoQuota\(db\), checkNotNull\(physicalBytes\(\)\), reservedBytes\(\)\)/);
 assert.match(store,/val reserved = reservedBytes\(\)/);
 assert.match(store,/val used = physicalBytes\(\) \?: return false/);
 assert.match(messages,/\.put\("used", usage\.used\)\.put\("reserved", usage\.reserved\)/);
 const port=read('src/features/offline/native-photo-port.ts'),ui=read('src/features/offline/OfflineProfileSection.tsx');
 assert.match(port,/Number\.isSafeInteger\(n\) && n >= 0/);
 assert.match(port,/attempt < 3 && !blocked/);
 assert.match(ui,/nativeUsage\.used > nativeUsage\.quota/);
 assert.match(ui,/formatFileSize\(nativeUsage\.reserved\)/);
});

test('original receipts extend the existing database without weakening photo rules',()=>{
 const store=read(root+'photos/NativePhotoStore.kt'),policy=read(root+'offline/NativeOriginalMedia.kt');
 assert.match(store,/DB_NAME, null, 11\)/);
 assert.match(photoSchema,/if \(oldVersion <= 3\) addPhotoQuota\(db\)/);
 const schema=photoSchema.slice(photoSchema.indexOf('private fun createOriginalInventory'),photoSchema.indexOf('fun onUpgrade'));
 assert.match(schema,/CREATE TABLE original_copies/);
 assert.match(schema,/CHECK\(kind IN \('video','audio'\)\)/);
 assert.match(schema,/CHECK\(source_sha256 IS NULL OR source_sha256=sha256\)/);
 assert.match(schema,/bytes<=3000000000/);
 assert.doesNotMatch(schema,/DROP TABLE|DELETE FROM|ALTER TABLE photo_copies/);
 assert.match(policy,/NativeAudioPolicy\.canonicalMime\(name, bytes, mime\)/);
 assert.match(policy,/NativeOfflineFiles\.Kind\.PHOTO -> return null/);
 assert.match(policy,/kind\.name, accountId, mediaKey, remoteId, revision, mime/);
 assert.doesNotMatch(policy,/CookieManager|https?:\/\/|File\(/);
});

test('original inventory shares SQLite owner, reservations and verified commit boundary',()=>{
 const store=read(root+'photos/NativePhotoStore.kt'),original=read(root+'offline/NativeOriginalInventory.kt');
 assert.match(store,/val originals = NativeOriginalInventory\(this,/);
 assert.match(photoSchema,/NativeOriginalSchema\.migrate\(db\)/);
 assert.match(photoSchema,/if \(oldVersion <= 4\) createOriginalInventory\(db\)/);
 assert.match(store,/root\.usableSpace - originals\.allReservations\(\)/);
 assert.match(original,/all - own \+ owner\.photoReservedForOriginals\(\)/);
 assert.match(originalSchema,/ALTER TABLE original_copies ADD COLUMN expires_at/);
 assert.match(originalSchema,/CREATE TABLE original_leases/);
 assert.match(original,/if \(!valid\(\) \|\| !revalidate\(\)\) return false/);
 assert.match(original,/if \(!valid\(\) \|\| !live\(db, lease\)\)/);
 assert.match(original,/NativeOfflineFiles\.writeVerified/);
 assert.match(original,/expiresAt\(now, hours\)/);
 assert.match(original,/active\?\.cancelled = true/);
 assert.doesNotMatch(original,/SQLiteOpenHelper|CookieManager|cacheDir|deleteRecursively/);
});

test('selected originals are authenticated using the shared Wi-Fi transport and exact catalog identity',()=>{
 const worker=read(root+'offline/NativeOriginalDownloadWorker.kt'),network=read(root+'offline/NativeOfflineNetwork.kt'),auth=read(root+'offline/NativeOriginalAuthorization.kt'),
 messages=read(root+'photos/NativePhotoMessages.kt'),inventory=read(root+'offline/NativeOriginalInventory.kt');
 assert.match(network,/followRedirects\(false\)\.followSslRedirects\(false\)/);
 assert.match(network,/require\(NativeUrlPolicy\.isCloudOrigin\(url\)\)/);
 assert.match(auth,/"\/api\/audio" else "\/api\/bootstrap"/);
 assert.match(auth,/catalog\[key\] = NativeOriginalSelection\.parse\(kind,item\)/);
 assert.match(auth,/addPathSegments\("api\/catalog\/item"\)/);
 assert.match(auth,/readCatalogItem\(media.kind, media.mediaKey, binding\)\?\.storageId\(\) == media\.storageId\(\)/);
 assert.match(auth,/if \(catalog\.containsKey\(key\)\) throw IOException\("catalog_duplicate_key"\)/);
 assert.match(auth,/currentSession\(binding\) != cookie/);
 assert.match(worker,/if \(!primaryValidated && !authorization\.matchesCatalog\(media,binding\)\) throw Changed/);
 assert.match(worker,/\.addPathSegment\(media\.mediaKey\)\.addPathSegment\("content"\)/);
 assert.match(worker,/response\.code != 200 \|\| response\.header\("Content-Range"\) != null/);
 assert.match(worker,/if \(mime != bodySpec\.mime\) throw Changed/);
 assert.match(worker,/revalidate = \{[\s\S]*?if\(compressed!=null\) resolver\.resolve\(media,binding\)==compressed\s+else authorization\.matchesCatalog\(media,binding\)/);
 assert.match(worker,/workDataOf\("selection" to selection,\s*"session" to NativeOriginalSelection\.fingerprint\(session\), "generation" to generation,\s*"videoSync" to \(selection==null\)\)/);
 assert.match(worker,/firstOrNull \{ !it\.state\.isFinished \}/);
 assert.match(worker,/if \(!network\.onWifi\(\)\) return@withContext Result\.retry/);
 assert.match(inventory,/fun reserveOrRecover/);
 assert.match(inventory,/NativeOfflineFiles\.verify\(file,saved\.bytes,saved\.sha,saved\.bytes\)/);
 assert.match(messages,/NativeOriginalScheduler\.enqueue\(activity,selection\)/);
 assert.match(messages,/NativeOriginalScheduler\.cancel\(activity\)\s+val originalsCleared = store\.originals\.revokeAll\(\)/);
});

test('original jobs cannot be revived after cancellation and share the existing profile dispatcher',()=>{
 const store=read(root+'photos/NativePhotoStore.kt'),inventory=read(root+'offline/NativeOriginalInventory.kt'),
 worker=read(root+'offline/NativeOriginalDownloadWorker.kt'),messages=read(root+'photos/NativePhotoMessages.kt');
 assert.match(photoSchema,/if \(oldVersion <= 5\) NativeOriginalSchema\.migrate\(db\)/);
 assert.match(photoSchema,/NativeOriginalSchema\.migrateGuard\(db\)/);
 assert.match(originalSchema,/CREATE TABLE original_guard/);
 assert.match(inventory,/if \(generation != generation\(db\)\) return@synchronized null/);
 assert.match(inventory,/put\("generation",UUID\.randomUUID\(\)\.toString\(\)\)/);
 assert.match(inventory,/fun cancelPending\(\)/);
 assert.match(worker,/if \(generation != store\.generation\(\)\) return@withContext Result\.failure\(\)/);
 assert.match(worker,/store\.reserveOrRecover\(media,generation,binding,bodySpec\)/);
 assert.match(worker,/originals\.cancelPending\(\)/);
 assert.match(messages,/originals\.pruneExpired\(\)/);
 const port=read('src/features/offline/native-photo-port.ts'),ui=read('src/features/offline/NativeOriginalPanel.tsx'),
 profile=read('src/features/offline/OfflineProfileSection.tsx');
 assert.match(port,/send\(\{op:'original-download',selection\},10000\)/);
 assert.match(port,/send\(\{op:'original-configure',kind,quota,hours\},5000\)/);
 assert.match(ui,/if \(!supported\) return null/);
 assert.match(ui,/setJob\(\{job:id,state:'ENQUEUED'\}\)/);
 assert.match(profile,/offlinePrefs\?\.enabled && nativeQuota !== null/);
 assert.doesNotMatch(ui,/localStorage|indexedDB|HavanaNativePhotos\.onmessage|new Audio\(/);
});

test('selected original playback is session-bound and never exposes a private file path to WebView',()=>{
 const inventory=read(root+'offline/NativeOriginalInventory.kt'),play=read(root+'offline/NativeOriginalPlayback.kt'),
 activity=read(root+'video/NativeVideoActivity.kt'),messages=read(root+'photos/NativePhotoMessages.kt'),
 store=read(root+'photos/NativePhotoStore.kt'),auth=read(root+'offline/NativeOriginalAuthorization.kt');
 assert.match(photoSchema,/NativeOriginalSchema\.migratePlayback\(db\)/);
 assert.match(originalSchema,/ALTER TABLE original_copies ADD COLUMN session_binding/);
 assert.match(read(root+'offline/NativeOriginalQueries.kt'),/id=\? AND session_binding=\? AND expires_at>\?/);
 assert.match(inventory,/if \(!hasVerifiedCopy\(candidate\.media,binding\)\) \{[\s\S]*?return null/);
 assert.match(inventory,/put\("session_binding",binding\)/);
 assert.match(play,/inventory\.playback\(id,binding\)/);
 assert.match(play,/auth\.matchesCatalog\(copy\.media,binding\)/);
 assert.match(play,/if \(valid\(\)\) inventory\.revokeSnapshot\(snapshot\.filter \{ it\.id == id \}\)/);
 assert.match(play,/if \(valid\(\)\) inventory\.revokeSnapshot\(snapshot\)/);
 assert.doesNotMatch(play,/inventory\.revokeAll\(\)/);
 assert.match(play,/pending = null/);
 assert.match(play,/copy\.expires > System\.currentTimeMillis\(\)/);
 assert.match(play,/grant\.connectionWindow\.allows\(network\.connectionIdentity\(\)\)/);
 assert.match(activity,/NativeOriginalPlayback\.consume\(token\)/);
 assert.match(activity,/FileDataSource\.Factory\(\)/);
 assert.match(activity,/NativeOriginalPlayback\.allowed\(this@NativeVideoActivity,grant\)/);
 assert.match(messages,/putExtra\(NativeVideoActivity\.EXTRA_ORIGINAL_GRANT,token\)/);
 assert.match(auth,/response\.code in listOf\(401,403\)/);
 const panel=read('src/features/offline/NativeOriginalPanel.tsx'),port=read('src/features/offline/native-photo-port.ts');
 assert.match(panel,/playSavedOriginal\(copy\.id\)/);
 assert.match(port,/send\(\{op:'original-play',copy\},120000\)/);
 assert.doesNotMatch(port,/file:\/\/|file_name|session_binding/);
});

test('original maintenance revokes only a committed snapshot after definitive catalog evidence',()=>{
 const inventory=read(root+'offline/NativeOriginalInventory.kt'),maintenance=read(root+'offline/NativeOriginalMaintenanceWorker.kt'),
 auth=read(root+'offline/NativeOriginalAuthorization.kt'),policy=read(root+'offline/NativeOriginalPolicy.kt'),
 main=read(root+'app/MainActivity.kt'),download=read(root+'offline/NativeOriginalDownloadWorker.kt');
 assert.match(inventory,/if \(active == null\) reclaimOriginalOrphans\(db,now\)/);
 assert.match(inventory,/id=\? AND session_binding=\? AND file_name=\? AND verified_at=\?/);
 assert.match(inventory,/NativeOriginalPolicy\.reclaimable/);
 assert.match(policy,/!catalog\.containsKey\(key\) \|\| catalog\[key\]\?\.let \{ it != id \} == true/);
 assert.match(maintenance,/inventory\.pruneExpired\(\)/);
 assert.match(maintenance,/rows\.groupBy \{ it\.kind \}/);
 assert.match(maintenance,/if \(!valid\(\)\) return@withContext Result\.retry\(\)/);
 assert.match(maintenance,/if \(valid\(\)\) inventory\.revokeSnapshot\(rows\)/);
 assert.match(maintenance,/PeriodicWorkRequestBuilder<NativeOriginalMaintenanceWorker>\(1,TimeUnit\.HOURS\)/);
 assert.match(maintenance,/registerDefaultNetworkCallback\(callback\)/);
 assert.match(maintenance,/unregisterNetworkCallback\(callback\)/);
 assert.match(main,/reconnect\.start\(\)/);
 assert.match(main,/originalReconnect\?\.stop\(\)/);
 assert.match(download,/NativeOriginalMaintenance\.ensure\(context\)/);
 assert.doesNotMatch(maintenance,/\/content|writeReserved|deleteRecursively/);
});

test('same-size corruption can be repaired without replacing a healthy current-session body',()=>{
 const inventory=read(root+'offline/NativeOriginalInventory.kt');
 const body=inventory.slice(inventory.indexOf('fun reserveOrRecover'),inventory.indexOf('fun cancel(lease:'));
 assert.match(body,/NativeOfflineFiles\.verify\(it,saved\.bytes,saved\.sha,saved\.bytes\)/);
 assert.match(body,/receipt\(db,media\) != observed/);
 assert.match(body,/if \(healthy && observed\?\.binding == binding\) return@synchronized null/);
 assert.doesNotMatch(body,/file\.length\(\) == previous\.bytes/);
 assert.match(inventory,/if \(prior != null && prior\.body == body && prior\.sha != verified\.sha\) return@synchronized false/);
});

// Execute the actual embedded SQL in SQLite, not merely assert that migration
// strings exist. Android SQLiteOpenHelper lifecycle still needs a device test.
test('real SQLite migration preserves photo inventory and quota through version 10',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const store=read(root+'photos/NativePhotoStore.kt'),original=read(root+'offline/NativeOriginalInventory.kt');
 const section=(source,start,end)=>{
   const a=source.indexOf(start),b=end?source.indexOf(end,a+start.length):source.length;
   assert.ok(a>=0&&b>a,'migration section '+start);
   return source.slice(a,b);
 };
 const sql=body=>[...body.matchAll(/db\.execSQL\("""([\s\S]*?)"""\.trimIndent\(\)\)|db\.execSQL\("([^"\n]*)"(?:, arrayOf\(UUID\.randomUUID\(\)\.toString\(\)\))?\)/g)]
   .map(m=>(m[1]??m[2]).trim());
 const stages=[
   sql(section(photoSchema,'fun onCreate','private fun createRepairQueue')),
   sql(section(photoSchema,'private fun createRepairQueue','private fun createRepairPolicy')),
   sql(section(photoSchema,'private fun createRepairPolicy','private fun addPhotoQuota')),
   sql(section(photoSchema,'private fun addPhotoQuota','private fun widenPhotoQuota')),
   sql(section(photoSchema,'private fun createOriginalInventory','private fun createPhotoCatalog')),
   sql(section(originalSchema,'fun migrate(db: SQLiteDatabase)',null)),
   [...sql(section(originalSchema,'fun migrateGuard','fun migrate(db: SQLiteDatabase)')),'DELETE FROM original_leases'],
   sql(section(originalSchema,'fun migratePlayback','fun migrateGuard')),
   sql(section(originalSchema,'fun migrateCompressed','fun migratePlayback')),
   sql(section(photoSchema,'private fun createPhotoCatalog','fun onUpgrade')),
 ];
 assert.deepEqual(stages.map(s=>s.length),[2,1,2,1,2,5,3,4,3,2]);
 const apply=(db,stage)=>{for(const query of stage) {
   if(query.includes('VALUES (1,?)')) db.prepare(query).run('test-generation');
   else db.exec(query);
 }};
 const widen=section(photoSchema,'private fun widenPhotoQuota','private fun createOriginalInventory');
 const widenedTable=sql(widen).find(statement=>statement.startsWith('CREATE TABLE photo_repair_policy_next'));
 assert.ok(widenedTable);
 assert.match(widen,/INSERT INTO photo_repair_policy_next/);
 for(let version=1;version<=10;version++){
   const db=new DatabaseSync(':memory:');
   try{
     for(let i=0;i<version;i++) apply(db,stages[i]);
     db.exec("INSERT INTO photo_copies VALUES ('p','account','key','rev','preview','image/jpeg',17,'hash','photo.file',1)");
     if(version>=2) db.exec("INSERT INTO photo_repairs VALUES ('r','t','account','key','rev','preview',17,0,1)");
     if(version>=3) db.exec("UPDATE photo_repair_policy SET enabled=0");
     if(version>=4) db.exec("UPDATE photo_repair_policy SET max_photo_bytes=33554432");
     if(version>=5) db.exec("INSERT INTO original_copies(id,kind,account_id,media_key,remote_id,revision,mime,bytes,sha256,file_name,verified_at) VALUES ('o','audio','a','k','remote','rev','audio/mpeg',10,'"+'a'.repeat(64)+"','old.audio',1)");
     if(version>=6) {
       db.exec("UPDATE original_copies SET expires_at=9999999999999");
       db.exec("INSERT INTO original_leases VALUES ('lease','ticket','audio',10,9999999999999)");
     }
     if(version>=8) db.exec("UPDATE original_copies SET session_binding='bound',display_name='existing audio'");
     db.exec('BEGIN');
     for(let i=version;i<10;i++) apply(db,stages[i]);
     db.exec(widenedTable);
     db.exec('INSERT INTO photo_repair_policy_next (id,enabled,max_photo_bytes) SELECT id,enabled,max_photo_bytes FROM photo_repair_policy');
     db.exec('DROP TABLE photo_repair_policy');
     db.exec('ALTER TABLE photo_repair_policy_next RENAME TO photo_repair_policy');
     db.exec('COMMIT');
     assert.equal(db.prepare("SELECT bytes FROM photo_copies WHERE id='p'").get().bytes,17);
     assert.equal(db.prepare('SELECT count(*) AS n FROM photo_repairs').get().n,version>=2?1:0);
     assert.equal(db.prepare('SELECT enabled FROM photo_repair_policy').get().enabled,version>=3?0:1);
     assert.equal(db.prepare('SELECT max_photo_bytes FROM photo_repair_policy').get().max_photo_bytes,version>=4?33554432:134217728);
     db.exec('UPDATE photo_repair_policy SET max_photo_bytes=10737418240');
     assert.equal(db.prepare('SELECT max_photo_bytes FROM photo_repair_policy').get().max_photo_bytes,10737418240);
     assert.throws(()=>db.exec('UPDATE photo_repair_policy SET max_photo_bytes=1'));
     assert.equal(db.prepare('SELECT count(*) AS n FROM original_policy').get().n,2);
     if(version>=5) {
       const row=db.prepare("SELECT expires_at,primary_mime,primary_bytes,primary_sha256 FROM original_copies WHERE id='o'").get();
       assert.equal(row.expires_at,version>=8?9999999999999:0);
       assert.equal(row.primary_mime,null);
       assert.equal(row.primary_bytes,null);
       assert.equal(row.primary_sha256,null);
     }
     assert.throws(()=>db.exec("UPDATE original_policy SET retention_hours=96"));
     assert.throws(()=>db.exec("UPDATE original_policy SET max_bytes=1"));
     assert.throws(()=>db.exec("INSERT INTO original_copies(id,kind,account_id,media_key,remote_id,revision,mime,bytes,sha256,file_name,verified_at) VALUES ('invalid','audio','a','k','r','v','audio/wav',10,'"+'a'.repeat(64)+"','invalid.audio',1)"));
     assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
     assert.equal(db.prepare('SELECT count(*) AS n FROM photo_catalog').get().n,0);
   }finally{db.close();}
 }
});

test('optional reconnect observer never accesses Activity context during construction',()=>{
 const main=read(root+'app/MainActivity.kt'),maintenance=read(root+'offline/NativeOriginalMaintenanceWorker.kt');
 const before=main.slice(0,main.indexOf('override fun onCreate('));
 assert.match(before,/private var originalReconnect: NativeOriginalReconnect\? = null/);
 assert.doesNotMatch(before,/NativeOriginalReconnect\s*\(/);
 const start=main.slice(main.indexOf('override fun onStart()'),main.indexOf('override fun onResume()'));
 assert.match(start,/super\.onStart\(\)[\s\S]*runCatching \{[\s\S]*NativeOriginalReconnect\(applicationContext\)/);
 assert.match(start,/onFailure \{ VideoDiagnostics\.recordThrowable/);
 assert.match(maintenance,/runCatching \{ NativeOriginalMaintenance\.reconnect\(app\) \}/);
});

test('original catalog uses native identity and recovers authorized intact local bytes without redownload',()=>{
 const inventory=read(root+'offline/NativeOriginalInventory.kt'),worker=read(root+'offline/NativeOriginalDownloadWorker.kt'),
 messages=read(root+'photos/NativePhotoMessages.kt'),panel=read('src/features/offline/NativeOriginalPanel.tsx'),
 port=read('src/features/offline/native-photo-port.ts');
 assert.match(inventory,/fun inspect\(media: NativeOriginalMedia, binding: String\)/);
 assert.match(inventory,/if \(saved.binding == binding\) "saved" else "recoverable"/);
 const recovery=inventory.slice(inventory.indexOf('fun recoverAuthorizedCopy'),inventory.indexOf('fun saved('));
 assert.match(recovery,/NativeOfflineFiles\.verify\(file,saved.bytes,saved.sha,saved.bytes\) \|\| !revalidate\(\)/);
 assert.match(recovery,/receipt\(db,media\) != saved/);
 assert.doesNotMatch(recovery,/put\("expires_at"|writeVerified|\.delete\(/);
 assert.ok(worker.indexOf('store.recoverAuthorizedCopy')<worker.indexOf('store.reserveOrRecover'));
 assert.match(messages,/rows.length\(\) in 1\.\.20/);
 assert.match(messages,/put\("id",media.storageId\(\)\)/);
 assert.match(port,/send\(\{op:'original-inspect',selections\},5000\)/);
 assert.match(panel,/choices.slice\(currentPage\*20,currentPage\*20\+20\)/);
 assert.doesNotMatch(panel,/slice\(0,50\)/);
 assert.match(panel,/ready\?'Reproducir':copy\?\.state==='recoverable'\?'Recuperar copia'/);
 assert.match(panel,/usage\?\.inventoryVersion!==2/);
});

test('single primary receipt reserves and verifies actual compressed body bytes',()=>{
 const inv=read(root+'offline/NativeOriginalInventory.kt'),worker=read(root+'offline/NativeOriginalDownloadWorker.kt'),
 play=read(root+'offline/NativeOriginalPlayback.kt');
 assert.match(read(root+'offline/NativeOriginalRecordValues.kt'),/put\("id", media.storageId\(\)\)/);
 assert.match(read(root+'offline/NativeOriginalRecordValues.kt'),/put\("mime", body.mime\); put\("bytes", body.bytes\)/);
 assert.match(read(root+'offline/NativeOriginalRecordValues.kt'),/put\("primary_mime",media.mime\); put\("primary_bytes",media.bytes\)/);
 assert.match(inv,/body.bytes, quota, dir.usableSpace/);
 assert.match(inv,/NativeOfflineFiles.writeVerified\(directory\(media.kind\), source, body.bytes,\s*body.sha, body.bytes/);
 assert.match(read(root+'offline/NativeOriginalQueries.kt'),/if \(media.storageId\(\) != id\) return null/);
 assert.match(worker,/resolver.resolve\(media,binding\) \?: throw Rejected\(\)/);
 assert.match(worker,/resolver.request\(compressed,binding\)/);
 assert.match(worker,/resolver.resolve\(media,binding\)==compressed/);
 assert.match(play,/copy.file.length\(\) == copy.bodyBytes/);
});

test('gallery opens exact native offline receipt before legacy OPFS fallback, never a second player after uncertain launch',()=>{
 const app=readAppImplementation(),port=read('src/features/offline/native-photo-port.ts'),
 messages=read(root+'photos/NativePhotoMessages.kt'),bridge=read(root+'bridges/NativeUploadBridge.kt');
 assert.match(bridge,/supportsNativeCompressedOffline\(\): Boolean = activity.isTrustedNativePage\(\)/);
 const gallery=app.slice(app.indexOf('async function openGalleryMedia'),app.indexOf('if (publicPage)'));
 assert.match(gallery,/isVideo && noConnectionForVideo && offlinePrefs\?\.enabled/);
 assert.ok(gallery.indexOf('port.openPreparedGalleryVideo')<gallery.indexOf('findPlayableOpfsVideo'));
 assert.match(gallery,/if\(result==='opened'\) return;/);
 assert.match(gallery,/if\(result==='unconfirmed'\) \{[\s\S]*?return;/);
 assert.match(port,/send\(\{op:'original-play',selection\},120000\)/);
 assert.match(messages,/check\(media\?\.kind==NativeOfflineFiles.Kind.VIDEO\)/);
 assert.match(messages,/checkNotNull\(media\).storageId\(\)/);
});

test('Smart Offline Sync uses existing serial native transfer owner, even if photos were already prepared',()=>{
 const worker=read(root+'offline/NativeOriginalDownloadWorker.kt'),auth=read(root+'offline/NativeOriginalAuthorization.kt'),
 resolver=read(root+'offline/NativeCompressedVideo.kt'),flow=read('src/features/offline/runPhotoSync.ts'),
 app=readAppImplementation(),messages=read(root+'photos/NativePhotoMessages.kt');
 assert.match(auth,/catalogMedia\(kind,binding\).mapValues \{ it.value\?\.storageId\(\) \}/);
 assert.match(worker,/inputData.getBoolean\("videoSync",false\)/);
 assert.match(worker,/resolver.candidates\(binding\)/);
 assert.match(resolver,/auth.readCatalogItem\(NativeOfflineFiles.Kind.VIDEO,key,binding\)/);
 assert.doesNotMatch(worker.slice(worker.indexOf('private suspend fun syncVideos'),worker.indexOf('private suspend fun syncOne')), /catalogMedia\(/);
 assert.match(worker,/if\(store.inspect\(media,binding\)=="saved"\) \{ ready\+\+; continue \}/);
 assert.match(worker,/syncOne\(media,store,generation,binding,primaryValidated=true\)/);
 assert.match(worker,/if\(skipped==0\) Result.success\(output\) else Result.failure\(output\)/);
 assert.match(resolver,/AppConfig.BASE_URL\+"\/api\/opfs\/video\/list"/);
 assert.match(resolver,/if\(legacy \|\| NativeCompressedVideo.parse\(media,row\)!=null\) result.add\(media\)/);
 assert.match(messages,/NativeOriginalScheduler.enqueueSync\(activity\)/);
 assert.match(flow,/recordDiagnosticAction\('offlineAutoSyncSkippedReady'\);[\s\S]*?await syncVideoCopies\?\.\(controller.signal\);\s+return;/);
 assert.match(flow,/if \(isCurrentSyncCatalog\(\)\) await syncVideoCopies\?\.\(controller.signal\)/);
 assert.match(app,/syncNativeVideoProgress\(signal,setOfflineSyncDetail,setOfflineNote\)/);
 assert.match(read('src/features/offline/native-video-sync-progress.ts'),/await port.syncNativeCompressedVideos\(signal,status=>/);
});

test('video batch resumes from verified receipts and pause targets only the exact existing native job',()=>{
 const worker=read(root+'offline/NativeOriginalDownloadWorker.kt'),messages=read(root+'photos/NativePhotoMessages.kt'),
 port=read('src/features/offline/native-photo-port.ts'),app=readAppImplementation();
 assert.match(worker,/if\(active!=null\) return if\(selection==null && VIDEO_SYNC_TAG in active.tags\)/);
 assert.match(worker,/if\(selection==null\) builder.addTag\(VIDEO_SYNC_TAG\)/);
 const pause=worker.slice(worker.indexOf('fun pauseSync'),worker.indexOf('fun cancel(context:'));
 assert.match(pause,/it.id.toString\(\)==job && VIDEO_SYNC_TAG in it.tags/);
 assert.match(pause,/if\(info.state.isFinished\) return true/);
 assert.match(pause,/originals.cancelPending\(\)/);
 assert.match(pause,/cancelWorkById\(info.id\)/);
 assert.doesNotMatch(pause,/cancelUniqueWork|revokeAll/);
 assert.match(messages,/NativeOriginalScheduler.pauseSync\(activity,request.getString\("job"\)\)/);
 assert.match(port,/if\(signal.aborted\) \{[\s\S]*?send\(\{op:'original-sync-pause',job\}/);
 assert.match(port,/const status=await originalStatus\(job\)/);
 assert.match(port,/if\(status.state==='SUCCEEDED'\) return 'complete'/);
 assert.match(port,/if\(status.state==='FAILED'\) return 'partial'/);
 assert.match(app,/syncNativeVideoProgress\(signal,setOfflineSyncDetail,setOfflineNote\)/);
 assert.match(read('src/features/offline/native-video-sync-progress.ts'),/await port.syncNativeCompressedVideos\(signal,status=>/);
});

test('compressed library retains valid copies and only expires the exact failed playback receipt',()=>{
 const inv=read(root+'offline/NativeOriginalInventory.kt');
 assert.match(read(root+'offline/NativeOriginalRecordValues.kt'),/put\("expires_at", if\(body.compressed\) 253402300799999L else NativeOriginalPolicy.expiresAt\(now, hours\)\)/);
 const failed=inv.slice(inv.indexOf('if (!hasVerifiedCopy(candidate.media,binding))'),inv.indexOf('candidate.takeIf'));
 assert.match(failed,/saved.body.compressed && saved.name==candidate.file.name/);
 assert.match(failed,/saved.binding==binding && saved.expires==candidate.expires/);
 assert.match(failed,/playbackEpoch==candidate.epoch/);
 assert.match(failed,/put\("expires_at",0L\)/);
 assert.doesNotMatch(failed,/revokeAll|deleteRecursively/);
});

test('video sync recovers after confirmed clear with fresh native authorization, without reopening the photo barrier',()=>{
 const messages=read(root+'photos/NativePhotoMessages.kt'),port=read('src/features/offline/native-photo-port.ts'),
 flow=read('src/features/offline/runPhotoSync.ts'),app=readAppImplementation(),bridge=read(root+'bridges/NativeUploadBridge.kt');
 assert.match(messages,/val recover=blocked && clearSucceeded && !clearing && op=="original-sync"/);
 assert.match(messages,/NativeOriginalAuthorization\(network,true\)[\s\S]*?\.catalog\(NativeOfflineFiles.Kind.VIDEO,binding\)/);
 assert.match(messages,/if\(recover && result.optBoolean\("ok"\)\) videoRecovered=true/);
 assert.match(messages,/if \(busy \|\| blocked \|\| op !in setOf\("read", "import", "repair"\)/);
 assert.match(messages,/clearSucceeded = current && legacy/);
 assert.match(port,/if \(!reply\?\.ok \|\| version!==epoch\) throw Error\('native_photo_clear_failed'\)/);
 assert.match(port,/if\(job && blocked\) videoRecovered=true/);
 assert.match(bridge,/isNativeVideoWifiAvailable\(\): Boolean = activity.isTrustedNativePage\(\)/);
 assert.match(app,/confirmedWifi: browserWifi \|\| nativeWifi/);
 assert.match(app,/if \(browserWifi\) queueOfflinePhotoSync\(true\);\s*else if \(nativeWifi\) queueOfflinePhotoSync\(true,true\);/);
 assert.match(flow,/if\(context.nativeVideoOnly\) \{[\s\S]*?await syncVideoCopies\?\.\(controller.signal\);\s+return;/);
});

test('Android unified video profile shows one general sync and no per-video selection or parallel OPFS download',()=>{
 const profile=read('src/features/offline/OfflineProfileSection.tsx'),panel=read('src/features/offline/NativeOriginalPanel.tsx'),
 opfs=read('src/features/offline/OfflineVideoProfilePilot.tsx');
 assert.match(profile,/supportsNativeCompressedOffline\?\.\(\)===true/);
 assert.match(profile,/onClick=\{onSync\}[\s\S]*?SINCRONIZAR FOTOS Y VIDEOS/);
 assert.match(profile,/unifiedVideo && <Suspense fallback=\{null\}>/);
 assert.match(profile,/nativeQuota !== null && !unifiedVideo/);
 assert.match(panel,/const compactVideo=unifiedVideo && kind==='video'/);
 assert.match(panel,/compactVideo \? \[\] : kind === 'video' \? mediaItems : audio/);
 assert.match(panel,/if\(compactVideo\) return; \/\/ No catalog\/list polling/);
 assert.match(panel,/\{compactVideo \? <small>[\s\S]*? : <>[\s\S]*?visible.map/);
 assert.match(opfs,/if \(unifiedVideo \|\| syncBusy \|\| task/);
 assert.match(opfs,/\{!unifiedVideo && <button type="button" className="hnOpfsDeviceSync"/);
 assert.match(opfs,/await runCompressUploadBatch\(/);
 assert.match(opfs,/await runPendingAutoUploadBatch\(/);
});


test('schema extraction keeps one SQLite owner and identical lifecycle order',()=>{
 const store=read(root+'photos/NativePhotoStore.kt');
 assert.match(store,/SQLiteOpenHelper\(context.applicationContext, DB_NAME, null, 11\)/);
 assert.match(store,/override fun onCreate\(db: SQLiteDatabase\) = NativePhotoSchema.onCreate\(db\)/);
 assert.match(store,/NativePhotoSchema.onUpgrade\(db, oldVersion, newVersion\)/);
 assert.doesNotMatch(store,/db\.execSQL\(/);
 assert.doesNotMatch(photoSchema,/SQLiteOpenHelper\(|deleteRecursively/);
 assert.match(photoSchema,/DROP TABLE photo_repair_policy/);
 assert.doesNotMatch(photoSchema,/DROP TABLE photo_copies|DROP TABLE original_copies|DROP TABLE photo_catalog/);
 assert.match(photoSchema,/createRepairQueue\(db\)\s+createRepairPolicy\(db\)\s+addPhotoQuota\(db\)\s+createOriginalInventory\(db\)\s+NativeOriginalSchema.migrate\(db\)\s+NativeOriginalSchema.migrateGuard\(db\)\s+NativeOriginalSchema.migratePlayback\(db\)\s+NativeOriginalSchema.migrateCompressed\(db\)/);
});


test('offline maintenance keeps original monitor and active writer barrier',()=>{
 const inv=read(root+'offline/NativeOriginalInventory.kt'),cleanup=read(root+'offline/NativeOriginalCleanup.kt');
 assert.match(inv,/fun pruneExpired\(\) = synchronized\(owner\)/);
 assert.match(inv,/if \(active == null\) reclaimOriginalOrphans\(db,now\)/);
 assert.match(inv,/cleanup.pruneCopies\(db, now\)/);
 assert.match(inv,/cleanup.reclaimOriginalOrphans\(db, now\)/);
 assert.match(cleanup,/if \(removed >= 32\) return/);
 assert.match(cleanup,/file\.canonicalFile\.parentFile != dir\.canonicalFile/);
 assert.ok(cleanup.indexOf('db.delete("original_copies"')<cleanup.indexOf('originalPaths.resolve(type,name)?.delete()'));
 assert.doesNotMatch(cleanup,/SQLiteOpenHelper|WorkManager|CookieManager|deleteRecursively/);
});


test('P5 a missing local photo returns without waiting for optional repair acknowledgement',async()=>{
 const source=read('src/features/offline/native-photo-port.ts');
 const start=source.indexOf('export async function matchNativeAwarePhoto('),end=source.indexOf('export async function setNativePhotoRepairEnabled',start);
 assert.ok(start>=0&&end>start);
 const js=stripTypeScriptTypes(source.slice(start,end).replace('export async function','async function'),{mode:'strip'});
 function fixture({native,web,repair=true,blocked=false,paused=false,active=false}={}){
  let resolve,reject;
  const ack=new Promise((a,b)=>{resolve=a;reject=b});
  const calls=[];
  const run=new Function('readNativePhoto','caches','PHOTO_CACHE_NAME','offerNativePhoto','supportsRepair','identity','send','initial','blocked','repairsPaused', 'let active=initial,epoch=0;const limit=1024*1024;function streamingSupported(){return false}'+js+';return {matchNativeAwarePhoto,busy:()=>active};')(
   async()=>native,{open:async()=>({match:async()=>web})},'hn-cloud-private-photos-v1',()=>calls.push('import'),()=>repair,()=>({key:'fixture'}),(request,timeout)=>{calls.push([request.op,timeout]);return ack},active,blocked,paused);
  return {...run,calls,resolve,reject};
 }
 const item={key:'fixture',accountId:'a',mimeType:'image/jpeg',uploadedAt:'v1'};
 const args=['/thumbnail',item,'thumbnail',10,true,true];
 const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve()};
 let f=fixture(),finished=false;
 const miss=f.matchNativeAwarePhoto(...args).then(value=>{assert.equal(value,undefined);finished=true});
 await settle();assert.equal(finished,true,'foreground read cannot await repair');assert.equal(f.busy(),true);
 assert.deepEqual(f.calls,[['repair',300]]);
 await f.matchNativeAwarePhoto(...args);assert.equal(f.calls.length,1,'no second repair while pending');
 f.resolve({ok:true});await miss;await settle();assert.equal(f.busy(),false);
 f=fixture();await f.matchNativeAwarePhoto(...args);f.reject(Error('bridge failure'));await settle();assert.equal(f.busy(),false);
 for(const options of [{repair:false},{blocked:true},{paused:true},{active:true}]){
  f=fixture(options);assert.equal(await f.matchNativeAwarePhoto(...args),undefined);assert.deepEqual(f.calls,[]);
 }
 for(const flags of [[false,true],[true,false]]){f=fixture();await f.matchNativeAwarePhoto(...args.slice(0,4),...flags);assert.deepEqual(f.calls,[]);}
 const native=new Response('native'),web=new Response('web');
 f=fixture({native,web});assert.equal(await f.matchNativeAwarePhoto(...args),native);assert.deepEqual(f.calls,[]);
 f=fixture({web});assert.equal(await f.matchNativeAwarePhoto(...args),web);assert.deepEqual(f.calls,['import']);
});

test('NAT-SQL-02A coalesces only simultaneous video maintenance with the same session network and receipts',()=>{
 const worker=read(root+'offline/NativeOriginalMaintenanceWorker.kt'),flight=read(root+'offline/NativeOriginalMaintenanceFlight.kt');
 assert.match(worker,/VideoMaintenanceKey\(binding,connection,copies\.toSet\(\)\)/);
 assert.match(worker,/if \(kind == NativeOfflineFiles\.Kind\.VIDEO\) \{[\s\S]*?videoMaintenance\.run\(snapshot\)[\s\S]*?auth\.maintenanceCatalog/);
 assert.match(worker,/Outcome\.RETRY \|\| !valid\(\)/);
 assert.match(worker,/Outcome\.JOINED[\s\S]*?inventory\.reconcileRows\(binding\)\.any/);
 assert.match(worker,/else \{[\s\S]*?auth\.catalog\(kind,binding\)/);
 assert.match(flight,/if \(!owner\) return if \(ticket\.await\(\)\) Outcome\.JOINED else Outcome\.RETRY/);
 assert.match(flight,/finally \{[\s\S]*?active\.remove\(key\)[\s\S]*?ticket\.complete\(complete\)/);
 assert.doesNotMatch(flight,/Thread\.sleep|System\.currentTimeMillis|SharedPreferences|JSONObject/);
});


test('native read locates a verified copy without a WebView byte receipt',async()=>{
 const source=read('src/features/offline/native-photo-port.ts');
 const start=source.indexOf('async function readNativePhoto(');
 const end=source.indexOf('async function importPhotoBlob(',start);
 assert.ok(start>=0 && end>start);
 const code=stripTypeScriptTypes(source.slice(start,end),{mode:'strip'});
 const data=Buffer.from('saved thumbnail');
 const reply={ok:true,mime:'image/jpeg',bytes:data.length,data:data.toString('base64')};
 const calls=[];
 const factory=new Function('bridge','identity','send','Response','Uint8Array',
  'let blocked=false,active=false,epoch=0,readLocked=false,readWaiters=[]; const limit=1024*1024;function streamingSupported(){return false}'+code+';return readNativePhoto');
 const readNative=factory(()=>true,(item,kind,bytes)=>({key:item.key,kind,bytes}),
  async request=>{calls.push(request);return reply},Response,Uint8Array);
 const item={key:'photo',accountId:'account',mimeType:'image/jpeg',uploadedAt:'revision'};
 const result=await readNative(item,'thumbnail',-1);
 assert.equal(await result.text(),'saved thumbnail');
 assert.equal(calls[0].bytes,-1);
 assert.equal(await readNative(item,'thumbnail',data.length+1),undefined);
 assert.match(read(root+'photos/NativePhotoStore.kt'),/saved\.bytes !in 1L\.\.NativePhotoFiles\.MAX_BRIDGE_BYTES/);
});

test('staged images count both physical bodies in the common quota gate and never clear existing copies on denial',()=>{
 const store=read(root+'photos/NativePhotoStore.kt'),files=read(root+'photos/NativePhotoFiles.kt'),chunk=read(root+'photos/NativePhotoChunkTransfer.kt'),messages=read(root+'photos/NativePhotoMessages.kt');
 assert.match(files,/free >= FREE_RESERVE_BYTES \+ reserved \+ incoming \+ stagingBytes/);
 assert.match(files,/stagingBytes !in 0\.\.incoming/);
 assert.match(store,/stagingBytes !in 0\.\.bytes/);
 assert.match(chunk,/store\.canFit\(bytes, stagingBytes = bytes\)/);
 assert.match(chunk,/root\.usableSpace < NativePhotoFiles\.FREE_RESERVE_BYTES \+ 2L \* bytes - received/);
 assert.match(chunk,/onCapacityDenied = \{ capacityDenied = true \}/);
 assert.match(messages,/if \(!ok\) \{ photoTransfer = null; transfer\?\.abort\(\) \}/);
 assert.doesNotMatch(chunk,/clearPilot\(|clearPrivateBodies\(/);
});
