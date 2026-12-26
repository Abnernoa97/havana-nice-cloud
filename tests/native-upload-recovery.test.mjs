import { readWorkerImplementation } from './helpers/worker-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const root='android/app/src/main/java/com/havananice/cloud/';
const googleUpload=read(root+'providers/google/NativeGoogleUpload.kt');
test('native retry is per-file, rotates by retry count and does not discard confirmed Drive ids',()=>{
 const worker=read(root+'uploads/UploadWorker.kt'), store=read(root+'uploads/UploadStore.kt');
 assert.match(worker,/UploadStore\.nextPending\(applicationContext, attempted\)/);
 assert.match(store,/selectNextPendingUpload\(readAll\(context\), attempted\)/);
 assert.match(worker,/permanent && saved\.remoteId\.isNullOrBlank\(\)/);
 assert.match(worker,/state = if \(skip\) "SKIPPED" else "QUEUED"/);
 assert.match(store,/filter\(::isPending\)\.sortedBy \{ it\.retryCount \}/);
 assert.match(store,/item\.state == "QUEUED" && item\.remoteId\.isNullOrBlank\(\) && item\.sessionUrl\.isNullOrBlank\(\)/);
 assert.match(googleUpload,/uploadedBytes = 0L,\s+state = "UPLOADING",\s+error = null/);
 assert.match(googleUpload,/if \(isStopped\(\)\) throw CancellationException/);
 assert.match(googleUpload,/committed <= startOffset/);
 assert.match(read(root+'uploads/UriChunkRequestBody.kt'),/if \(read <= 0\) throw UploadSourceUnavailable/);
});
test('late native registration into removed destination preserves physical file in logical trash',()=>{
 const worker=readWorkerImplementation();
 const start=worker.indexOf('async registerNativeMediaRecoverable(');
 const end=worker.indexOf('/** AUDIO is strictly separate',start);
 const method=worker.slice(start,end);
 assert.match(method,/if \(existing\) return existing/);
 assert.match(method,/projectTrashedMediaRecord\(record, new Date\(\).toISOString\(\), true\)/);
 assert.doesNotMatch(method,/fetch\(|deleteMedia|deleteDrive/);
 assert.match(worker,/const item = await store\.registerNativeMediaRecoverable\(record\)/);
 assert.match(worker,/error: 'folder_not_found' \}, \{ status: 409 \}/);
});

test('live progress is separate from confirmed durable bytes and cancel control is actionable',()=>{
 const worker=read(root+'uploads/UploadWorker.kt'), store=read(root+'uploads/UploadStore.kt');
 const banner=read('src/features/media/NativeUploadBanner.tsx');
 assert.match(googleUpload,/UploadStore\.reportInFlight\(item\.id, absolute\)/);
 assert.match(googleUpload,/committed > startOffset \+ length/);
 assert.match(worker,/\.callTimeout\(20, TimeUnit\.MINUTES\)/);
 assert.match(store,/private val inFlightBytes = mutableMapOf<String, Long>\(\)/);
 assert.match(store,/\.put\("confirmedBytes", confirmedBytes\)/);
 assert.match(banner,/\(status\.cancelable \?\? 0\) > 0/);
 assert.match(banner,/\(status\.skipped \?\? 0\) > 0/);
});

test('adaptive native chunks reconcile ambiguous failures and throttle visual progress',()=>{
 const worker=read(root+'uploads/UploadWorker.kt');
 assert.match(googleUpload,/UploadTransferPolicy\.initialChunkSize\(item\.retryCount\)/);
 assert.match(googleUpload,/UploadTransferPolicy\.nextLength/);
 assert.match(googleUpload,/UploadTransferPolicy\.afterAcknowledgement/);
 assert.match(worker,/\.callTimeout\(3, TimeUnit\.MINUTES\)/);
 assert.match(worker,/\.retryOnConnectionFailure\(false\)/);
 assert.match(read(root+'uploads/UploadWorkerNotifications.kt'),/lastProgressNotification < 500L/);
 assert.match(read(root+'uploads/UriChunkRequestBody.kt'),/override fun isOneShot\(\): Boolean = true/);
});

test('AUDIO keeps independent summary, cancellation and durable final-chunk recovery',()=>{
 const store=read(root+'uploads/UploadStore.kt'),worker=read(root+'uploads/UploadWorker.kt'),item=read(root+'uploads/QueueItem.kt');
 assert.match(store,/it\.category != category \|\| categoryPending/);
 assert.match(store,/item\.category == category && canCancelPending\(item\)/);
 assert.match(store,/prior\.finalChunkUncertain != updated\.finalChunkUncertain/);
 assert.match(store,/check\(editor\.commit\(\)\)/);
 assert.match(item,/put\("finalChunkUncertain", finalChunkUncertain\)/);
 assert.match(googleUpload,/startOffset \+ length == item\.size && !item\.finalChunkUncertain/);
 assert.match(googleUpload,/NativeAudioPolicy\.canRestartExpiredSession\(item\.category, item\.finalChunkUncertain\)/);
 assert.match(googleUpload,/remoteId = remoteId,\s+finalChunkUncertain = false/);
 assert.match(worker,/!saved\.finalChunkUncertain/);
});
test('one notification builder labels AUDIO and gallery without introducing a second worker',()=>{
 const guard=read(root+'uploads/UploadNotificationGuard.kt'),worker=read(root+'uploads/UploadWorker.kt');
 assert.match(guard,/HAVANA CLOUD · AUDIO/);
 assert.match(guard,/HAVANA CLOUD · GALERÍA/);
 assert.match(guard,/HAVANA CLOUD · GALERÍA \+ AUDIO/);
 assert.match(guard,/manager\.notify\(AppConfig\.NOTIFICATION_ID, buildNotification\(context, status\)\)/);
 assert.match(read(root+'uploads/UploadWorkerNotifications.kt'),/UploadNotificationGuard\.buildNotification\(applicationContext, status/);
 assert.doesNotMatch(worker,/NotificationCompat\.Builder/);
});


test('gallery timeout recovery confirms server offset before replay and retains queue receipts across updates',()=>{
 const worker=read(root+'uploads/UploadWorker.kt'),store=read(root+'uploads/UploadStore.kt');
 const recovery=googleUpload.slice(googleUpload.indexOf('} catch (error: IOException)'),googleUpload.indexOf('val file = uploadedFile'));
 assert.match(recovery,/queryResumeStatus\(item, sessionUrl\)/);
 assert.match(recovery,/offset = status\.committedBytes/);
 assert.match(recovery,/UploadTransferPolicy\.afterFailure/);
 assert.match(recovery,/consecutiveChunkFailures > 3/);
 assert.match(googleUpload,/if \(startOffset \+ length == item\.size && !item\.finalChunkUncertain\)/);
 assert.match(store,/prior\.uploadedBytes != updated\.uploadedBytes/);
 assert.match(store,/writeAll\(context, existing, durable = true\)/);
 assert.match(store,/if \(pending\?\.state == "UPLOADING"\) pending\.error/);
 assert.match(read(root+'uploads/UploadScheduler.kt'),/BackoffPolicy\.LINEAR, 10L/);
});


test('worker delegates notification duties, keeping the same per-worker throttle and foreground type',()=>{
 const worker=read(root+'uploads/UploadWorker.kt'),notifications=read(root+'uploads/UploadWorkerNotifications.kt');
 assert.match(worker,/private val notifications = UploadWorkerNotifications\(appContext\)/);
 assert.match(worker,/setForeground\(notifications\.createForegroundInfo\(\)\)/);
 assert.match(worker,/notifications\.notifyProgress\(\)/);
 assert.match(worker,/notifications\.notifyCurrentStatus\(final\)/);
 assert.match(notifications,/ServiceInfo\.FOREGROUND_SERVICE_TYPE_DATA_SYNC/);
 assert.match(notifications,/lastProgressNotification < 500L/);
 assert.doesNotMatch(notifications,/UploadStore\.update|UploadScheduler|OkHttpClient|CookieManager/);
});


test('explicit local cancellation of a failed legacy Drime item preserves receipts and live sessions',()=>{
 const store=read(root+'uploads/UploadStore.kt');
 const policy=store.slice(store.indexOf('internal fun canCancelFailedLegacyDrime'),store.indexOf('private fun canCancelPending'));
 assert.match(policy,/item\.category == "gallery" && item\.state == "QUEUED"/);
 assert.match(policy,/item\.storageProvider == "drime" && !item\.drimeDirectV2/);
 assert.match(policy,/item\.remoteId\.isNullOrBlank\(\) && item\.sessionUrl\.isNullOrBlank\(\)/);
 assert.match(policy,/item\.error == "Drime: subida pendiente de confirmación/);
 const cancel=store.slice(store.indexOf('fun cancelQueued'),store.indexOf('fun markDone'));
 assert.match(cancel,/item\.copy\(state = "CANCELLED", error = null\)/);
 assert.match(cancel,/writeAll\(context, updated, durable = true\)/);
 assert.doesNotMatch(cancel,/abort|delete|remove|fetch|remoteId\s*=/);
});


test('Plan 92 direct cancellation retains an atomic local tombstone and never mutates remote storage',()=>{
 const store=read(root+'uploads/UploadStore.kt');
 const policy=store.slice(store.indexOf('internal fun canCancelFailedDirectDrime'),store.indexOf('private fun canCancelPending'));
 assert.match(policy,/item\.state == "QUEUED"/);assert.match(policy,/item\.drimeDirectV2/);assert.match(policy,/item\.remoteId\.isNullOrBlank\(\)/);
 assert.match(store,/editor\.putString\(DRIME_CANCELLED, tombstones\.toString\(\)\)/);
 assert.match(store,/writeAll\(context, updated, durable = true, cancelledDrime = cancelledDrime\)/);
 assert.match(store,/\.put\("confirmedBytes", item\.uploadedBytes\)/);
 assert.match(store,/check\(editor\.commit\(\)\)/);
 const banner=read('src/features/media/NativeUploadBanner.tsx');assert.match(banner,/En espera de recuperación/);assert.match(banner,/Cerrar aviso/);
 const worker=read(root+'uploads/UploadWorker.kt');
 const pauses=worker.match(/outcomes\.forEach \{ pauseInterruptedDrime\(it\.first\.id\) \}/g)||[];
 assert.equal(pauses.length,3,'stop, cancellation and stopped exception must pause all started originals');
 assert.match(worker,/completed\.add\(item to error\)/);
 assert.match(worker,/started\.forEach \{ UploadStore\.clearInFlight\(it\.id\); pauseInterruptedDrime\(it\.id\) \}/);
 assert.match(worker,/if \(isStopped\) \{\s*outcomes\.forEach \{ pauseInterruptedDrime\(it\.first\.id\) \}\s*return@withContext Result\.retry\(\)/);
 assert.match(worker,/catch \(error: CancellationException\) \{[\s\S]*?outcomes\.forEach \{ pauseInterruptedDrime\(it\.first\.id\) \}\s*throw error/);
 const pause=worker.slice(worker.indexOf('private fun pauseInterruptedDrime'),worker.indexOf('private fun pipelineEligible'));
 assert.match(pause,/UploadStore\.pendingById\(applicationContext, id\)/);
 assert.match(pause,/saved\.storageProvider == "drime" && saved\.state == "UPLOADING"/);
 assert.match(pause,/saved\.copy\(state = "QUEUED"/);
});

test('optional derivatives arm durable receipt recovery before remote mutation, independent of master upload',()=>{
 const api=read(root+'providers/drime/direct/NativeDrimeDirectApi.kt');
 const recovery=read(root+'providers/drime/direct/NativeDrimeDerivativeRecoveryWorker.kt');
 const send=api.slice(api.indexOf('fun send(bytes: ByteArray, kind: String)'),api.indexOf('val photo = item.mimeType'));
 assert.ok(send.indexOf('NativeDrimeDerivativeRecoveryWorker.arm(')<send.indexOf('.post(bytes.toRequestBody'));
 assert.match(send,/if \(!NativeDrimeDerivativeRecoveryWorker\.arm\(context, item\.id, kind\)\) return false/);
 assert.match(send,/reply\.optString\("status"\) in setOf\("attached", "already", "rejected"\)/);
 const call=api.slice(api.indexOf('internal fun recoverDerivative('),api.indexOf('// Fixed vocabulary'));
 assert.match(call,/readOrCreate\(false\)/);
 assert.match(call,/\.put\("action", "recover-\$kind"\)/);
 assert.match(call,/application\/json/);
 assert.doesNotMatch(call,/image\/jpeg|NativeDrimeThumbnail|storeSmall|UploadStore|\.uri/);
 assert.match(recovery,/ExistingWorkPolicy\.KEEP/);
 assert.match(recovery,/\.result\.get\(5L, TimeUnit\.SECONDS\)/);
 assert.match(recovery,/setInputData\(workDataOf\("id" to id, "kind" to kind\)\)/);
 assert.match(recovery,/setRequiredNetworkType\(NetworkType\.CONNECTED\)/);
 assert.match(recovery,/setInitialDelay\(45L, TimeUnit\.SECONDS\)/);
 assert.match(recovery,/setBackoffCriteria\(BackoffPolicy\.LINEAR, 120L/);
 assert.match(recovery,/runAttemptCount >= 3/);
 assert.doesNotMatch(recovery,/UploadStore|UPLOAD_WORK_NAME|PeriodicWorkRequest|ExistingWorkPolicy\.REPLACE|delete|abort/);
});

test('foreground retry can wake only sleeping exact Direct V2 gallery queue without erasing receipts',()=>{
 const scheduler=read(root+'uploads/UploadScheduler.kt');
 const wake=scheduler.slice(scheduler.indexOf('private fun wakeCapacityRetry'),scheduler.indexOf('private fun request()'));
 assert.match(wake,/waiting.state != WorkInfo.State.ENQUEUED/);
 assert.match(wake,/waiting.runAttemptCount == 0/);
 assert.match(wake,/waiting.nextScheduleTimeMillis <= System.currentTimeMillis\(\) \+ 30_000L/);
 assert.equal((wake.match(/canWakeSleepingQueue\(UploadStore.pending\(context\)\)/g)||[]).length,2);
 assert.match(wake,/now - lastCapacityWake < 60_000L/);
 assert.doesNotMatch(wake,/UploadStore\.update|clearCompletedBatches|cancelQueued|\.delete\(/);
 const policy=scheduler.slice(scheduler.indexOf('internal fun canWakeDirectQueue'),scheduler.indexOf('private fun canWakeSleepingQueue'));
 assert.match(policy,/item.state == "QUEUED" && item.category == "gallery"/);
 assert.match(policy,/item.storageProvider == "drime" && item.drimeDirectV2/);
 assert.match(policy,/NativeDrimeDirectUpload.eligible\(item\)/);
});


test('a fresh Drime batch inspects the committed WorkManager append and may wake only a sleeping chain',()=>{
 const scheduler=read(root+'uploads/UploadScheduler.kt');
 const fresh=scheduler.slice(scheduler.indexOf('internal fun canWakeFreshDrimeQueue'),scheduler.indexOf('internal fun canWakeBlockedChain'));
 assert.match(fresh,/it.state == "QUEUED" && it.retryCount == 0 && it.error == null/);
 assert.match(fresh,/NativeDrimeDirectUpload\.eligible\(it\)/);
 const chain=scheduler.slice(scheduler.indexOf('internal fun canWakeBlockedChain'),scheduler.indexOf('private fun canWakeSleepingQueue'));
 assert.match(chain,/states.count \{ it == WorkInfo.State.ENQUEUED \} == 1/);
 assert.match(chain,/states.all \{ it == WorkInfo.State.ENQUEUED \|\| it == WorkInfo.State.BLOCKED \}/);
 const wake=scheduler.slice(scheduler.indexOf('private fun wakeCapacityRetry'),scheduler.indexOf('private fun request()'));
 assert.ok(wake.indexOf('canWakeBlockedChain')<wake.indexOf('ExistingWorkPolicy.REPLACE'));
 const enqueue=scheduler.slice(scheduler.indexOf('fun enqueue(context: Context)'),scheduler.indexOf('fun resumeVisible'));
 assert.match(enqueue,/ExistingWorkPolicy\.APPEND_OR_REPLACE[\s\S]*?\)\.result[\s\S]*?result\.get\(\)[\s\S]*?wakeCapacityRetry\(app, manager\)/);
 assert.doesNotMatch(enqueue,/UploadStore\.update|cancelQueued|\.delete\(/);
});

test('new transfers use the shared Drive WorkManager scheduler and safely retire obsolete UIDT entries',()=>{
 const job=read(root+'uploads/NativeUploadJobService.kt');
 const worker=read(root+'uploads/UploadWorker.kt');
 const scheduler=read(root+'uploads/UploadScheduler.kt');
 const manifest=read('android/app/src/main/AndroidManifest.xml');
 assert.match(manifest,/android.permission.RUN_USER_INITIATED_JOBS/);
 assert.match(manifest,/android:name="\.NativeUploadJobService"\s+android:permission="android.permission.BIND_JOB_SERVICE"\s+android:exported="false"/);
 assert.doesNotMatch(job,/setUserInitiated\(true\)|manager\.schedule\(/);
 assert.match(job,/fun retirePending\(context: Context\)/);
 assert.match(job,/getSystemService\(JobScheduler::class.java\)\.cancel\(JOB_ID\)/);
 assert.match(job,/setNotification\(params, NOTIFICATION_ID/);
 assert.match(job,/handle.channel.tryLock\(\)/);
 assert.match(job,/NativeUploadExecutionLock.run\(applicationContext\)/);
 assert.match(worker,/NativeUploadExecutionLock.run\(applicationContext\)/);
 assert.match(job,/NativeUploadRunner\(applicationContext, notifications\)/);
 assert.match(worker,/NativeUploadRunner\(applicationContext, notifications\)/);
 assert.doesNotMatch(worker,/NativeUploadJobService\.scheduled/);
 assert.ok(worker.indexOf('NativeUploadExecutionLock.run(applicationContext)') < worker.indexOf('NativeUploadJobService.retirePending(applicationContext)'));
 assert.ok(worker.indexOf('NativeUploadJobService.retirePending(applicationContext)') < worker.indexOf('NativeUploadRunner(applicationContext, notifications)'));
 assert.match(scheduler,/fun resumeVisible\(context: Context\)/);
 assert.doesNotMatch(scheduler,/NativeUploadJobService\.(schedule|scheduled)/);
 assert.match(scheduler,/fun enqueue\(context: Context\)[\s\S]*?ExistingWorkPolicy\.APPEND_OR_REPLACE/);
 assert.match(scheduler,/fun ensureRunning\(context: Context\)[\s\S]*?ExistingWorkPolicy\.KEEP/);
 const retire=job.slice(job.indexOf("fun retirePending(context: Context)"));
 assert.match(retire,/if \(Build.VERSION.SDK_INT < 34\) return\s*\n/);
 assert.ok(retire.indexOf("if (Build.VERSION.SDK_INT < 34) return")<retire.indexOf("getSystemService(JobScheduler::class.java).cancel(JOB_ID)"));
 assert.match(job,/params.stopReason != JobParameters.STOP_REASON_USER/);
 assert.doesNotMatch(job,/UploadStore\.update|clearCompletedBatches|cancelQueued|\.delete\(/);
 assert.equal((worker.match(/val attempted = mutableSetOf<String>\(\)/g)||[]).length,1);
});
test('pending notification outlives worker foreground notification and live Drime progress is separate from receipts',()=>{
 const guard=read(root+'uploads/UploadNotificationGuard.kt'),worker=read(root+'uploads/UploadWorker.kt');
 assert.match(guard,/private const val WAITING_ID = 9742/);
 assert.match(guard,/manager.notify\(WAITING_ID, waiting\)/);
 assert.match(worker,/if \(drained\) UploadNotificationGuard.clearWaiting\(applicationContext\)\s+else UploadNotificationGuard.repostWaiting/);
 const body=read(root+'providers/drime/direct/NativeDrimeDirectTransport.kt');
 const engine=read(root+'providers/drime/direct/NativeDrimeDirectEngine.kt');
 const upload=read(root+'providers/drime/direct/NativeDrimeDirectUpload.kt');
 assert.match(body,/sink.write\(buffer, 0, read\)[\s\S]*?onBytes\(length - left\)/);
 assert.match(engine,/liveProgress\(\(confirmedBefore \+ live.values.sum\(\)\).coerceAtMost\(g.size\)\)/);
 assert.match(upload,/liveProgress = \{ bytes ->\s+UploadStore.reportInFlight\(original.id, bytes\)/);
 assert.match(upload,/if \(bytes < item.uploadedBytes \|\| bytes > item.size\)/);
});

test('original-only checkpoint does not wait for optional image derivatives or change the old session geometry',()=>{
 const worker=read(root+'uploads/UploadWorker.kt'), upload=read(root+'providers/drime/direct/NativeDrimeDirectUpload.kt');
 assert.doesNotMatch(worker,/NativeDrimeDirectApi\.tryThumbnail\(/);
 assert.match(worker,/UploadStore\.markDone\(applicationContext, item.id\)/);
 assert.match(upload,/if \(first\) preferredPartBytes\(original.size\) else original.drimeDirectPartBytes/);
 assert.match(upload,/if \(size >= 64L\*1024\*1024\) 64L\*1024\*1024 else NativeDrimePolicy.PART_BYTES.toLong\(\)/);
});

 test('completed direct originals enqueue independent thumbnail recovery without waiting or changing the transfer',()=>{
 const worker=read(root+'uploads/UploadWorker.kt'), scheduler=read(root+'uploads/UploadScheduler.kt');
 const thumb=read(root+'providers/drime/direct/NativeDrimeThumbnailWorker.kt');
 assert.equal((worker.match(/NativeDrimeThumbnailWorker\.enqueue\(/g)||[]).length,2);
 assert.match(worker,/UploadStore\.markDone\(applicationContext, item.id\)[\s\S]*?NativeDrimeThumbnailWorker\.enqueue/);
 assert.match(scheduler,/NativeDrimeThumbnailWorker\.recoverCompleted\(context\)/);
 assert.match(thumb,/NativeDrimeSource\(applicationContext, item\) \{ isStopped \}\.checksum\(\) != hash/);
 assert.match(thumb,/ExistingWorkPolicy\.KEEP/);
 assert.doesNotMatch(thumb,/UploadStore\.pending\(applicationContext\)\.isNotEmpty\(\)/);
 assert.match(thumb,/if \(!lane\.tryLock\(\)\) return@withContext Result.retry\(\)/);
 assert.doesNotMatch(thumb,/setInitialDelay\(/);
 assert.doesNotMatch(thumb,/\.result\.get|UploadStore\.update|UploadStore\.markDone|NativeDrimeDirectUpload\(/);
 });

 test('retained completed items reconcile a remote thumbnail receipt before re-reading original bytes',()=>{
 const thumb=read(root+'providers/drime/direct/NativeDrimeThumbnailWorker.kt');
 assert.match(thumb,/runAttemptCount > 0 \|\| inputData\.getBoolean\("recoverReceiptFirst", false\)/);
 assert.match(thumb,/recoverCompleted\(context: Context\)[\s\S]*?enqueue\(context, it, recoverReceiptFirst = true\)/);
 assert.match(thumb,/recoverReceiptFirst: Boolean = false/);
 assert.match(thumb,/"recoverReceiptFirst" to recoverReceiptFirst/);
 assert.ok(thumb.indexOf('if (recovered in setOf("attached", "already"))')<thumb.indexOf('.checksum() != hash'));
 assert.match(thumb,/if \(NativeDrimeSource\(applicationContext, item\) \{ isStopped \}\.checksum\(\) != hash\)/);
 });

test('Direct V2 video poster keeps good first frame and bounds alternative probes',()=>{
 const encoder=read(root+'providers/drime/NativeDrimeThumbnail.kt');
 const api=read(root+'providers/drime/direct/NativeDrimeDirectApi.kt');
 assert.match(encoder,/preferRepresentativeFrame: Boolean = false/);
 assert.match(api,/NativeDrimeThumbnail\.create\(context, item, preferRepresentativeFrame = true\)/);
 assert.match(encoder,/if \(preferRepresentativeFrame\) representativeFrame\(retriever, first\) else first/);
 const body=encoder.slice(encoder.indexOf('private fun representativeFrame('),encoder.indexOf('// Direct V2 only. ImageDecoder'));
 assert.equal((body.match(/getScaledFrameAtTime\(/g)||[]).length,1);
 assert.match(body,/if \(first != null && !nearBlack\(first\)\) return first/);
 assert.match(body,/for \(at in posterSampleTimesUs\(duration\)\)/);
 assert.match(body,/elapsedRealtime\(\) - started >= 2000L\) break/);
 assert.match(body,/if \(!nearBlack\(alternate\)\) \{\s*fallback\?\.recycle\(\)\s*return alternate/);
 assert.match(body,/if \(fallback == null\) fallback = alternate else alternate.recycle\(\)/);
 assert.match(body,/return fallback/);
 assert.match(body,/MediaMetadataRetriever\.OPTION_CLOSEST, 480, 480/);
 assert.match(encoder,/if \(durationMs < 200\) emptyList\(\) else listOf\(/);
 assert.match(encoder,/minOf\(1000L, durationMs \/ 4\),\s*minOf\(10_000L, durationMs \/ 2\),\s*minOf\(30_000L, durationMs - durationMs \/ 4\)/);
 assert.match(encoder,/\.distinct\(\)\.map \{ it \* 1000L \}/);
 assert.doesNotMatch(body,/fetch|https?:|UploadStore|delete\(/);
});

 test('C6 ambiguous thumbnail recovery defers expensive local source reads and never reissues a JPEG',()=>{
 const thumb=read(root+'providers/drime/direct/NativeDrimeThumbnailWorker.kt');
 const start=thumb.indexOf('val recovered =');
 const end=thumb.indexOf('when (NativeDrimeDirectApi.tryThumbnail',start);
 assert.ok(start>=0&&end>start);
 const body=thumb.slice(start,end);
 assert.match(body,/if \(recovered == "pending"\) \{\s*return@withContext if \(runAttemptCount >= 8\) Result.failure\(\) else Result.retry\(\)\s*\}/);
 assert.ok(body.indexOf('if (recovered == "pending")')<body.indexOf('.checksum() != hash'));
 assert.match(body,/if \(NativeDrimeSource\(applicationContext, item\) \{ isStopped \}\.checksum\(\) != hash\)/);
 assert.match(body,/else "new"/);
 assert.doesNotMatch(body,/tryThumbnail\(/);
 });

test('B6 late completion cannot resurrect a cancelled direct upload or invent its receipt',()=>{
 const store=read(root+'uploads/UploadStore.kt');
 const done=store.slice(store.indexOf('fun markDone'),store.indexOf('fun status('));
 assert.match(done,/if \(item\.drimeDirectV2 && \(!isPending\(item\) \|\| item\.remoteId\.isNullOrBlank\(\) \|\|\s*item\.uploadedBytes != item\.size\)\) return/);
 assert.ok(done.indexOf('if (item.drimeDirectV2')<done.indexOf('state = "DONE"'));
 assert.match(done,/item\.uploadedBytes != item\.size\)\) return false/);
 assert.match(done,/writeAll\(context, all, durable = true\)\s*return true/);
 const runner=read(root+'uploads/UploadWorker.kt');
 assert.equal((runner.match(/check\(UploadStore\.markDone\(applicationContext, item.id\)\)/g)||[]).length,2);
});

test('A6 F5 native legacy registration recovery enters the existing server finish guard without migrating provider',()=>{
 const provider=read(root+'providers/drime/NativeDrimeUpload.kt');
 assert.match(provider,/if \(original\.drimeDirectV2\) return direct\.upload/);
 assert.match(provider,/setOf\("parts", "bytes_complete", "registering", "remote_saved", "verified"\)\) pending\(\)/);
 assert.match(provider,/api\.post\("finish", finish\)/);
 assert.match(provider,/NativeDrimePolicy\.validReceipt/);
});

test('P1 single rolling owner releases data lane only after durable bytes, gates next finish and Google',()=>{
 const runner=read(root+'uploads/UploadWorker.kt'),engine=read(root+'providers/drime/direct/NativeDrimeDirectEngine.kt'),notifications=read(root+'uploads/UploadWorkerNotifications.kt');
 assert.match(runner,/item\.size <= 128L \* 1024 \* 1024 && NativeDrimeDirectUpload\.eligible\(item\)/);
 assert.match(runner,/it\.batchId == current\.batchId && it\.folderKey == current\.folderKey/);
 assert.match(runner,/beforeFinish = \{ if \(usedGoogle\) awaitFirst\(\) else boundary\(\) \}/);
 assert.match(runner,/beforeGoogle = \{ awaitFirst\(\); usedGoogle = true \}/);
 assert.match(runner,/coroutineScope \{/);
 assert.doesNotMatch(runner,/runDrimePair|DrimePairOutcome/);
 assert.match(runner,/outcome\(prior\.item,prior\.task\.await\(\)\)/);
 assert.match(runner,/outcome\(current\.item,current\.task\.await\(\)\)/);
 assert.ok(engine.indexOf('require(journal.confirmedBytes() == g.size && journal.snapshot().size == g.count)')<engine.indexOf('beforeFinish()'));
 assert.match(engine,/beforeFinish\(\)\s*active\(\)\s*val receipt = finishWithListRetry/);
 assert.match(notifications,/@Synchronized\s*fun notifyCurrentStatus/);
});

test('V6 queue read cache keys exact stored JSON and never replaces durable writes or recovery guards',()=>{
 const store=read(root+'uploads/UploadStore.kt');
 const item=read(root+'uploads/QueueItem.kt');
 const readAll=store.slice(store.indexOf('fun readAll('),store.indexOf('fun pending('));
 assert.match(readAll,/prefs\.getString\(QUEUE, null\)/);
 assert.match(readAll,/queueReadCache\.read\(raw\)/);
 assert.match(readAll,/QueueItem\.fromJson\(array\.getJSONObject\(index\)\)/);
 const cache=store.slice(store.indexOf('internal class UploadQueueReadCache'));
 assert.match(cache,/raw != null && raw == encoded/);
 assert.match(cache,/snapshot\?\.let \{ return it\.toMutableList\(\) \}/);
 assert.match(cache,/encoded = null\s*snapshot = null/);
 assert.match(cache,/raw\.length <= maxChars && decoded\.size <= maxItems/);
 assert.match(cache,/return decoded\.toMutableList\(\)/);
 assert.doesNotMatch(item.slice(item.indexOf('data class QueueItem'),item.indexOf('fun toJson')),/\bvar\s/);
 const write=store.slice(store.indexOf('private fun writeAll'),store.indexOf('private fun metadata'));
 assert.match(write,/check\(editor\.commit\(\)\)/);
 assert.doesNotMatch(write,/queueReadCache/);
});

test('V6c stable next selection and direct pending lookup avoid sorting without changing pair admission or recovery',()=>{
 const store=read(root+'uploads/UploadStore.kt'),worker=read(root+'uploads/UploadWorker.kt');
 const select=store.slice(store.indexOf('internal fun selectNextPendingUpload'));
 assert.match(select,/item\.state != "QUEUED" && item\.state != "UPLOADING"/);
 assert.match(select,/item\.id in attempted/);
 assert.match(select,/item\.retryCount < current\.retryCount/);
 assert.doesNotMatch(select,/sortedBy|\.sort\(/);
 assert.equal((worker.match(/UploadStore\.nextPending\(applicationContext, attempted\)/g)||[]).length,2);
 assert.equal((worker.match(/UploadStore\.pendingById\(applicationContext, /g)||[]).length,4);
 assert.match(worker,/!UploadStore\.hasPending\(applicationContext\)/);
 assert.match(store,/it\.id == id && isPending\(it\)/);
 assert.match(store,/readAll\(context\)\.any\(::isPending\)/);
});

test('V6d status projection retains all progress fields and uses current live and durable bytes',()=>{
 const store=read(root+'uploads/UploadStore.kt');
 const status=store.slice(store.indexOf('private fun statusOf'),store.indexOf('fun clearCompletedBatches'));
 const projection=store.slice(store.indexOf('internal fun summarizeUploadStatus'));
 assert.match(status,/summarizeUploadStatus\(queue, inFlightBytes, ::canCancelPending\)/);
 for(const field of ['active','transferState','queueId','completedRemoteIds','completedDrimeRemoteIds','total','current','percent','sentBytes','confirmedBytes','done','skipped','cancelable','totalBytes','text','completed','error'])assert.ok(status.includes('.put("'+field+'"'),field);
 assert.match(status,/pending\?\.error \?: totals\.firstPendingError \?: totals\.lastSkippedError/);
 assert.match(projection,/for \(item in queue\)/);
 assert.match(projection,/if \(uploading\) liveBytes\[item\.id\] \?: 0L else 0L/);
 assert.match(projection,/result\.confirmedBytes \+= item\.uploadedBytes\.coerceIn/);
 assert.match(projection,/result\.lastSkippedError = item\.error/);
 assert.match(projection,/if \(canCancel\(item\)\) result\.cancelable\+\+/);
 assert.doesNotMatch(projection,/\.sortedBy|\.filter\(|\.sumOf|\.count\(/);
});

test('V6e local queue timings preserve durable commit and existing status fields without sending data',()=>{
 const store=read(root+'uploads/UploadStore.kt');
 const timing=read(root+'providers/drime/direct/NativeDrimeDirectUpload.kt');
 for(const stage of ['queueRead','queueDecode','queueSelect','queueStatus','queueEncode','queueCommit','queueApply']){
  assert.ok(store.includes('NativeDrimeUploadTiming.measure("'+stage+'")'),stage);
  assert.ok(timing.includes('"'+stage+'"'),stage);
 }
 const write=store.slice(store.indexOf('private fun writeAll'),store.indexOf('private fun metadata'));
 assert.match(write,/if \(durable\) \{\s*NativeDrimeUploadTiming\.measure\("queueCommit"\) \{\s*check\(editor\.commit\(\)\)/);
 assert.match(write,/else NativeDrimeUploadTiming\.measure\("queueApply"\) \{ editor\.apply\(\) \}/);
 assert.match(timing,/recentUs\.size > 128/);
});

test('V7a journal confirmed total advances only after durable replacement and validates reload',()=>{
 const j=read(root+'providers/drime/direct/NativeDrimeDirectJournal.kt');
 assert.match(j,/private var confirmedTotal = 0L/);
 assert.match(j,/fun confirmedBytes\(\): Long = confirmedTotal/);
 assert.match(j,/if \(phase == DirectPartPhase\.CONFIRMED\) loadedConfirmed \+= geometry\.length\(n\)/);
 assert.match(j,/require\(input\.read\(\) == -1\)[\s\S]*?confirmedTotal = loadedConfirmed/);
 assert.match(j,/if \(r\.phase == DirectPartPhase\.CONFIRMED\) nextConfirmed \+= geometry\.length\(r\.part\)/);
 assert.ok(j.indexOf('file.fd.sync()')<j.indexOf('Files.move(temp.toPath()'));
 assert.ok(j.indexOf('Files.move(temp.toPath()')<j.indexOf('confirmedTotal = nextConfirmed'));
 assert.match(j,/records\.clear\(\); confirmedTotal = 0L; if \(target\.exists\(\)\) load\(\)/);
});

test('V7b bounded window selection retains full ordering and journal durability',()=>{
 const j=read(root+'providers/drime/direct/NativeDrimeDirectJournal.kt'),e=read(root+'providers/drime/direct/NativeDrimeDirectEngine.kt');
 assert.match(j,/fun nextUnstartedWindow\(\): List<Int>/);
 assert.match(j,/for \(part in 1\.\.geometry\.count\)/);
 assert.match(j,/if \(!records\.containsKey\(part\)\) result\.add\(part\)/);
 assert.match(j,/if \(result\.size == 2\) break/);
 assert.match(e,/parts = journal\.nextUnstartedWindow\(\)/);
 assert.match(e,/val localSnapshot = journal\.snapshot\(\)/);
 assert.match(e,/val intents = localSnapshot\.filter/);
 assert.match(j,/NativeDrimeUploadTiming\.measure\("journalSave"\)/);
 assert.match(j,/NativeDrimeUploadTiming\.measure\("journalLoad"\)/);
 assert.match(j,/out\.flush\(\); file\.fd\.sync\(\)/);
 assert.match(j,/StandardCopyOption\.ATOMIC_MOVE, StandardCopyOption\.REPLACE_EXISTING/);
});

test('V7c native PUT timeout and server renewal share a conservative timing contract',()=>{
 const transport=read(root+'providers/drime/direct/NativeDrimeDirectTransport.kt');
 const auth=read('integrations/drime/direct/authorization.mjs');
 const recovery=read('integrations/drime/direct/reconciliation.mjs');
 const call=Number(transport.match(/\.callTimeout\((\d+), TimeUnit\.SECONDS\)/)?.[1])*1000;
 const advertise=Number(recovery.match(/notBefore:p\.useBefore\+(\d+)/)?.[1]);
 const enforce=Number(recovery.match(/t>=p\.useBefore\+(\d+)/)?.[1]);
 assert.ok(Number.isFinite(call)&&call>0);
 assert.ok(advertise>=call,'renewal must not be advertised within the native PUT budget');
 assert.equal(advertise,enforce,'advertised and enforced renewal time must agree');
 assert.match(transport,/require\(now < useBefore && body\.contentLength\(\) == length && body\.isOneShot\(\)\)/);
 assert.match(transport,/\.retryOnConnectionFailure\(false\)/);
 assert.match(auth,/Math\.min\(issued\+120000,providerExpiresAt-30000\)/);
 assert.match(transport,/minOf\(issued \+ 120_000L, issued \+ expiry \* 1000L - 30_000L\)/);
 assert.match(recovery,/\(p\.renewals\?\?0\)<2/);
});
test('V7c large-file geometry arithmetic does not imply new admission or real throughput',()=>{
 const MiB=1024*1024,size=10_000_000_000;
 for(const [m,count] of [[5,1908],[16,597],[32,299],[64,150]]){
  const p=m*MiB,parts=Math.ceil(size/p),tail=size-(parts-1)*p;
  assert.equal(parts,count);
  assert.ok(tail>0&&tail<=p);
  assert.equal((parts-1)*p+tail,size);
 }
 const admission=read('integrations/drime/upload-admission.ts');
 assert.match(admission,/\[DRIME_PART_BYTES,64\*1024\*1024\]\.includes\(partBytes\)/);
 const upload=read(root+'providers/drime/direct/NativeDrimeDirectUpload.kt');
 assert.match(upload,/if \(first\) preferredPartBytes\(original\.size\) else original\.drimeDirectPartBytes/);
 assert.ok(64*MiB*8/(2.5*1e6)>180,'5 Mbps shared equally cannot guarantee 64 MiB in 180s');
 assert.ok(32*MiB*8/(2.5*1e6)<180,'hypothetical 32 MiB fits only the ideal payload model');
});

test('V7d one bounded executor per owned file joins every window and closes before finish',()=>{
 const e=read(root+'providers/drime/direct/NativeDrimeDirectEngine.kt');
 assert.equal((e.match(/Executors\.newFixedThreadPool\(/g)||[]).length,1);
 const pool=e.indexOf('val pool = Executors.newFixedThreadPool(2)');
 const loop=e.indexOf('while (journal.confirmedBytes() < g.size)',pool);
 const join=e.indexOf('work.forEach { it.get() }',loop);
 const reconcile=e.indexOf('held = reconcile()',join);
 const close=e.indexOf('pool.shutdownNow()',reconcile);
 const wait=e.indexOf('pool.awaitTermination(remaining, TimeUnit.NANOSECONDS)',close);
 const finish=e.indexOf('return finishVerified()',wait);
 assert.ok(pool>=0 && pool<loop && loop<join && join<reconcile && reconcile<close && close<wait && wait<finish);
 assert.match(e,/TimeUnit\.SECONDS\.toNanos\(180\)/);
 assert.match(e,/if \(interrupted\) Thread\.currentThread\(\)\.interrupt\(\)/);
});


test('V8c rolling groups preserve fresh stable admission and bounded owners',()=>{
 const w=read(root+'uploads/UploadWorker.kt');
 assert.match(w,/runDrimeContinuous\(next, \{ isStopped \}/);
 assert.match(w,/if \(started\.size >= 32\) null/);
 assert.match(w,/fresh != null && fresh == item && pipelineEligible\(fresh\)/);
 assert.match(w,/attempted \+= it\.id; started\.add\(it\)/);
 assert.match(w,/error == null && !isStopped/);
 assert.match(w,/if\(handed && allowed && !stopped\(\) && current\.error\.get\(\)==null\)/);
});
test('V9b thumbnail encoder and RPC are measured separately without changing source or quality',()=>{
 const a=read(root+'providers/drime/direct/NativeDrimeDirectApi.kt'),w=read(root+'providers/drime/direct/NativeDrimeThumbnailWorker.kt');
 assert.match(a,/measure\("sidecarEncode"\)/);
 assert.match(a,/measure\("sidecarRpc"\)/);
 assert.match(a,/createDirectPhoto\(context, item, false\)/);
 assert.match(a,/createDirectPhoto\(context, item, true\)/);
 assert.match(w,/NativeDrimeSource\(applicationContext, item\) \{ isStopped \}\.checksum\(\)/);
 assert.match(w,/ExistingWorkPolicy\.KEEP/);
});


test('P1 obsolete pair coordinator and diagnostic categories cannot return to production',()=>{
 const w=read(root+'uploads/UploadWorker.kt'),d=read(root+'providers/drime/direct/NativeDrimeDirectUpload.kt');
 assert.doesNotMatch(w,/runDrimePair|DrimePairOutcome|runDrimeContinuousCandidate|priorPairEndNs/);
 assert.equal((w.match(/internal suspend fun <T> runDrimeContinuous\(/g)||[]).length,1);
 assert.doesNotMatch(d,/pipelineFirst(?:Data|Tail|NoHandoff)|pipelineSecond(?:Data|Tail|NoHandoff)/);
});
