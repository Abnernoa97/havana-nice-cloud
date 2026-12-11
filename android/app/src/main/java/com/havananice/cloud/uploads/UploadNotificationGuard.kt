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

    fun createChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(
            NotificationChannel(AppConfig.NOTIFICATION_CHANNEL_ID, "Subidas HAVANA NICE CLOUD",
                NotificationManager.IMPORTANCE_LOW).apply {
                description = "Progreso de fotos, videos y AUDIO."
                setShowBadge(false)
            },
        )
    }

    /** One notification owner for foreground service and dismissal recovery.
     * The channel and ID remain stable; labels distinguish the two libraries.
     */
    fun buildNotification(context: Context, status: org.json.JSONObject, final: Boolean = false): android.app.Notification {
        val gallery = status.optJSONObject("gallery")
        val audio = status.optJSONObject("audio")
        val galleryActive = gallery?.optBoolean("active") == true
        val audioActive = audio?.optBoolean("active") == true
        val active = status.optBoolean("active")
        val current = when {
            audioActive && !galleryActive -> audio
            galleryActive && !audioActive -> gallery
            else -> status
        } ?: status
        val percent = current.optInt("percent")
        val title = when {
            audioActive && galleryActive -> "HAVANA CLOUD · GALERÍA + AUDIO"
            audioActive -> "HAVANA CLOUD · AUDIO"
            galleryActive -> "HAVANA CLOUD · GALERÍA"
            final && (audio?.optInt("total", 0) ?: 0) > 0 -> "HAVANA CLOUD · Transferencias"
            else -> "HAVANA NICE CLOUD"
        }
        val text = if (galleryActive && audioActive) {
            "Galería ${gallery?.optInt("percent") ?: 0}% · AUDIO ${audio?.optInt("percent") ?: 0}%"
        } else current.optString("text").ifBlank { if (final) "Subida terminada" else "Preparando subida…" }
        val openIntent = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        return NotificationCompat.Builder(context, AppConfig.NOTIFICATION_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(openIntent)
            .setDeleteIntent(if (active) dismissPendingIntent(context) else null)
            .setOngoing(active)
            .setAutoCancel(false)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setProgress(100, percent, !active && !final && percent == 0)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    private const val WAITING_ID = 9742
    // The OS removes a foreground-service notification when WorkManager
    // stops. Keep a separate, truthful pending notification until execution
    // resumes. Never label a sleeping job as actively transferring.
    fun repostWaiting(context: Context, reason: String = "En espera de recuperación automática") {
        val status = UploadStore.status(context)
        if (!status.optBoolean("active", false)) { clearWaiting(context); return }
        createChannel(context)
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val waiting = NotificationCompat.Builder(context, AppConfig.NOTIFICATION_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle("HAVANA CLOUD · Transferencia pendiente")
            .setContentText(reason)
            .setContentIntent(PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            .setOngoing(true).setSilent(true).setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setProgress(100, status.optInt("percent"), false)
            .build()
        runCatching { manager.notify(WAITING_ID, waiting) }
    }

    fun clearWaiting(context: Context) {
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(WAITING_ID)
    }

    fun repostIfActive(context: Context) {
        val status = UploadStore.status(context)
        if (!status.optBoolean("active", false)) { clearWaiting(context); return }
        if (NativeUploadJobService.scheduled(context)) return
        if (status.optString("transferState") != "transferring") { repostWaiting(context); return }
        createChannel(context)
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(AppConfig.NOTIFICATION_ID, buildNotification(context, status))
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
