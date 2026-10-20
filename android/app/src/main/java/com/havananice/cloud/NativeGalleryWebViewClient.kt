package com.havananice.cloud

import android.content.Context
import android.net.Uri
import android.os.Looper
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.ByteArrayInputStream
import java.io.File
import java.io.PushbackInputStream
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/**
 * Native Gallery Engine 01 (streaming pilot).
 *
 * Intercepts ONLY existing same-origin authenticated thumbnail GETs. Cached
 * bytes are served privately; cold images are streamed directly to WebView,
 * NOT downloaded into an intermediate ByteArray before being displayed.
 * The production Android build is disabled by feature flag, the UI unchanged.
 */
internal class NativeGalleryWebViewClient(context: Context) : WebViewClient() {
    private val base = Uri.parse(AppConfig.BASE_URL)
    private val privateCache = NativeGalleryThumbCache(
        File(context.cacheDir, "hn-native-gallery-thumbs-pilot-v1"),
    )
    private val client = OkHttpClient.Builder()
        .followRedirects(false)
        .followSslRedirects(false)
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(12, TimeUnit.SECONDS)
        .retryOnConnectionFailure(false)
        .build()

    override fun shouldInterceptRequest(
        view: WebView?,
        request: WebResourceRequest?,
    ): WebResourceResponse? = interceptThumbnail(request)

    // The existing service worker uses this same native engine for its own
    // actual image GETs, not for the application's offline-sync verification.
    internal fun interceptThumbnail(request: WebResourceRequest?): WebResourceResponse? {
        if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED || request == null) return null
        if (Looper.myLooper() == Looper.getMainLooper()) return null
        if (request.isForMainFrame || request.method != "GET") return null
        if (!isAllowedThumbnail(request.url)) return null
        if (request.requestHeaders.keys.any { it.equals("Range", ignoreCase = true) }) return null
        if (request.requestHeaders.entries.any {
            it.key.equals("x-hn-offline-sync", ignoreCase = true) && it.value == "1"
        }) return null

        val cookies = runCatching {
            CookieManager.getInstance().getCookie(AppConfig.BASE_URL)
        }.getOrNull().orEmpty()
        if (cookies.isBlank()) return null

        val session = sha256(cookies)
        privateCache.setSession(session)
        val url = request.url.toString()
        val key = sha256("hn-native-thumb-v1|$session|$url")

        val cached = privateCache.read(key, session)
        if (cached != null) {
            val format = imageType(cached) ?: return null
            return webImage(ByteArrayInputStream(cached), format)
        }

        val httpRequest = Request.Builder()
            .url(url)
            .get()
            .header("Cookie", cookies)
            .header("Accept", "image/avif,image/webp,image/jpeg,image/png,image/gif,image/*")
            .header("User-Agent", "HAVANA NICE CLOUD Android NativeGallery/01")
            .build()

        // Never read the entire cold thumbnail before WebView can draw it.
        // The OkHttp response owns the stream until EOF/close from WebView.
        var openedResponse: okhttp3.Response? = null
        return runCatching {
            val response = client.newCall(httpRequest).execute()
            openedResponse = response
            if (response.code != 200) {
                val code = response.code
                response.close()
                // Return original HTTP status to the existing PWA service
                // worker (401/403/404 preserved, 5xx can use offline fallback),
                // rather than issue an identical network request twice.
                return@runCatching if (code in 400..599) webError(code) else null
            }
            val body = response.body
            if (body == null) {
                response.close()
                return@runCatching null
            }
            val declared = response.header("Content-Type")
                ?.substringBefore(';')?.trim()?.lowercase()
            if (declared !in ACCEPTED_TYPES) {
                response.close()
                return@runCatching null
            }

            // Reading only the fixed signature is enough to reject login HTML
            // and malicious SVG. The remaining image bytes stream straight to
            // WebView and are cached only if the entire body reaches EOF.
            val source = PushbackInputStream(body.byteStream(), 16)
            val header = ByteArray(16)
            var bytesRead = 0
            while (bytesRead < header.size) {
                val read = source.read(header, bytesRead, header.size - bytesRead)
                if (read < 0) break
                bytesRead += read
            }
            val actual = imageType(header.copyOf(bytesRead))
            if (bytesRead > 0) source.unread(header, 0, bytesRead)
            if (actual == null || actual != declared) {
                response.close()
                return@runCatching null
            }

            val stream = NativeGalleryStreamingBody(
                source = source,
                maxCacheBytes = NativeGalleryThumbCache.MAX_THUMBNAIL_BYTES,
                onComplete = { complete ->
                    // A logout/account switch while a request is in flight
                    // cannot populate another session's private cache.
                    runCatching { privateCache.write(key, complete, session) }
                },
                onClose = { response.close() },
            )
            webImage(stream, actual).also {
                // The WebView-owned streaming body will close this response.
                openedResponse = null
            }
        }.onFailure {
            // Signature/stream setup failure must never leak an HTTP socket.
            openedResponse?.close()
        }.getOrNull()
    }

    private fun isAllowedThumbnail(url: Uri): Boolean {
        if (url.scheme != "https" || url.host != base.host) return false
        if (url.port != base.port || url.encodedUserInfo != null || url.fragment != null) return false
        val path = url.encodedPath ?: return false
        return path.matches(Regex("^/api/media/[^/]+/thumbnail$"))
    }

    private fun webImage(stream: java.io.InputStream, mime: String): WebResourceResponse {
        return WebResourceResponse(
            mime, null, 200, "OK",
            mapOf(
                "Cache-Control" to "no-store",
                "X-Content-Type-Options" to "nosniff",
            ),
            stream,
        )
    }

    private fun webError(code: Int) = WebResourceResponse(
        "text/plain", "UTF-8", code, "Native thumbnail upstream",
        mapOf("Cache-Control" to "no-store"),
        ByteArrayInputStream(ByteArray(0)),
    )

    private fun imageType(bytes: ByteArray): String? {
        if (bytes.size < 12) return null
        val prefix = bytes.take(12).map { it.toInt() and 0xff }
        return when {
            prefix[0] == 0xff && prefix[1] == 0xd8 && prefix[2] == 0xff -> "image/jpeg"
            prefix.take(8) == listOf(137,80,78,71,13,10,26,10) -> "image/png"
            String(bytes, 0, 4, Charsets.US_ASCII) == "RIFF" &&
                String(bytes, 8, 4, Charsets.US_ASCII) == "WEBP" -> "image/webp"
            String(bytes, 0, 6, Charsets.US_ASCII) in listOf("GIF87a", "GIF89a") -> "image/gif"
            bytes.size >= 16 && String(bytes, 4, 8, Charsets.US_ASCII) in
                listOf("ftypavif", "ftypavis") -> "image/avif"
            else -> null
        }
    }

    private fun sha256(text: String): String = MessageDigest.getInstance("SHA-256")
        .digest(text.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }

    companion object {
        private val ACCEPTED_TYPES = setOf(
            "image/jpeg", "image/png", "image/webp", "image/gif", "image/avif",
        )
    }
}
