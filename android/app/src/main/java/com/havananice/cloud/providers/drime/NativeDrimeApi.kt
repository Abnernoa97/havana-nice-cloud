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

    fun post(path: String, payload: JSONObject): JSONObject =
        execute(request(path).post(payload.toString().toRequestBody("application/json".toMediaTypeOrNull())).build())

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
