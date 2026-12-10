package com.havananice.cloud

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import java.util.concurrent.TimeUnit
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkInfo
import androidx.core.content.ContextCompat
import android.os.SystemClock

object UploadScheduler {
    private var lastCapacityWake = -60_000L

    // Only an entirely unstarted, quota-rejected queue may bypass a long
    // WorkManager backoff on foreground. Active uploads are never replaced.
    internal fun canWakeCapacityQueue(items: List<QueueItem>): Boolean =
        items.isNotEmpty() && items.all {
            it.state == "QUEUED" && NativeDrimePolicy.canReadmitUnstartedGoogle(it) &&
                (it.error?.startsWith("Google Drive no tiene espacio suficiente") == true ||
                 it.error?.startsWith("Drime: recuperación pendiente") == true)
        }

    private fun wakeCapacityRetry(context: Context, manager: WorkManager) {
        if (!canWakeCapacityQueue(UploadStore.pending(context))) return
        val future = manager.getWorkInfosForUniqueWork(AppConfig.UPLOAD_WORK_NAME)
        future.addListener({
            runCatching {
                val unfinished = future.get().filter { !it.state.isFinished }
                val waiting = unfinished.singleOrNull() ?: return@runCatching
                // A substantial future scheduling delay is required to avoid
                // racing a worker already about to start normally.
                if (waiting.state != WorkInfo.State.ENQUEUED || waiting.runAttemptCount == 0 ||
                    waiting.nextScheduleTimeMillis <= System.currentTimeMillis() + 30_000L) return@runCatching
                if (!canWakeCapacityQueue(UploadStore.pending(context))) return@runCatching
                val now = SystemClock.elapsedRealtime()
                if (now - lastCapacityWake < 60_000L) return@runCatching
                lastCapacityWake = now
                manager.enqueueUniqueWork(AppConfig.UPLOAD_WORK_NAME, ExistingWorkPolicy.REPLACE, request())
            }
        }, ContextCompat.getMainExecutor(context))
    }

    private fun request() = OneTimeWorkRequestBuilder<UploadWorker>()
        .setConstraints(
            Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build(),
        )
        .setBackoffCriteria(BackoffPolicy.LINEAR, 10L, TimeUnit.SECONDS)
        .build()

    fun enqueue(context: Context) {
        WorkManager.getInstance(context).enqueueUniqueWork(
            AppConfig.UPLOAD_WORK_NAME,
            ExistingWorkPolicy.APPEND_OR_REPLACE,
            request(),
        )
    }

    fun ensureRunning(context: Context) {
        if (UploadStore.pending(context).isEmpty()) return

        val manager = WorkManager.getInstance(context)
        manager.enqueueUniqueWork(
            AppConfig.UPLOAD_WORK_NAME,
            ExistingWorkPolicy.KEEP,
            request(),
        )
        wakeCapacityRetry(context.applicationContext, manager)
    }
}
