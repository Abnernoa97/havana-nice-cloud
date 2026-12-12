package com.havananice.cloud

import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.SystemClock
import androidx.work.ForegroundInfo

/** Per-worker notification state; the existing guard owns the notification ID and channel. */
internal class UploadWorkerNotifications(private val applicationContext: Context, private val notificationId: Int = AppConfig.NOTIFICATION_ID) {
    private val notificationManager =
        applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    private var lastProgressNotification = 0L

    fun createForegroundInfo(): ForegroundInfo {
        val status = UploadStore.status(applicationContext)
        val notification = UploadNotificationGuard.buildNotification(applicationContext, status)

        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(
                notificationId,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
            )
        } else {
            ForegroundInfo(AppConfig.NOTIFICATION_ID, notification)
        }
    }

    @Synchronized
    fun notifyProgress() {
        val now = SystemClock.elapsedRealtime()
        if (now - lastProgressNotification < 500L) return
        lastProgressNotification = now
        notifyCurrentStatus()
    }

    @Synchronized
    fun notifyCurrentStatus(final: Boolean = false) {
        val status = UploadStore.status(applicationContext)
        notificationManager.notify(
            notificationId,
            UploadNotificationGuard.buildNotification(applicationContext, status, final),
        )
    }
}
