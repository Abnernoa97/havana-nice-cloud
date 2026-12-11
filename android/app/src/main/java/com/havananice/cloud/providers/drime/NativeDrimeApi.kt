package com.havananice.cloud

import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/** Only authenticated HAVANA CLOUD endpoints; no Drime tokens or signed URLs in Android. */
internal class NativeDrimeApi(base: OkHttpClient, private val cookie: String) {
    private val client = base.newBuilder().callTimeout(180, TimeUnit.SECONDS)
        .retryOnConnectionFailure(false).followRedirects(false).build()
    private fun request(path: String) = Request.Builder()
        .url(AppConfig.BASE_URL + "/api/drime/upload/" + path)
        .header("Cookie", cookie).header("Origin", AppConfig.BASE_URL).header("Cache-Control", "no-store")
        .header("x-havana-native-drime", "1")

    private fun execute(request: Request): JSONObject =
        client.newCall(request).execute().use { response ->
            if (response.code == 401) throw UploadLoginRequired()
            if (!response.isSuccessful) throw java.io.IOException("Drime: confirmación pendiente (HTTP " + response.code + ").")
            JSONObject(response.body?.string().orEmpty())
        }

    fun enabled(): Boolean = runCatching {
        // Short, read-only preflight; no effect on existing sessions.
        val probe = client.newBuilder().callTimeout(3, TimeUnit.SECONDS).build()
        probe.newCall(request("capability").get().build()).execute().use {
            it.isSuccessful && JSONObject(it.body?.string().orEmpty()).optBoolean("nativeEnabled", false)
        }
    }.getOrDefault(false)

    fun requireRecoveryCapability() {
        val probe = client.newBuilder().callTimeout(12, TimeUnit.SECONDS).build()
        val available = try {
            probe.newCall(request("capability").get().build()).execute().use {
                if (it.code == 401) throw UploadLoginRequired()
                if (!it.isSuccessful) throw java.io.IOException("HTTP ${it.code}")
                JSONObject(it.body?.string().orEmpty()).optBoolean("nativeEnabled", false)
            }
        } catch (e: UploadLoginRequired) { throw e }
        catch (e: Exception) {
            throw java.io.IOException("Drime: recuperación pendiente; no se pudo comprobar el acceso nativo.", e)
        }
        if (!available) throw java.io.IOException("Drime: recuperación pendiente; la escritura nativa no está habilitada.")
    }

    fun directAdmission(item: QueueItem, recovery: Boolean): Boolean {
        val payload = JSONObject().put("id", item.id).put("name", item.name)
            .put("size", item.size).put("mime", item.mimeType)
            .put("folderKey", item.folderKey ?: JSONObject.NULL).put("eventName", item.folderName)
        // One read-only preflight, no extra capability request per batch.
        // An older server will not return the explicit primary contract.
        val result = try { post("recovery-check?direct=primary", payload) }
        catch (e: UploadLoginRequired) { throw e }
        catch (e: Exception) {
            throw java.io.IOException("Drime: recuperación pendiente; no se pudo comprobar la admisión directa.", e)
        }
        if (!result.optBoolean("primary", false))
            throw java.io.IOException("Drime: recuperación pendiente; servidor directo pendiente de actualización.")
        if (result.optBoolean("ready", false) && result.optString("reason") == "ready") return true
        val reason = result.optString("reason")
        if (!recovery && mayFallbackPrimary(reason)) return false
        throw java.io.IOException("Drime: recuperación pendiente; admisión directa no confirmada ($reason).")
    }

    companion object {
        internal fun mayFallbackPrimary(reason: String): Boolean =
            reason == "insufficient_space" || reason == "disabled"
    }

    fun requireRecoveryAdmission(item: QueueItem) {
        val payload = JSONObject().put("id", item.id).put("name", item.name)
            .put("size", item.size).put("mime", item.mimeType)
            .put("folderKey", item.folderKey ?: JSONObject.NULL).put("eventName", item.folderName)
        val result = try { post("recovery-check", payload) }
        catch (e: UploadLoginRequired) { throw e }
        catch (e: Exception) {
            throw java.io.IOException("Drime: recuperación pendiente; no se pudo comprobar la capacidad.", e)
        }
        if (result.optBoolean("ready", false)) return
        val reason = when (result.optString("reason")) {
            "insufficient_space" -> "no hay espacio disponible después de las reservas"
            "quota_unverified" -> "Drime no confirmó la capacidad actual"
            "folder_missing" -> "la carpeta de destino no existe"
            "native_limit_or_disabled", "disabled" -> "el límite nativo o la escritura impiden la admisión"
            "existing_journal" -> "ya existe una sesión que requiere reconciliación"
            "invalid_file" -> "el archivo no cumple las condiciones de admisión"
            else -> "el servidor no confirmó la admisión"
        }
        throw java.io.IOException("Drime: recuperación pendiente; $reason.")
    }

    fun post(path: String, payload: JSONObject, preferDrime: Boolean = false): JSONObject =
        execute(request(path).apply {
            if (preferDrime) header("x-havana-drime-recovery", "1")
            // New native callers use legacy begin only for durable old sessions.
            if (path == "begin") header("x-havana-drime-resume-only", "1")
        }.post(payload.toString().toRequestBody("application/json".toMediaTypeOrNull())).build())

    fun part(id: String, number: Int, hash: String, bytes: ByteArray): JSONObject {
        val body = object : RequestBody() {
            override fun contentType() = "application/octet-stream".toMediaTypeOrNull()
            override fun contentLength() = bytes.size.toLong()
            override fun isOneShot() = true
            override fun writeTo(sink: okio.BufferedSink) { sink.write(bytes) }
        }
        return execute(request("part").header("x-drime-upload-id", id)
            .header("x-drime-part", number.toString()).header("x-drime-sha256", hash)
            .post(body).build())
    }
}
