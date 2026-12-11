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

    // A sleeping Direct V2 queue can resume its exact journal even after
    // confirmed bytes exist. Do not wake a running, mixed or legacy queue.
    internal fun canWakeDirectQueue(items: List<QueueItem>): Boolean =
        items.isNotEmpty() && items.any {
            it.drimeDirectV2 && it.error?.startsWith("Drime:") == true
        } && items.all { item ->
            item.state == "QUEUED" && item.category == "gallery" &&
                ((item.storageProvider == "drime" && item.drimeDirectV2 &&
                    item.drimeSha256?.matches(Regex("[a-f0-9]{64}")) == true &&
                    item.sessionUrl.isNullOrBlank() &&
                    item.uploadedBytes in 0L..item.size) ||
                 NativeDrimeDirectUpload.eligible(item))
        }

    private fun canWakeSleepingQueue(items: List<QueueItem>) =
        canWakeCapacityQueue(items) || canWakeDirectQueue(items)

    private fun wakeCapacityRetry(context: Context, manager: WorkManager) {
        if (!canWakeSleepingQueue(UploadStore.pending(context))) return
        val future = manager.getWorkInfosForUniqueWork(AppConfig.UPLOAD_WORK_NAME)
        future.addListener({
            runCatching {
                val unfinished = future.get().filter { !it.state.isFinished }
                val waiting = unfinished.singleOrNull() ?: return@runCatching
                // A substantial future scheduling delay is required to avoid
                // racing a worker already about to start normally.
                if (waiting.state != WorkInfo.State.ENQUEUED || waiting.runAttemptCount == 0 ||
                    waiting.nextScheduleTimeMillis <= System.currentTimeMillis() + 30_000L) return@runCatching
                if (!canWakeSleepingQueue(UploadStore.pending(context))) return@runCatching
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
        if (NativeUploadJobService.scheduled(context)) return
        if (NativeUploadJobService.schedule(context)) {
            UploadNotificationGuard.repostWaiting(context)
            return
        }
        WorkManager.getInstance(context).enqueueUniqueWork(
            AppConfig.UPLOAD_WORK_NAME,
            ExistingWorkPolicy.APPEND_OR_REPLACE,
            request(),
        )
    }

    // Called only by the visible Activity or the user's retry action.
    fun resumeVisible(context: Context) {
        if (UploadStore.pending(context).isEmpty()) { UploadNotificationGuard.clearWaiting(context); return }
        if (NativeUploadJobService.scheduled(context)) return
        if (NativeUploadJobService.schedule(context)) {
            UploadNotificationGuard.repostWaiting(context)
            return
        }
        ensureRunning(context)
    }

    fun ensureRunning(context: Context) {
        if (UploadStore.pending(context).isEmpty()) { UploadNotificationGuard.clearWaiting(context); return }
        if (NativeUploadJobService.scheduled(context)) return

        val manager = WorkManager.getInstance(context)
        manager.enqueueUniqueWork(
            AppConfig.UPLOAD_WORK_NAME,
            ExistingWorkPolicy.KEEP,
            request(),
        )
        wakeCapacityRetry(context.applicationContext, manager)
    }
}
