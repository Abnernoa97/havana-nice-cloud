package com.havananice.cloud

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import java.util.concurrent.TimeUnit
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager

object UploadScheduler {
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

        WorkManager.getInstance(context).enqueueUniqueWork(
            AppConfig.UPLOAD_WORK_NAME,
            ExistingWorkPolicy.KEEP,
            request(),
        )
    }
}
