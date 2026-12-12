package com.havananice.cloud

import okhttp3.Authenticator
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okio.BufferedSink
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

// Inactive candidate. No call site in UploadWorker or the legacy Drime protocol.
internal class NativeDrimeDirectGeometry(val size: Long, val partBytes: Long) {
    init {
        require(size in 1L..20_000_000_000L)
        require(size >= 5L * MIB || partBytes == 5L * MIB)
        require(partBytes in setOf(5L, 16L, 32L, 64L).map { it * MIB })
    }
    val count = ((size + partBytes - 1L) / partBytes).toInt()
    fun offset(part: Int): Long {
        require(part in 1..count)
        return (part - 1L) * partBytes
    }
    fun length(part: Int): Long = minOf(partBytes, size - offset(part))
    companion object { const val MIB = 1024L * 1024L }
}

// Not a data class: avoid generated toString containing the bearer URL.
internal class NativeDrimeDirectGrant private constructor(
    private val url: HttpUrl,
    val part: Int,
    val offset: Long,
    val length: Long,
    private val useBefore: Long,
    val attempt: String? = null,
) {
    fun request(body: RequestBody, now: Long): Request {
        require(now < useBefore && body.contentLength() == length && body.isOneShot())
        return Request.Builder().url(url).put(body).header("Cache-Control", "no-store").build()
    }
    override fun toString() = "NativeDrimeDirectGrant(part=$part)"
    companion object {
        private val keyPattern = Regex("uploads/[a-fA-F0-9-]{36}/[a-fA-F0-9-]{36}")
        private val hex64 = Regex("[a-f0-9]{64}")
        fun verify(raw: String, key: String, uploadId: String, part: Int,
                   geometry: NativeDrimeDirectGeometry, approvedScope: String, now: Long, attempt: String? = null): NativeDrimeDirectGrant {
            require(attempt == null || runCatching { java.util.UUID.fromString(attempt).toString() == attempt }.getOrDefault(false))
            require(keyPattern.matches(key) && key.split('/').drop(1).all { runCatching { java.util.UUID.fromString(it).toString().equals(it, true) }.getOrDefault(false) })
            require(uploadId.isNotEmpty() && uploadId.length <= 2048 && hex64.matches(approvedScope))
            val url = raw.toHttpUrlOrNull() ?: throw IllegalArgumentException("Invalid signed destination")
            require(url.isHttps && url.port == 443 && url.username.isEmpty() && url.password.isEmpty() && url.fragment == null &&
                url.host.endsWith(".r2.cloudflarestorage.com"))
            fun single(name: String): String {
                val v = url.queryParameterValues(name)
                require(v.size == 1 && v[0] != null)
                return v[0]!!
            }
            require(single("partNumber") == part.toString() && single("uploadId") == uploadId)
            require(single("X-Amz-Algorithm") == "AWS4-HMAC-SHA256" && hex64.matches(single("X-Amz-Signature")))
            require(url.queryParameterNames.none { it.equals("x-amz-acl", ignoreCase = true) })
            require(single("X-Amz-SignedHeaders") in setOf("host", "content-type;host"))
            val path = "/" + url.pathSegments.joinToString("/")
            require(path.endsWith("/$key"))
            val prefix = path.removeSuffix("/$key")
            require(prefix.isEmpty() || Regex("/[a-z0-9][a-z0-9.-]{1,62}").matches(prefix))
            val fingerprint = MessageDigest.getInstance("SHA-256")
                .digest(("https://" + url.host + prefix).toByteArray(Charsets.UTF_8))
                .joinToString("") { "%02x".format(it.toInt() and 255) }
            require(fingerprint == approvedScope)
            val stamp = single("X-Amz-Date")
            require(Regex("[0-9]{8}T[0-9]{6}Z").matches(stamp))
            val format = SimpleDateFormat("yyyyMMdd'T'HHmmss'Z'", Locale.US).apply {
                timeZone = TimeZone.getTimeZone("UTC"); isLenient = false
            }
            val issued = format.parse(stamp)?.time ?: throw IllegalArgumentException("Invalid signed date")
            require(format.format(java.util.Date(issued)) == stamp)
            val expiry = single("X-Amz-Expires").toLongOrNull() ?: 0L
            // Lab evidence: Drime issues 24h grants. Client use is bounded to
            // fresh grants; this does NOT shorten provider-side validity.
            require(expiry in 1L..86400L && issued <= now + 60_000L && issued > now - 120_000L)
            val useBefore = minOf(issued + 120_000L, issued + expiry * 1000L - 30_000L)
            require(useBefore > now)
            return NativeDrimeDirectGrant(url, part, geometry.offset(part), geometry.length(part), useBefore, attempt)
        }
    }
}

internal class NativeDrimeDirectBody(
    private val length: Long,
    private val openAtOffset: () -> InputStream,
    private val stopped: () -> Boolean = { false },
    private val onBytes: (Long) -> Unit = {},
) : RequestBody() {
    init { require(length > 0L && length <= 64L * NativeDrimeDirectGeometry.MIB) }
    override fun contentType() = "application/octet-stream".toMediaType()
    override fun contentLength() = length
    override fun isOneShot() = true
    private var digest: String? = null
    fun checksum(): String = digest ?: throw IOException("Drime: bloque no leído por completo.")
    override fun writeTo(sink: BufferedSink) {
        check(digest == null)
        val hash = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(256 * 1024)
        var left = length
        openAtOffset().use { input ->
            while (left > 0) {
                if (stopped() || Thread.currentThread().isInterrupted) throw IOException("Drime: transferencia interrumpida.")
                val read = input.read(buffer, 0, minOf(left, buffer.size.toLong()).toInt())
                if (read <= 0) throw IOException("Drime: archivo incompleto.")
                sink.write(buffer, 0, read)
                hash.update(buffer, 0, read)
                left -= read.toLong()
                onBytes(length - left)
            }
        }
        digest = hash.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
    }
}

internal data class NativeDrimeDirectProvisional(val part: Int, val size: Long, val etag: String, val sha256: String, val attempt: String? = null)

// Dedicated client: never inherits app cookies, bearer tokens, interceptors
// or retry policy. Any failure is ambiguous and must be reconciled by server.
internal class NativeDrimeDirectTransport {
    private val client get() = sharedClient

    companion object {
        // Reuse connections across files, without app credentials or retry.
        private val sharedClient = OkHttpClient.Builder()
            .cookieJar(CookieJar.NO_COOKIES).authenticator(Authenticator.NONE).proxyAuthenticator(Authenticator.NONE)
            .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
            .connectTimeout(30, TimeUnit.SECONDS).writeTimeout(60, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS).callTimeout(180, TimeUnit.SECONDS).build()
    }

    fun put(grant: NativeDrimeDirectGrant, body: NativeDrimeDirectBody, now: Long = System.currentTimeMillis()): NativeDrimeDirectProvisional =
        NativeDrimeUploadTiming.measure("put", grant.length) { putMeasured(grant, body, now) }

    private fun putMeasured(grant: NativeDrimeDirectGrant, body: NativeDrimeDirectBody, now: Long): NativeDrimeDirectProvisional {
        try {
            return client.newCall(grant.request(body, now)).execute().use { response ->
                val tag = response.header("ETag")
                if (!response.isSuccessful || tag == null || !Regex("\"[^\"\\r\\n]{1,128}\"").matches(tag))
                    throw IOException("Drime: confirmación pendiente (HTTP ${response.code}).")
                NativeDrimeDirectProvisional(grant.part, grant.length, tag, body.checksum(), grant.attempt)
            }
        } catch (_: Exception) {
            // Do not propagate exceptions that might contain the signed URL.
            throw IOException("Drime: transferencia pendiente de reconciliación.")
        }
    }
}
