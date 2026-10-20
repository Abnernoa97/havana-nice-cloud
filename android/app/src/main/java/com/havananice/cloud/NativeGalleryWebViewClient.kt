package com.havananice.cloud

import android.content.Context
import android.net.Uri
import android.os.Looper
import android.os.SystemClock
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.ByteArrayInputStream
import java.io.PushbackInputStream
import java.util.concurrent.TimeUnit

/**
 * Native Gallery Engine 01 (streaming pilot).
 *
 * Intercepts ONLY existing same-origin authenticated thumbnail GETs. Cached
 * bytes are served privately; cold images are streamed directly to WebView,
 * NOT downloaded into an intermediate ByteArray before being displayed.
 * The production Android build is disabled by feature flag, the UI unchanged.
 */
internal class NativeGalleryWebViewClient(
    context: Context,
    private val photoBridgeNonce: String,
) : WebViewClient() {
    private val appContext = context.applicationContext
    private val base = Uri.parse(AppConfig.BASE_URL)

    override fun onPageFinished(view: WebView?, url: String?) {
        super.onPageFinished(view, url)
        if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED || view == null || url == null) return
        val page = runCatching { Uri.parse(url) }.getOrNull() ?: return
        if (page.scheme != "https" || page.host != base.host ||
            page.port != base.port) return
        // The pilot loads the existing live PWA. The Android-owned adapter is
        // bundled INSIDE nativePilot to test gestures without deploying a
        // modified web interface or touching Cloudflare.
        val script = runCatching {
            appContext.assets.open("native_photo_hook.js").bufferedReader(Charsets.UTF_8)
                .use { it.readText() }
        }.getOrNull() ?: return
        // The nonce is a random UUID per Activity and never placed in a
        // window global. Android bridge methods reject calls from child
        // frames that cannot access this same-origin closure.
        if (!photoBridgeNonce.matches(Regex("[a-f0-9-]{36}")) ||
            !script.contains("__HN_NATIVE_PHOTO_NONCE__")) return
        view.evaluateJavascript(
            script.replace("__HN_NATIVE_PHOTO_NONCE__", photoBridgeNonce),
            null,
        )
    }
    // Both WebView and the Android bitmap viewer share the SAME cache source.
    // The existing storage directories, budgets and session scope do not move.
    private val privateImages = NativeGalleryImageStore.get(context)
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

    // The same gateway serves WebView and network-first Service Worker image
    // GETs, but NEVER intercepts /content (full originals or videos).
    internal fun interceptThumbnail(request: WebResourceRequest?): WebResourceResponse? {
        if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED || request == null) return null
        if (Looper.myLooper() == Looper.getMainLooper()) return null
        if (request.isForMainFrame || request.method != "GET") return null
        val tier = classifyImage(request.url) ?: return null
        if (request.requestHeaders.keys.any { it.equals("Range", ignoreCase = true) }) return null
        if (request.requestHeaders.entries.any {
            it.key.equals("x-hn-offline-sync", ignoreCase = true) && it.value == "1"
        }) return null

        val cookies = runCatching {
            CookieManager.getInstance().getCookie(AppConfig.BASE_URL)
        }.getOrNull().orEmpty()
        if (cookies.isBlank()) return null

        val session = NativeGalleryImageIdentity.session(cookies)
        // User deliberately logged out: avoid serving or storing media from
        // in-flight requests under the old authenticated cookie.
        if (!privateImages.mayUseNativeCache(session)) return null
        val cache = privateImages.forTier(tier)
        cache.setSession(session)
        val url = request.url.toString()
        // Include the image tier, exact versioned URL and cookie session
        // fingerprint: previews may never masquerade as album thumbnails.
        val key = NativeGalleryImageIdentity.imageKey(tier, session, url)

        // A stale proof now triggers ONE small authenticated status check
        // rather than fetching the entire same photo again. No status check
        // is needed for cold/missing entries; they use the existing stream.
        val cached = cache.read(key, session)
        if (cached != null && privateImages.verifier.verifyWhenStale(session, cookies)) {
            val format = imageType(cached)
            if (format != null && privateImages.mayUseNativeCache(session)) {
                NativeGalleryPerfCounters.cacheResult(tier, true)
                return webImage(ByteArrayInputStream(cached), format)
            }
        }
        NativeGalleryPerfCounters.cacheResult(tier, false)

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
        val upstreamStartedAt = SystemClock.elapsedRealtime()
        return runCatching {
            val response = client.newCall(httpRequest).execute()
            openedResponse = response
            if (response.code != 200) {
                if (response.code == 401 || response.code == 403) {
                    privateImages.authorization.revoke(session)
                }
                NativeGalleryPerfCounters.upstreamFailure()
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
            if (bytesRead > 0) {
                NativeGalleryPerfCounters.firstByte(
                    SystemClock.elapsedRealtime() - upstreamStartedAt,
                )
            }
            val actual = imageType(header.copyOf(bytesRead))
            if (bytesRead > 0) source.unread(header, 0, bytesRead)
            if (actual == null || actual != declared) {
                response.close()
                return@runCatching null
            }

            // We have a real authenticated image response from the server,
            // not just a possibly stale cookie or local disk entry.
            if (!privateImages.mayUseNativeCache(session)) {
                response.close()
                return@runCatching null
            }
            privateImages.authorization.verifiedByAuthenticatedResponse(session)

            val limit = if (tier == NativeGalleryRoutePolicy.Tier.THUMBNAIL) {
                NativeGalleryThumbCache.MAX_THUMBNAIL_BYTES
            } else MAX_PREVIEW_BYTES
            val cacheControl = response.header("Cache-Control").orEmpty().lowercase()
            val isLegacyOriginal = response.header("x-hn-thumbnail-cache")
                ?.equals("LEGACY-ORIGINAL", ignoreCase = true) == true
            // The backend can occasionally return ORIGINAL bytes from its
            // thumbnail route for old trashed media. Never persist those.
            val mayStore = !isLegacyOriginal && !cacheControl.contains("no-store") &&
                !cacheControl.contains("no-cache") && !cacheControl.contains("private, no-store")
            val stream = NativeGalleryStreamingBody(
                source = source,
                maxCacheBytes = if (mayStore) limit else 0,
                onComplete = { complete ->
                    // An account switch during the request cannot authorize
                    // a late write to the new session.
                    if (mayStore && privateImages.mayUseNativeCache(session)) {
                        runCatching { cache.write(key, complete, session) }
                    }
                },
                onClose = { response.close() },
            )
            webImage(stream, actual).also {
                // The WebView-owned streaming body will close this response.
                openedResponse = null
            }
        }.onFailure {
            NativeGalleryPerfCounters.upstreamFailure()
            // Signature/stream setup failure must never leak an HTTP socket.
            openedResponse?.close()
        }.getOrNull()
    }

    private fun classifyImage(url: Uri): NativeGalleryRoutePolicy.Tier? =
        NativeGalleryRoutePolicy.classify(
            scheme = url.scheme,
            host = url.host,
            port = url.port,
            expectedHost = base.host,
            expectedPort = base.port,
            encodedUserInfo = url.encodedUserInfo,
            fragment = url.fragment,
            encodedPath = url.encodedPath,
        )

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

    companion object {
        private const val MAX_PREVIEW_BYTES = 6 * 1024 * 1024
        private val ACCEPTED_TYPES = setOf(
            "image/jpeg", "image/png", "image/webp", "image/gif", "image/avif",
        )
    }
}
