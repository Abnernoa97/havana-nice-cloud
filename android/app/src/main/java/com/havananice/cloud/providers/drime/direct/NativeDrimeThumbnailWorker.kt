package com.havananice.cloud

import android.content.Context
import android.webkit.CookieManager
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** Uses the existing private thumbnail encoder and receipt protocol.
 * No original upload, no master mutation, no replacement of the upload work.
 * Local source is carried privately so pruning a completed batch cannot lose it.
 */
class NativeDrimeThumbnailWorker(context: Context, params: WorkerParameters) :
    CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val id = inputData.getString("id") ?: return@withContext Result.failure()
        val uri = inputData.getString("uri") ?: return@withContext Result.failure()
        val mime = inputData.getString("mime") ?: return@withContext Result.failure()
        val hash = inputData.getString("hash") ?: return@withContext Result.failure()
        val remoteId = inputData.getString("remoteId") ?: return@withContext Result.failure()
        val size = inputData.getLong("size", 0)
        val item = QueueItem(id, id, 0, 1, uri, "preview", size, mime, null, "RAÍZ",
            state = "DONE", uploadedBytes = size, remoteId = remoteId, accountId = "drime:primary",
            storageProvider = "drime", drimeSha256 = hash, drimeDirectV2 = true)
        if (!eligible(item)) return@withContext Result.failure()
        if (done(applicationContext, id)) return@withContext Result.success()
        queue.run(mime.startsWith("video/")) {
            if (isStopped) return@run Result.retry()
            if (done(applicationContext, id)) return@run Result.success()
            process(item, hash)
        }
    }

    private fun process(item: QueueItem, hash: String): Result {
        val id = item.id
        return try {
            val cookie = CookieManager.getInstance().getCookie(AppConfig.BASE_URL)
                ?.takeIf { it.isNotBlank() } ?: return Result.retry()
            // On recovery first look for the exact prior sidecar receipt.
            // A retained DONE item may have lost only its local receipt (process death,
            // previous WorkManager history pruned). Recover the remote proof first.
            val recovered = if (runAttemptCount > 0 || inputData.getBoolean("recoverReceiptFirst", false))
                NativeDrimeUploadTiming.measure("sidecarRecover") {
                    NativeDrimeDirectApi.recoverDerivative(applicationContext, id, "thumbnail", cookie)
                }
            else "new"
            if (recovered in setOf("attached", "already")) {
                recordDone(applicationContext, id)
                return Result.success()
            }
            // A pending recovery is not evidence that a derivative is absent.
            // Do not rehash the entire local video or regenerate a JPEG while
            // the server is reconciling a prior write or its response is lost.
            // Legacy cores use rejected for no prior intent; the normal
            // authenticated creation path still verifies the full source hash.
            if (recovered == "pending") {
                return if (runAttemptCount >= 8) Result.failure() else Result.retry()
            }
            // A changed source cannot be used for a thumbnail of the confirmed master.
            if (NativeDrimeUploadTiming.measure("sidecarHash") {
                    NativeDrimeSource(applicationContext, item) { isStopped }.checksum()
                } != hash)
                return Result.failure()
            if (isStopped) return Result.retry()
            when (NativeDrimeUploadTiming.measure("sidecarAttach") {
                NativeDrimeDirectApi.tryThumbnail(applicationContext, item, cookie)
            }) {
                "attached", "already" -> { recordDone(applicationContext, id); Result.success() }
                // Retry transient decoder failures while the private source
                // is still available. The next attempt checks the receipt first.
                "unavailable" -> if (runAttemptCount < 2) Result.retry() else Result.failure()
                "rejected" -> Result.failure()
                else -> if (runAttemptCount >= 8) Result.failure() else Result.retry()
            }
        } catch (e: CancellationException) { throw e }
        catch (_: UploadSourceUnavailable) { Result.failure() }
        catch (_: Exception) { if (runAttemptCount >= 8) Result.failure() else Result.retry() }
    }

    companion object {
        private val queue = NativeDrimeThumbnailQueue()
        private val recovering = AtomicBoolean(false)
        private const val PREFS = "hn_drime_thumbnail_receipts"
        private fun done(context: Context, id: String) =
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(id, false)
        internal fun recordDone(context: Context, id: String) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(id, true).apply()
        }
        internal fun eligible(item: QueueItem) = item.state == "DONE" &&
            item.category == "gallery" && item.storageProvider == "drime" && item.drimeDirectV2 &&
            item.size > 0 && item.uploadedBytes == item.size && !item.remoteId.isNullOrBlank() &&
            item.drimeSha256?.matches(Regex("[a-f0-9]{64}")) == true &&
            (item.mimeType.startsWith("image/") || item.mimeType.startsWith("video/")) &&
            item.uri.startsWith("content://") && NativeDrimeDerivativeRecoveryWorker.valid(item.id, "thumbnail")

        // Enqueue is best effort, never wait for its result from the original runner.
        internal fun enqueue(context: Context, item: QueueItem, recoverReceiptFirst: Boolean = false) {
            if (!eligible(item) || done(context, item.id)) return
            runCatching {
                val request = OneTimeWorkRequestBuilder<NativeDrimeThumbnailWorker>()
                    .setInputData(workDataOf("id" to item.id, "uri" to item.uri, "mime" to item.mimeType,
                        "size" to item.size, "hash" to item.drimeSha256, "remoteId" to item.remoteId,
                        "recoverReceiptFirst" to recoverReceiptFirst))
                    .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                    .setBackoffCriteria(BackoffPolicy.LINEAR, 10L, TimeUnit.SECONDS).build()
                WorkManager.getInstance(context).enqueueUniqueWork("hn-drime-thumbnail-${item.id}", ExistingWorkPolicy.KEEP, request)
            }
        }

        // Foreground recovery only inspects the retained local queue. A burst
        // of Activity resumes must not schedule the same batch on the UI thread.
        internal fun recoverCompleted(context: Context) {
            if (!recovering.compareAndSet(false, true)) return
            val app = context.applicationContext
            CoroutineScope(Dispatchers.IO).launch {
                try {
                    val retained = runCatching { UploadStore.readAll(app) }.getOrNull() ?: return@launch
                    for (item in retained) enqueue(app, item, recoverReceiptFirst = true)
                } finally {
                    recovering.set(false)
                }
            }
        }
    }
}
