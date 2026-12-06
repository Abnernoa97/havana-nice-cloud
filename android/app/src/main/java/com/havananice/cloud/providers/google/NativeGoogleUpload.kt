package com.havananice.cloud

import android.content.Context
import android.net.Uri
import android.os.SystemClock
import kotlinx.coroutines.CancellationException
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.IOException

/** Google-only resumable transfer. UploadWorker owns provider admission, queue and WorkManager lifecycle. */
internal class NativeGoogleUpload(
    private val applicationContext: Context,
    private val google: GoogleDriveUploadApi,
    private val chunkClient: OkHttpClient,
) {
    fun upload(original: QueueItem, cookie: String, notifyProgress: () -> Unit,
               notifyCurrentStatus: () -> Unit, isStopped: () -> Boolean,
               onRegistered: (String?, Long) -> Unit) {
        var item = original
        // If Google already confirmed the physical file in a previous attempt,
        // never upload it again. Registration is idempotent on the server.
        if (!item.remoteId.isNullOrBlank()) {
            google.registerMedia(item, cookie)
            UploadStore.markDone(applicationContext, item.id)
            onRegistered(item.accountId, item.remoteSize ?: item.size)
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
            val status = google.queryResumeStatus(item, sessionUrl)

            if (status.completedFile != null) {
                item = persistCompletedFile(item, status.completedFile)
                google.registerMedia(item, cookie)
                UploadStore.markDone(applicationContext, item.id)
                onRegistered(item.accountId, item.remoteSize ?: item.size)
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
        val chunkCeiling = UploadTransferPolicy.googleChunkCeiling(item.category, item.mimeType, item.size)
        var chunkSize = UploadTransferPolicy.initialChunkSize(item.retryCount)
        var offset = item.uploadedBytes.coerceIn(0L, item.size)
        var uploadedFile: JSONObject? = null
        var consecutiveChunkFailures = 0

        while (offset < item.size) {
            if (isStopped()) throw CancellationException("Subida interrumpida.")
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
                        chunkSize, SystemClock.elapsedRealtime() - startedAt, committed - startOffset, length, chunkCeiling,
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
                if (isStopped()) throw CancellationException("Subida interrumpida.")
                if (generateSequence<Throwable>(error) { it.cause }.any { it is UploadSourceUnavailable }) throw error
                consecutiveChunkFailures += 1
                if (consecutiveChunkFailures > 3) throw error
                // Never replay uncertain bytes. Ask Drive for its committed offset first.
                // If the probe itself fails, the unchanged durable session is requeued.
                item = item.copy(error = "Reconectando con Google Drive…")
                check(UploadStore.update(applicationContext, item))
                notifyCurrentStatus()
                val status = google.queryResumeStatus(item, sessionUrl)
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
            val status = google.queryResumeStatus(item, sessionUrl)
            status.completedFile ?: error("Google Drive no confirmó el archivo.")
        }

        // Persist Google's physical file id BEFORE catalog registration. If the
        // network dies on the next line, WorkManager retries registration only.
        item = persistCompletedFile(item, file)
        google.registerMedia(item, cookie)
        UploadStore.markDone(applicationContext, item.id)
        onRegistered(item.accountId, item.remoteSize ?: item.size)
        notifyCurrentStatus()
    }

    private fun attachNewSession(item: QueueItem, cookie: String): QueueItem {
        val session = google.createNativeSession(item, cookie)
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
}
