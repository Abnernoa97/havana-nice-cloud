package com.havananice.cloud

import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.webkit.CookieManager
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit
import java.io.IOException
import java.io.InterruptedIOException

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
        .callTimeout(20, TimeUnit.MINUTES)
        .retryOnConnectionFailure(true)
        .followRedirects(false)
        .build()

    private val chunkClient = client.newBuilder()
        .callTimeout(3, TimeUnit.MINUTES)
        .retryOnConnectionFailure(false)
        .build()

    private val statusClient = client.newBuilder()
        .callTimeout(45, TimeUnit.SECONDS)
        .retryOnConnectionFailure(false)
        .build()

    private var lastProgressNotification = 0L

    private data class ResumeStatus(
        val completedFile: JSONObject? = null,
        val committedBytes: Long = 0L,
        val expired: Boolean = false,
    )

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        UploadNotificationGuard.createChannel(applicationContext)
        setForeground(createForegroundInfo())

        val attempted = mutableSetOf<String>()
        var consecutiveFailures = 0
        while (!isStopped) {
            val next = UploadStore.pending(applicationContext)
                .firstOrNull { it.id !in attempted } ?: break
            attempted += next.id
            try {
                uploadItem(next)
                UploadStore.clearInFlight(next.id)
                consecutiveFailures = 0
            } catch (error: CancellationException) {
                UploadStore.clearInFlight(next.id)
                throw error
            } catch (error: Exception) {
                UploadStore.clearInFlight(next.id)
                if (isStopped) return@withContext Result.retry()
                // Read the current stored state, not the stale snapshot before upload.
                val saved = UploadStore.pending(applicationContext).firstOrNull { it.id == next.id }
                if (saved != null) {
                    val permanent = generateSequence<Throwable>(error) { it.cause }
                        .any { it is UploadSourceUnavailable || it is UploadTargetUnavailable }
                    val skip = permanent && saved.remoteId.isNullOrBlank() && !saved.finalChunkUncertain
                    UploadStore.update(applicationContext, saved.copy(
                        state = if (skip) "SKIPPED" else "QUEUED",
                        error = if (generateSequence<Throwable>(error) { it.cause }.any { it is InterruptedIOException }) {
                            "Conexión lenta. La subida se reanudará automáticamente."
                        } else error.message ?: "La subida se interrumpió.",
                        retryCount = (saved.retryCount + 1).coerceAtMost(1_000_000),
                    ))
                    consecutiveFailures = if (skip) 0 else consecutiveFailures + 1
                }
                notifyCurrentStatus()
                if (error is UploadLoginRequired || consecutiveFailures >= 3) break
            }
        }
        val drained = UploadStore.pending(applicationContext).isEmpty()
        notifyCurrentStatus(final = drained)
        if (drained) Result.success() else Result.retry()
    }

    private class UploadTargetUnavailable : Exception("La carpeta de destino fue eliminada.")
    private class UploadLoginRequired : Exception("Abre HAVANA NICE CLOUD e inicia sesión para continuar.")

    private fun uploadItem(original: QueueItem) {
        val cookie = CookieManager.getInstance().getCookie(AppConfig.BASE_URL)
            ?: throw UploadLoginRequired()

        var item = original.copy(state = "UPLOADING", error = null)
        if (!UploadStore.update(applicationContext, item)) return
        notifyCurrentStatus()

        // If Google already confirmed the physical file in a previous attempt,
        // never upload it again. Registration is idempotent on the server.
        if (!item.remoteId.isNullOrBlank()) {
            registerMedia(item, cookie)
            UploadStore.markDone(applicationContext, item.id)
            refreshAccount(item.accountId, cookie)
            notifyCurrentStatus()
            return
        }

        val hadExistingSession = !item.sessionUrl.isNullOrBlank()

        if (item.sessionUrl.isNullOrBlank() || item.accountId.isNullOrBlank()) {
            item = attachNewSession(item, cookie)
        }

        var sessionUrl = item.sessionUrl ?: error("Sesión de subida no disponible.")

        // After a worker/process restart, ask Google how many bytes it actually has.
        // This closes the tiny window where the final upload succeeded but the app
        // had not yet persisted the returned file id.
        if (hadExistingSession) {
            val status = queryResumeStatus(item, sessionUrl)

            if (status.completedFile != null) {
                item = persistCompletedFile(item, status.completedFile)
                registerMedia(item, cookie)
                UploadStore.markDone(applicationContext, item.id)
                refreshAccount(item.accountId, cookie)
                notifyCurrentStatus()
                return
            }

            if (status.expired) {
                if (!NativeAudioPolicy.canRestartExpiredSession(item.category, item.finalChunkUncertain)) {
                    error("Falta confirmar el último bloque en Google Drive. No se repetirá el archivo automáticamente.")
                }
                item = item.copy(
                    sessionUrl = null,
                    nativeUploadKey = null,
                    accountId = null,
                    accountEmail = null,
                    accountDisplayName = null,
                    uploadedBytes = 0L,
                    state = "UPLOADING",
                    error = null,
                )
                UploadStore.update(applicationContext, item)
                item = attachNewSession(item, cookie)
                sessionUrl = item.sessionUrl ?: error("Sesión de subida no disponible.")
            } else if (status.committedBytes != item.uploadedBytes ||
                (item.finalChunkUncertain && status.committedBytes < item.size)) {
                item = item.copy(
                    uploadedBytes = status.committedBytes.coerceIn(0L, item.size),
                    finalChunkUncertain = item.finalChunkUncertain && status.committedBytes >= item.size,
                    error = null,
                )
                UploadStore.update(applicationContext, item)
            }
        }

        val uri = Uri.parse(item.uri)
        var chunkSize = UploadTransferPolicy.initialChunkSize(item.retryCount)
        var offset = item.uploadedBytes.coerceIn(0L, item.size)
        var uploadedFile: JSONObject? = null
        var consecutiveChunkFailures = 0

        while (offset < item.size) {
            if (isStopped) throw CancellationException("Subida interrumpida.")
            val length = UploadTransferPolicy.nextLength(chunkSize, item.size - offset)
            val startOffset = offset
            val startedAt = SystemClock.elapsedRealtime()
            // Persist uncertainty before the final network write. An expired
            // session after this point is not permission to create another file.
            if (startOffset + length == item.size && !item.finalChunkUncertain) {
                item = item.copy(finalChunkUncertain = true)
                check(UploadStore.update(applicationContext, item)) { "No se pudo guardar el estado del último bloque." }
            }

            val requestBody = UriChunkRequestBody(
                context = applicationContext,
                uri = uri,
                offset = startOffset,
                length = length,
                mediaType = item.mimeType.toMediaTypeOrNull(),
            ) { bytesInsideChunk ->
                val absolute = (startOffset + bytesInsideChunk).coerceAtMost(item.size)
                UploadStore.reportInFlight(item.id, absolute)

                notifyProgress()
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

            try {
                chunkClient.newCall(request).execute().use { response ->
                if (response.code == 308) {
                    val range = response.header("Range")
                    val committed = range
                        ?.substringAfterLast('-')
                        ?.toLongOrNull()
                        ?.plus(1L)
                        ?: 0L
                    val replacementSession = response.header("Location")
                        ?.takeIf { it.isNotBlank() }

                    UploadStore.clearInFlight(item.id)
                    if (committed <= startOffset || committed > startOffset + length) throw IOException("Google Drive no confirmó el avance esperado.")
                    offset = committed.coerceIn(0L, item.size)
                    if (replacementSession != null) {
                        sessionUrl = replacementSession
                    }
                    item = item.copy(
                        sessionUrl = sessionUrl,
                        uploadedBytes = offset,
                        finalChunkUncertain = item.finalChunkUncertain && offset >= item.size,
                        error = null,
                    )
                    check(UploadStore.update(applicationContext, item)) { "No se pudo guardar el avance confirmado." }
                    consecutiveChunkFailures = 0
                    chunkSize = UploadTransferPolicy.afterAcknowledgement(
                        chunkSize, SystemClock.elapsedRealtime() - startedAt, committed - startOffset, length,
                    )
                    notifyProgress()
                    return@use
                }

                if (!response.isSuccessful) {
                    if (UploadTransferPolicy.retryableHttp(response.code)) throw IOException("Google Drive respondió HTTP ${response.code}.")
                    if ((response.code == 404 || response.code == 410) &&
                        NativeAudioPolicy.canRestartExpiredSession(item.category, item.finalChunkUncertain)) {
                        item = item.copy(
                            sessionUrl = null,
                            nativeUploadKey = null,
                            accountId = null,
                            accountEmail = null,
                            accountDisplayName = null,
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
            } catch (error: IOException) {
                UploadStore.clearInFlight(item.id)
                if (isStopped) throw CancellationException("Subida interrumpida.")
                if (generateSequence<Throwable>(error) { it.cause }.any { it is UploadSourceUnavailable }) throw error
                consecutiveChunkFailures += 1
                if (consecutiveChunkFailures > 3) throw error
                // Never replay uncertain bytes. Ask Drive for its committed offset first.
                // If the probe itself fails, the unchanged durable session is requeued.
                item = item.copy(error = "Reconectando con Google Drive…")
                check(UploadStore.update(applicationContext, item))
                notifyCurrentStatus()
                val status = queryResumeStatus(item, sessionUrl)
                if (status.expired) throw IOException("Sesión pendiente de recuperar.", error)
                if (status.completedFile != null) {
                    uploadedFile = status.completedFile
                    offset = item.size
                    break
                }
                if (status.committedBytes < startOffset || status.committedBytes > startOffset + length) {
                    throw IOException("Google Drive devolvió un avance incompatible.", error)
                }
                offset = status.committedBytes
                item = item.copy(uploadedBytes = offset,
                    finalChunkUncertain = item.finalChunkUncertain && offset >= item.size, error = null)
                check(UploadStore.update(applicationContext, item))
                if (offset > startOffset) consecutiveChunkFailures = 0
                chunkSize = UploadTransferPolicy.afterFailure(chunkSize)
                notifyCurrentStatus()
                if (offset == startOffset) SystemClock.sleep(1000L * consecutiveChunkFailures)
            }
        }

        val file = uploadedFile ?: run {
            // A completed byte count without metadata can happen if Android was
            // interrupted exactly after Google committed the final chunk.
            val status = queryResumeStatus(item, sessionUrl)
            status.completedFile ?: error("Google Drive no confirmó el archivo.")
        }

        // Persist Google's physical file id BEFORE catalog registration. If the
        // network dies on the next line, WorkManager retries registration only.
        item = persistCompletedFile(item, file)
        registerMedia(item, cookie)
        UploadStore.markDone(applicationContext, item.id)
        refreshAccount(item.accountId, cookie)
        notifyCurrentStatus()
    }

    private fun attachNewSession(item: QueueItem, cookie: String): QueueItem {
        val session = createNativeSession(item, cookie)
        val updated = item.copy(
            sessionUrl = session.getString("sessionUrl"),
            nativeUploadKey = if (item.category == "audio") session.getString("uploadKey") else null,
            accountId = session.getJSONObject("account").getString("id"),
            accountEmail = session.getJSONObject("account").getString("email"),
            accountDisplayName = session.getJSONObject("account").optString("displayName"),
            uploadedBytes = 0L,
            error = null,
        )
        check(UploadStore.update(applicationContext, updated)) { "No se pudo guardar la sesión de subida." }
        return updated
    }

    private fun queryResumeStatus(item: QueueItem, sessionUrl: String): ResumeStatus {
        val request = Request.Builder()
            .url(sessionUrl)
            .put(ByteArray(0).toRequestBody(item.mimeType.toMediaTypeOrNull()))
            .header("Content-Length", "0")
            .header("Content-Range", "bytes */${item.size}")
            .build()

        statusClient.newCall(request).execute().use { response ->
            if (response.code == 404 || response.code == 410) {
                return ResumeStatus(expired = true)
            }

            if (response.code == 308) {
                val committed = response.header("Range")
                    ?.substringAfterLast('-')
                    ?.toLongOrNull()
                    ?.plus(1L)
                    ?: 0L
                return ResumeStatus(committedBytes = committed.coerceIn(0L, item.size))
            }

            if (response.isSuccessful) {
                val body = response.body?.string().orEmpty()
                if (body.isNotBlank()) {
                    return ResumeStatus(
                        completedFile = JSONObject(body),
                        committedBytes = item.size,
                    )
                }
            }

            error("No se pudo verificar el estado de la subida (HTTP ${response.code}).")
        }
    }

    private fun persistCompletedFile(item: QueueItem, file: JSONObject): QueueItem {
        val remoteId = file.optString("id").takeIf { it.isNotBlank() }
            ?: error("Google Drive no devolvió el identificador del archivo.")

        val completed = item.copy(
            uploadedBytes = item.size,
            remoteId = remoteId,
            finalChunkUncertain = false,
            remoteName = file.optString("name", item.name),
            remoteSize = file.optString("size", item.size.toString()).toLongOrNull() ?: item.size,
            remoteMimeType = file.optString("mimeType", item.mimeType),
            error = null,
        )

        check(UploadStore.update(applicationContext, completed)) { "No se pudo guardar el archivo confirmado." }
        return completed
    }

    private fun createNativeSession(item: QueueItem, cookie: String): JSONObject {
        val payload = JSONObject()
            .put("name", item.name)
            .put("size", item.size)
            .put("type", item.mimeType)
            .put("folderKey", item.folderKey)
        if (item.category == "audio") payload.put("nativeDirect", true)
        val endpoint = if (item.category == "audio") "/api/audio/upload/session" else "/api/google/upload/native-session"

        val request = Request.Builder()
            .url("${AppConfig.BASE_URL}$endpoint")
            .post(
                payload.toString()
                    .toRequestBody("application/json; charset=utf-8".toMediaTypeOrNull()),
            )
            .header("Cookie", cookie)
            .build()

        client.newCall(request).execute().use { response ->
            if (response.code == 401) {
                throw UploadLoginRequired()
            }
            if (response.code == 409 && response.body?.string()?.let { runCatching { JSONObject(it).optString("error") }.getOrNull() } == "folder_not_found") {
                throw UploadTargetUnavailable()
            }
            if (item.category == "audio" && response.code == 400 && response.body?.string()?.let { runCatching { JSONObject(it).optString("error") }.getOrNull() } == "audio_folder_not_found") {
                throw UploadTargetUnavailable()
            }
            if (!response.isSuccessful) {
                error("No se pudo preparar la subida (HTTP ${response.code}).")
            }
            return JSONObject(response.body?.string().orEmpty())
        }
    }

    private fun registerMedia(item: QueueItem, cookie: String) {
        val remoteId = item.remoteId
            ?: error("El archivo físico todavía no tiene identificador confirmado.")

        val payload = if (item.category == "audio") JSONObject()
            .put("uploadKey", item.nativeUploadKey ?: error("Falta la sesión de AUDIO."))
            .put("remoteId", remoteId)
        else JSONObject()
            .put("remoteId", remoteId)
            .put("accountId", item.accountId)
            .put("accountEmail", item.accountEmail)
            .put("name", item.remoteName ?: item.name)
            .put("size", item.remoteSize ?: item.size)
            .put("mimeType", item.remoteMimeType ?: item.mimeType)
            .put("eventName", item.folderName)
            .put("folderKey", item.folderKey)

        val endpoint = if (item.category == "audio") "/api/audio/upload/native-register" else "/api/media/register"
        val request = Request.Builder()
            .url("${AppConfig.BASE_URL}$endpoint")
            .post(
                payload.toString()
                    .toRequestBody("application/json; charset=utf-8".toMediaTypeOrNull()),
            )
            .header("Cookie", cookie)
            .build()

        client.newCall(request).execute().use { response ->
            if (response.code == 401) throw UploadLoginRequired()
            if (!response.isSuccessful) {
                error("El archivo ya está guardado; falta registrarlo en HAVANA NICE CLOUD. Se reintentará.")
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

    private fun createForegroundInfo(): ForegroundInfo {
        val status = UploadStore.status(applicationContext)
        val notification = UploadNotificationGuard.buildNotification(applicationContext, status)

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

    private fun notifyProgress() {
        val now = SystemClock.elapsedRealtime()
        if (now - lastProgressNotification < 500L) return
        lastProgressNotification = now
        notifyCurrentStatus()
    }

    private fun notifyCurrentStatus(final: Boolean = false) {
        val status = UploadStore.status(applicationContext)
        notificationManager.notify(
            AppConfig.NOTIFICATION_ID,
            UploadNotificationGuard.buildNotification(applicationContext, status, final),
        )
    }

}
