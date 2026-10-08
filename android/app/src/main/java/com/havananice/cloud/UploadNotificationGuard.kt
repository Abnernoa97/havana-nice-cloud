package com.havananice.cloud

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat

object UploadNotificationGuard {
    const val DISMISS_REQUEST_CODE = 9702

    fun dismissPendingIntent(context: Context): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            DISMISS_REQUEST_CODE,
            Intent(context, UploadNotificationDismissedReceiver::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    fun repostIfActive(context: Context) {
        val status = UploadStore.status(context)
        if (!status.optBoolean("active", false)) return

        val manager =
            context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(
                    AppConfig.NOTIFICATION_CHANNEL_ID,
                    "Subidas HAVANA NICE CLOUD",
                    NotificationManager.IMPORTANCE_LOW,
                ).apply {
                    description = "Progreso de fotos y videos que se están subiendo."
                    setShowBadge(false)
                },
            )
        }

        val openIntent = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val percent = status.optInt("percent", 0)
        val text = status.optString("text").ifBlank { "Subiendo archivos…" }

        val notification = NotificationCompat.Builder(
            context,
            AppConfig.NOTIFICATION_CHANNEL_ID,
        )
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle("HAVANA NICE CLOUD")
            .setContentText(text)
            .setContentIntent(openIntent)
            .setDeleteIntent(dismissPendingIntent(context))
            .setOngoing(true)
            .setAutoCancel(false)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setProgress(100, percent, false)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()

        manager.notify(AppConfig.NOTIFICATION_ID, notification)
    }
}

class UploadNotificationDismissedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (UploadStore.pending(context).isEmpty()) return

        // Swiping away the Android notification is never a cancel command.
        // Immediately restore the progress surface and ensure the persistent
        // WorkManager queue has a worker available to continue/resume.
        UploadNotificationGuard.repostIfActive(context)
        UploadScheduler.ensureRunning(context)
    }
}
