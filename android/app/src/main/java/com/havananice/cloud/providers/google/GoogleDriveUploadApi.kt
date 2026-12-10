package com.havananice.cloud

import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

/** Existing Google Drive HTTP transport, including separate AUDIO registration.
 * No queue writes, provider selection or file deletion here. */
internal class GoogleDriveUploadApi(
    private val client: OkHttpClient,
    private val statusClient: OkHttpClient,
) {
    data class ResumeStatus(
        val completedFile: JSONObject? = null,
        val committedBytes: Long = 0L,
        val expired: Boolean = false,
    )

    fun queryResumeStatus(item: QueueItem, sessionUrl: String): ResumeStatus {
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

    fun createNativeSession(item: QueueItem, cookie: String): JSONObject {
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
            // Only the application's explicit capacity rejection proves no
            // resumable Google session was admitted. A generic 413 does not.
            if (response.code == 413 && item.category == "gallery" &&
                response.body?.string()?.let { runCatching { JSONObject(it).optString("error") }.getOrNull() } ==
                "no_google_account_has_enough_space") {
                throw GoogleUploadCapacityUnavailable()
            }
            if (!response.isSuccessful) {
                error("No se pudo preparar la subida (HTTP ${response.code}).")
            }
            return JSONObject(response.body?.string().orEmpty())
        }
    }

    fun registerMedia(item: QueueItem, cookie: String) {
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

    fun refreshAccount(accountId: String?, cookie: String) {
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
            statusClient.newCall(request).execute().close()
        }
    }
}
