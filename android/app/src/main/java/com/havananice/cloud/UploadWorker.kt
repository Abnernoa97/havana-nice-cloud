package com.havananice.cloud

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.webkit.CookieManager
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class UploadWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    private val notificationManager =
        appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private val client = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(5, TimeUnit.MINUTES)
        .writeTimeout(15, TimeUnit.MINUTES)
        .retryOnConnectionFailure(true)
        .followRedirects(false)
        .build()

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        createChannel()
        setForeground(createForegroundInfo())

        try {
            while (true) {
                val next = UploadStore.pending(applicationContext)
                    .sortedWith(compareBy<QueueItem> { it.batchId }.thenBy { it.order })
                    .firstOrNull()
                    ?: break

                uploadItem(next)
            }

            notifyCurrentStatus(final = true)
            Result.success()
        } catch (error: Throwable) {
            val next = UploadStore.pending(applicationContext).firstOrNull()

            if (next != null) {
                UploadStore.update(
                    applicationContext,
                    next.copy(
                        state = "QUEUED",
                        error = error.message ?: "La subida se interrumpió. Se reintentará.",
                    ),
                )
            }

            notifyCurrentStatus()
            Result.retry()
        }
    }

    private fun uploadItem(original: QueueItem) {
        val cookie = CookieManager.getInstance().getCookie(AppConfig.BASE_URL)
            ?: error("Abre HAVANA NICE CLOUD e inicia sesión para continuar la subida.")

        var item = original.copy(state = "UPLOADING", error = null)
        UploadStore.update(applicationContext, item)
        notifyCurrentStatus()

        if (item.sessionUrl.isNullOrBlank() || item.accountId.isNullOrBlank()) {
            val session = createNativeSession(item, cookie)
            item = item.copy(
                sessionUrl = session.getString("sessionUrl"),
                accountId = session.getJSONObject("account").getString("id"),
                accountEmail = session.getJSONObject("account").getString("email"),
                accountDisplayName = session.getJSONObject("account").optString("displayName"),
            )
            UploadStore.update(applicationContext, item)
        }

        val sessionUrl = item.sessionUrl ?: error("Sesión de subida no disponible.")
        val uri = Uri.parse(item.uri)
        val chunkSize = 8L * 1024L * 1024L
        var offset = item.uploadedBytes.coerceIn(0L, item.size)
        var uploadedFile: JSONObject? = null

        while (offset < item.size) {
            val length = minOf(chunkSize, item.size - offset)
            val startOffset = offset
            var lastNotification = 0L

            val requestBody = UriChunkRequestBody(
                context = applicationContext,
                uri = uri,
                offset = startOffset,
                length = length,
                mediaType = item.mimeType.toMediaTypeOrNull(),
            ) { bytesInsideChunk ->
                val absolute = (startOffset + bytesInsideChunk).coerceAtMost(item.size)
                UploadStore.update(
                    applicationContext,
                    item.copy(
                        state = "UPLOADING",
                        uploadedBytes = absolute,
                        error = null,
                    ),
                )

                val now = System.currentTimeMillis()
                if (now - lastNotification > 350L) {
                    lastNotification = now
                    notifyCurrentStatus()
                }
            }

            val request = Request.Builder()
                .url(sessionUrl)
                .put(requestBody)
                .header("Content-Type", item.mimeType)
                .header(
                    "Content-Range",
                    "bytes $startOffset-${startOffset + length - 1}/${item.size}",
                )
                .build()

            client.newCall(request).execute().use { response ->
                if (response.code == 308) {
                    val range = response.header("Range")
                    val committed = range
                        ?.substringAfterLast('-')
                        ?.toLongOrNull()
                        ?.plus(1L)
                        ?: (startOffset + length)

                    offset = committed.coerceAtMost(item.size)
                    item = item.copy(uploadedBytes = offset, error = null)
                    UploadStore.update(applicationContext, item)
                    notifyCurrentStatus()
                    return@use
                }

                if (!response.isSuccessful) {
                    if (response.code == 404 || response.code == 410) {
                        item = item.copy(
                            sessionUrl = null,
                            uploadedBytes = 0L,
                            state = "QUEUED",
                        )
                        UploadStore.update(applicationContext, item)
                    }

                    error("Google Drive respondió HTTP ${response.code}.")
                }

                uploadedFile = JSONObject(response.body?.string().orEmpty())
                offset = item.size
            }
        }

        val file = uploadedFile ?: error("Google Drive no confirmó el archivo.")
        registerMedia(item, file, cookie)
        UploadStore.markDone(applicationContext, item.id)
        refreshAccount(item.accountId, cookie)
        notifyCurrentStatus()
    }

    private fun createNativeSession(item: QueueItem, cookie: String): JSONObject {
        val payload = JSONObject()
            .put("name", item.name)
            .put("size", item.size)
            .put("type", item.mimeType)

        val request = Request.Builder()
            .url("${AppConfig.BASE_URL}/api/google/upload/native-session")
            .post(
                payload.toString()
                    .toRequestBody("application/json; charset=utf-8".toMediaTypeOrNull()),
            )
            .header("Cookie", cookie)
            .build()

        client.newCall(request).execute().use { response ->
            if (response.code == 401) {
                error("La sesión venció. Abre HAVANA NICE CLOUD para iniciar sesión de nuevo.")
            }
            if (!response.isSuccessful) {
                error("No se pudo preparar la subida (HTTP ${response.code}).")
            }
            return JSONObject(response.body?.string().orEmpty())
        }
    }

    private fun registerMedia(item: QueueItem, file: JSONObject, cookie: String) {
        val payload = JSONObject()
            .put("remoteId", file.getString("id"))
            .put("accountId", item.accountId)
            .put("accountEmail", item.accountEmail)
            .put("name", file.optString("name", item.name))
            .put("size", file.optString("size", item.size.toString()).toLongOrNull() ?: item.size)
            .put("mimeType", file.optString("mimeType", item.mimeType))
            .put("eventName", item.folderName)
            .put("folderKey", item.folderKey)

        val request = Request.Builder()
            .url("${AppConfig.BASE_URL}/api/media/register")
            .post(
                payload.toString()
                    .toRequestBody("application/json; charset=utf-8".toMediaTypeOrNull()),
            )
            .header("Cookie", cookie)
            .build()

        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                error("El archivo llegó a Google Drive, pero no se pudo registrar en la app.")
            }
        }
    }

    private fun refreshAccount(accountId: String?, cookie: String) {
        if (accountId.isNullOrBlank()) return

        val payload = JSONObject().put("id", accountId)
        val request = Request.Builder()
            .url("${AppConfig.BASE_URL}/api/google/accounts/refresh")
            .post(
                payload.toString()
                    .toRequestBody("application/json; charset=utf-8".toMediaTypeOrNull()),
            )
            .header("Cookie", cookie)
            .build()

        runCatching {
            client.newCall(request).execute().close()
        }
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

        notificationManager.createNotificationChannel(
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

    private fun createForegroundInfo(): ForegroundInfo {
        val status = UploadStore.status(applicationContext)
        val notification = buildNotification(status)

        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(
                AppConfig.NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
            )
        } else {
            ForegroundInfo(AppConfig.NOTIFICATION_ID, notification)
        }
    }

    private fun notifyCurrentStatus(final: Boolean = false) {
        val status = UploadStore.status(applicationContext)
        notificationManager.notify(
            AppConfig.NOTIFICATION_ID,
            buildNotification(status, final),
        )
    }

    private fun buildNotification(
        status: JSONObject,
        final: Boolean = false,
    ): android.app.Notification {
        val intent = Intent(applicationContext, MainActivity::class.java)
        val pendingIntent = PendingIntent.getActivity(
            applicationContext,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val percent = status.optInt("percent", 0)
        val active = status.optBoolean("active", false)
        val text = status.optString("text").ifBlank {
            if (final) "Subida terminada" else "Preparando subida…"
        }

        return NotificationCompat.Builder(
            applicationContext,
            AppConfig.NOTIFICATION_CHANNEL_ID,
        )
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle("HAVANA NICE CLOUD")
            .setContentText(text)
            .setContentIntent(pendingIntent)
            .setOngoing(active)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setProgress(100, percent, !active && !final && percent == 0)
            .build()
    }
}
