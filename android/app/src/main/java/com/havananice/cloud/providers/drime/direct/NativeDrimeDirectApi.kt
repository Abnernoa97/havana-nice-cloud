package com.havananice.cloud

import okhttp3.Authenticator
import okhttp3.CookieJar
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit

/** Native control plane only: authenticated metadata, never the file bytes.
 * The proof is an independently persisted random per-upload secret.
 * A dedicated client prevents cookies or proof from reaching the R2 host.
 */
internal class NativeDrimeDirectApi(private val cookie: String, private val proof: String,
    private val id: String, private val sourceHash: String, private val geometry: NativeDrimeDirectGeometry,
    private val clock: () -> Long = System::currentTimeMillis) : NativeDrimeDirectControl {
    init {
        require(UUID.fromString(id).toString() == id && Regex("[a-f0-9]{64}").matches(proof) &&
            Regex("[a-f0-9]{64}").matches(sourceHash))
    }
    private val client get() = sharedClient
    private var identity: Triple<String,String,String>? = null
    private fun pending(): Nothing = throw IOException("Drime: recuperación pendiente de confirmación remota.")
    private fun requireStatus(result: JSONObject, expected: String) {
        val status = result.optString("status")
        if (status == expected) return
        val phase = if (status == "pending") result.optString("phase") else status
        if (phase == "list_incomplete" || phase == "list_unavailable") {
            val message = if (phase == "list_incomplete") "Drime: verificando los bloques guardados; el servidor devolvió una lista incompleta."
                else "Drime: verificando los bloques guardados; consulta temporalmente no disponible."
            // Only an explicit incomplete pre-completion list permits a fast
            // finish recheck. No retry on a lost completion reply or generic HTTP.
            if (expected == "reconciled" || (expected == "catalogued" && status == "pending" && phase == "list_incomplete"))
                throw DirectReadRetry(message)
            throw IOException(message)
        }
        val message = recoveryMessage(phase)
        if (message == "Drime: recuperación pendiente de confirmación remota.") {
            val operation = when (expected) {
                "ready" -> "inicio de sesión"
                "reconciled" -> "verificación de bloques"
                "issued" -> "autorización de bloques"
                "catalogued" -> "confirmación final"
                else -> "control remoto"
            }
            throw IOException("Drime: recuperación pendiente; $operation sin confirmar.")
        }
        throw IOException(message)
    }
    private fun request(path: String) = Request.Builder().url(AppConfig.BASE_URL + "/api/drime/upload/" + path)
        .header("Cookie", cookie).header("Origin", AppConfig.BASE_URL).header("Cache-Control", "no-store")
        .header("x-havana-native-drime", "1")
    private class DirectHttpFailure(val code: Int) : IOException()
    private fun execute(req: Request, action: String): JSONObject {
        try {
            return client.newCall(req).execute().use { r ->
                if (r.code == 401) throw UploadLoginRequired()
                if (!r.isSuccessful) throw DirectHttpFailure(r.code)
                val source = r.body?.source() ?: pending()
                if (source.request(2L * 1024 * 1024 + 1)) pending()
                JSONObject(source.readUtf8())
            }
        } catch (e: UploadLoginRequired) { throw e }
        catch (e: DirectHttpFailure) {
            val message = "Drime: recuperación pendiente; ${operationLabel(action)} (HTTP ${e.code})."
            if (action == "reconcile" && e.code in setOf(408, 502, 503, 504)) throw DirectReadRetry(message)
            throw IOException(message)
        }
        catch (e: IOException) {
            val message = "Drime: recuperación pendiente; ${operationLabel(action)} sin respuesta válida."
            if (action == "reconcile" && (e is java.net.SocketTimeoutException || e is java.net.ConnectException ||
                    e is java.net.UnknownHostException || e is java.net.SocketException)) throw DirectReadRetry(message)
            throw IOException(message)
        }
        catch (_: Exception) { throw IOException("Drime: recuperación pendiente; ${operationLabel(action)} sin respuesta válida.") }
    }
    private fun operationLabel(action: String): String = when (action) {
        "begin" -> "inicio de sesión"
        "reconcile" -> "verificación de bloques"
        "issue", "renew" -> "autorización de bloques"
        "finish" -> "confirmación final"
        else -> "control remoto"
    }
    private fun post(action: String, fields: JSONObject = JSONObject()): JSONObject {
        fields.put("id", id).put("action", action)
        return NativeDrimeUploadTiming.measure(action) {
            execute(request("direct-v2").header("x-hn-direct-proof", proof)
                .post(fields.toString().toRequestBody("application/json".toMediaType())).build(), action)
        }
    }
    fun begin(item: QueueItem): Boolean {
        require(item.id == id && item.size == geometry.size)
        val result = post("begin", JSONObject().put("name", item.name).put("size", item.size)
            .put("mime", item.mimeType).put("sha256", sourceHash).put("partBytes", geometry.partBytes)
            .put("folderKey", item.folderKey ?: JSONObject.NULL).put("eventName", item.folderName))
        requireStatus(result, "ready")
        return result.opt("freshEmptySession") == true
    }
    private fun objects(a: JSONArray): List<JSONObject> = (0 until a.length()).map { a.getJSONObject(it) }
    private fun ints(a: JSONArray?): List<Int> = if (a == null) emptyList() else (0 until a.length()).map { a.getInt(it) }
    override fun reconcile(receipts: List<NativeDrimeDirectProvisional>): DirectRemoteSnapshot = reconcile(receipts, emptyList())
    override fun reconcile(receipts: List<NativeDrimeDirectProvisional>, intents: List<Int>): DirectRemoteSnapshot {
        require(receipts.size <= 2)
        val body = JSONArray()
        // Earlier inactive candidate records did not include an attempt;
        // recover those via exact remote listing rather than invent one.
        receipts.filter { it.attempt != null }.forEach { r ->
            body.put(JSONObject().put("part", r.part).put("size", r.size).put("etag", r.etag)
                .put("sha256", r.sha256).put("attempt", r.attempt))
        }
        require(intents.size + receipts.size <= 2)
        val result = post("reconcile", JSONObject().put("receipts", body).put("intents", JSONArray(intents)))
        requireStatus(result, "reconciled")
        try {
            val s = result.getJSONObject("snapshot")
            val confirmed = objects(s.getJSONArray("confirmed")).map { r ->
                DirectRemotePart(r.getInt("part"), r.getLong("size"), r.getString("etag"),
                    if (r.isNull("sha256")) null else r.getString("sha256"))
            }
            val renew = s.optJSONArray("renewable")?.let(::objects)?.map { r ->
                DirectRenewablePart(r.getInt("part"), r.getString("attempt"), r.getLong("notBefore"), r.getInt("remaining"))
            } ?: emptyList()
            return DirectRemoteSnapshot(s.getString("id"), s.getString("sourceHash"), s.getLong("size"),
                s.getLong("partBytes"), ints(s.getJSONArray("held")), confirmed, s.getString("stage"),
                ints(s.optJSONArray("released")), renew)
        } catch (_: Exception) { pending() }
    }
    private fun grants(result: JSONObject, parts: List<Int>): List<NativeDrimeDirectGrant> {
        requireStatus(result, "issued")
        try {
            val w = result.getJSONObject("window")
            require(w.getInt("version") == 2 && w.getString("id") == id && w.getLong("partBytes") == geometry.partBytes)
            val key = w.getString("key"); val uploadId = w.getString("uploadId"); val scope = w.getString("scope")
            val attempt = w.getString("attempt")
            require(UUID.fromString(attempt).toString() == attempt && scope == APPROVED_SCOPE)
            val pinned = Triple(key, uploadId, scope)
            require(identity == null || identity == pinned)
            val list = objects(w.getJSONArray("grants"))
            require(list.size == parts.size && list.map { it.getInt("partNumber") }.toSet() == parts.toSet())
            val grants = list.map { g ->
                val part = g.getInt("partNumber")
                require(g.getLong("expectedBytes") == geometry.length(part))
                NativeDrimeDirectGrant.verify(g.getString("url"), key, uploadId, part, geometry, scope, clock(), attempt)
            }
            identity = pinned
            return grants
        } catch (_: Exception) { pending() }
    }
    override fun issue(parts: List<Int>): List<NativeDrimeDirectGrant> =
        grants(post("issue", JSONObject().put("numbers", JSONArray(parts))), parts)
    override fun renew(part: Int, expectedHash: String): NativeDrimeDirectGrant =
        grants(post("renew", JSONObject().put("part", part).put("expectedHash", expectedHash)), listOf(part)).single()
    override fun finish(): DirectFinalReceipt {
        val result = post("finish")
        requireStatus(result, "catalogued")
        try {
            val r = result.getJSONObject("receipt")
            return DirectFinalReceipt(r.getString("id"), r.getLong("size"), r.getString("sha256"), r.getString("remoteId"),
                r.getBoolean("privateEntry"), r.getBoolean("exactObject"), r.getBoolean("verified"), r.getBoolean("catalogued"))
        } catch (_: Exception) { pending() }
    }
    companion object {
        // Optional derivative after DONE; original confirmation never depends
        // on the JPEG request, and the separate body is bounded at both ends.
        fun tryThumbnail(context: android.content.Context, item: QueueItem, cookie: String, allowDisplay: Boolean = false): String {
            if (!item.drimeDirectV2 || item.remoteId.isNullOrBlank() || item.drimeSha256.isNullOrBlank()) return "rejected"
            return runCatching {
                var thumbnailStatus = "pending"
                val owner = DirectUploadProof(java.io.File(context.noBackupFilesDir, "drime-direct-owners"), item.id).readOrCreate(false)
                fun send(bytes: ByteArray, kind: String): Boolean = NativeDrimeUploadTiming.measure("sidecarRpc") {
                    if (!NativeDrimeDerivativeRecoveryWorker.arm(context, item.id, kind)) return@measure false
                    val request = Request.Builder().url(AppConfig.BASE_URL + "/api/drime/upload/direct-v2")
                        .header("Cookie", cookie).header("Origin", AppConfig.BASE_URL)
                        .header("x-havana-native-drime", "1").header("x-hn-direct-proof", owner)
                        .header("x-hn-direct-id", item.id).header("x-hn-derivative", kind).header("Cache-Control", "no-store")
                        .post(bytes.toRequestBody("image/jpeg".toMediaType())).build()
                    val call = sharedClient.newCall(request)
                    // The bounded JPEG is independent of original transfers; a slow
                    // connection must still have time to deliver and verify it.
                    call.timeout().timeout(90, TimeUnit.SECONDS)
                    call.execute().use { r ->
                        val source = r.body?.source() ?: return@use false
                        if (!r.isSuccessful || source.request(4097)) return@use false
                        val reply = JSONObject(source.readUtf8())
                        if (kind == "thumbnail") thumbnailStatus = reply.optString("status", "pending")
                        if (reply.optString("status") in setOf("attached", "already", "rejected"))
                            NativeDrimeDerivativeRecoveryWorker.disarm(context, item.id, kind)
                        reply.optBoolean("displayEnabled", false)
                    }
                }
                val photo = item.mimeType.startsWith("image/")
                val thumb = NativeDrimeUploadTiming.measure("sidecarEncode") {
                    if (photo) NativeDrimeThumbnail.createDirectPhoto(context, item, false)
                    else NativeDrimeThumbnail.create(context, item, preferRepresentativeFrame = true)?.let { android.util.Base64.decode(it, android.util.Base64.NO_WRAP) }
                }
                if (thumb != null && thumb.size in 4..NativeDrimePolicy.MAX_THUMB_BYTES) {
                    val hdEnabled = send(thumb, "thumbnail")
                    if (allowDisplay && photo && hdEnabled) {
                        val hd = NativeDrimeUploadTiming.measure("sidecarEncode") { NativeDrimeThumbnail.createDirectPhoto(context, item, true) }
                        if (hd != null && hd.size in 12..1024*1024) send(hd, "display")
                    }
                    thumbnailStatus
                } else "unavailable"
            }.getOrDefault("pending")
        }
        internal fun recoverDerivative(context: android.content.Context, id: String, kind: String, cookie: String): String {
            if (!NativeDrimeDerivativeRecoveryWorker.valid(id, kind)) return "rejected"
            return runCatching {
                val owner = DirectUploadProof(java.io.File(context.noBackupFilesDir, "drime-direct-owners"), id).readOrCreate(false)
                val body = JSONObject().put("id", id).put("action", "recover-$kind")
                val request = Request.Builder().url(AppConfig.BASE_URL + "/api/drime/upload/direct-v2")
                    .header("Cookie", cookie).header("Origin", AppConfig.BASE_URL)
                    .header("x-havana-native-drime", "1").header("x-hn-direct-proof", owner)
                    .header("Cache-Control", "no-store")
                    .post(body.toString().toRequestBody("application/json".toMediaType())).build()
                sharedClient.newCall(request).execute().use { r ->
                    val source = r.body?.source() ?: return@use "pending"
                    if (!r.isSuccessful || source.request(4097)) return@use "pending"
                    when (val status = JSONObject(source.readUtf8()).optString("status")) {
                        "attached", "already", "rejected" -> status
                        else -> "pending"
                    }
                }
            }.getOrDefault("pending")
        }
        // Fixed vocabulary only; no provider errors or credentials in the UI.
        internal fun recoveryMessage(status: String): String = when (status) {
            "creating", "creation_pending" -> "Drime: recuperación pendiente; falta confirmar la creación de la sesión."
            "completing", "completion_unconfirmed" -> "Drime: recuperación pendiente; el proveedor no ha confirmado el cierre del archivo."
            "registering" -> "Drime: recuperación pendiente; falta confirmar el registro remoto."
            "remote_saved" -> "Drime: recuperación pendiente; verificando la integridad del archivo."
            "verified" -> "Drime: recuperación pendiente; falta registrar el archivo en HAVANA CLOUD."
            "conflict" -> "Drime: recuperación pendiente; los recibos remotos no coinciden. No se reenviará el archivo."
            "incomplete" -> "Drime: recuperación pendiente; faltan bloques confirmados."
            "disabled" -> "Drime: recuperación pendiente; el motor directo no está disponible."
            "insufficient_space" -> "Drime: recuperación pendiente; no hay espacio después de las reservas."
            "quota_unverified" -> "Drime: recuperación pendiente; capacidad sin confirmar."
            "folder_missing" -> "Drime: recuperación pendiente; carpeta de destino no disponible."
            else -> "Drime: recuperación pendiente de confirmación remota."
        }
        // Shared connection pool only. Cookie and proof remain per request.
        private val sharedClient = OkHttpClient.Builder().cookieJar(CookieJar.NO_COOKIES)
            .authenticator(Authenticator.NONE).proxyAuthenticator(Authenticator.NONE)
            .retryOnConnectionFailure(false).followRedirects(false).followSslRedirects(false)
            .connectTimeout(30, TimeUnit.SECONDS).writeTimeout(30, TimeUnit.SECONDS)
            .readTimeout(175, TimeUnit.SECONDS).callTimeout(180, TimeUnit.SECONDS).build()
        // The fingerprint is public, not a credential. Explicitly pin the
        // same private provider bucket verified in the lab and Worker.
        private const val APPROVED_SCOPE = "a3ff64fa6e2bfdb05afd870f73bbf7f47dc8928247cb30e71969edcd2146f150"
        fun enabled(cookie: String): Boolean = runCatching {
            val client = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
                .retryOnConnectionFailure(false).callTimeout(3, TimeUnit.SECONDS).build()
            val req = Request.Builder().url(AppConfig.BASE_URL + "/api/drime/upload/capability")
                .header("Cookie", cookie).header("Cache-Control", "no-store").build()
            client.newCall(req).execute().use { r ->
                r.isSuccessful && JSONObject(r.body?.string().orEmpty()).optBoolean("directEnabled", false)
            }
        }.getOrDefault(false)
    }
}
