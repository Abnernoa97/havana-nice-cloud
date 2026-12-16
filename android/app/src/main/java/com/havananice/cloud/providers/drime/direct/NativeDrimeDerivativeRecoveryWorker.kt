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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.UUID
import java.util.concurrent.TimeUnit

/** Read-only receipt reconciliation, independent from the original upload queue.
 * WorkManager retains only the ID and derivative kind, never bytes, URI or proof.
 * A completed master is never changed by this worker.
 */
class NativeDrimeDerivativeRecoveryWorker(context: Context, params: WorkerParameters) :
    CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val id = inputData.getString("id") ?: return@withContext Result.failure()
        val kind = inputData.getString("kind") ?: return@withContext Result.failure()
        if (!valid(id, kind)) return@withContext Result.failure()
        val cookie = CookieManager.getInstance().getCookie(AppConfig.BASE_URL)
        val status = if (cookie.isNullOrBlank()) "pending" else
            NativeDrimeDirectApi.recoverDerivative(applicationContext, id, kind, cookie)
        if (kind == "thumbnail" && status in setOf("attached", "already"))
            NativeDrimeThumbnailWorker.recordDone(applicationContext, id)
        if (status in setOf("attached", "already", "rejected")) Result.success()
        else if (runAttemptCount >= 3) Result.failure()
        else Result.retry()
    }

    companion object {
        internal fun valid(id: String, kind: String): Boolean =
            runCatching { UUID.fromString(id).toString() == id }.getOrDefault(false) &&
                kind in setOf("thumbnail", "display")
        private fun name(id: String, kind: String) = "hn-drime-derivative-$kind-$id"

        // Persist the recovery job BEFORE the optional remote mutation. No
        // replacement of active upload jobs, no periodic library scans.
        internal fun arm(context: Context, id: String, kind: String): Boolean = runCatching {
            require(valid(id, kind))
            val request = OneTimeWorkRequestBuilder<NativeDrimeDerivativeRecoveryWorker>()
                .setInputData(workDataOf("id" to id, "kind" to kind))
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setInitialDelay(45L, TimeUnit.SECONDS)
                .setBackoffCriteria(BackoffPolicy.LINEAR, 120L, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(name(id, kind), ExistingWorkPolicy.KEEP, request)
                .result.get(5L, TimeUnit.SECONDS)
            true
        }.getOrDefault(false)

        internal fun disarm(context: Context, id: String, kind: String) {
            if (valid(id, kind)) runCatching {
                WorkManager.getInstance(context).cancelUniqueWork(name(id, kind))
            }
        }
    }
}
