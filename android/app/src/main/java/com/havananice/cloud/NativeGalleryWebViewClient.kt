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
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/**
 * Native Gallery Engine 01.
 *
 * Replaces ONLY the byte delivery for same-origin authenticated THUMBNAIL
 * image requests in the isolated nativePilot build. The existing React
 * markup, gestures, layout, routes, folders and displayed image URLs do not
 * change. A failure returns null to WebView's original network path.
 *
 * Not a second gallery, not access to MediaStore, and NOT enabled in debug
 * or release production variants.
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

    // ServiceWorkerClient uses the SAME gate for network fetches made by
    // the existing network-first PWA service worker in nativePilot only.
    internal fun interceptThumbnail(request: WebResourceRequest?): WebResourceResponse? {
        if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED || request == null) return null
        // WebView normally invokes interception off the UI thread. Never
        // accidentally run disk or network operations on the main thread.
        if (Looper.myLooper() == Looper.getMainLooper()) return null
        if (request.isForMainFrame || request.method != "GET") return null
        if (!isAllowedThumbnail(request.url)) return null
        if (request.requestHeaders.keys.any { it.equals("Range", ignoreCase = true) }) return null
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
            // The stored bytes must still pass image-format validation.
            val format = imageType(cached) ?: return null
            return webImage(cached, format)
        }

        val httpRequest = Request.Builder()
            .url(url)
            .get()
            .header("Cookie", cookies)
            .header("Accept", "image/avif,image/webp,image/jpeg,image/png,image/gif,image/*")
            .header("User-Agent", "HAVANA NICE CLOUD Android NativeGallery/01")
            .build()

        return runCatching {
            client.newCall(httpRequest).execute().use { response ->
                if (response.code != 200) return@use null
                val body = response.body ?: return@use null
                val declaredMime = response.header("Content-Type")
                    ?.substringBefore(';')?.trim()?.lowercase()
                    ?: return@use null
                if (declaredMime !in ACCEPTED_TYPES) return@use null
                if (body.contentLength() > NativeGalleryThumbCache.MAX_THUMBNAIL_BYTES) {
                    return@use null
                }

                val bytes = readLimitedImage(body.byteStream()) ?: return@use null
                // A mislabeled HTML login page must not enter the native cache.
                val actualMime = imageType(bytes) ?: return@use null
                if (actualMime != declaredMime) return@use null

                privateCache.write(key, bytes, session)
                webImage(bytes, actualMime)
            }
        }.getOrNull()
    }

    private fun readLimitedImage(stream: java.io.InputStream): ByteArray? = stream.use {
        val out = ByteArrayOutputStream()
        val buffer = ByteArray(8192)
        while (true) {
            val amount = it.read(buffer)
            if (amount < 0) break
            if (out.size() + amount > NativeGalleryThumbCache.MAX_THUMBNAIL_BYTES) {
                return@use null
            }
            out.write(buffer, 0, amount)
        }
        out.toByteArray().takeIf { it.isNotEmpty() }
    }

    private fun isAllowedThumbnail(url: Uri): Boolean {
        if (url.scheme != "https" || url.host != base.host) return false
        if (url.port != base.port || url.encodedUserInfo != null || url.fragment != null) return false
        val path = url.encodedPath ?: return false
        return path.matches(Regex("^/api/media/[^/]+/thumbnail$"))
    }

    private fun webImage(bytes: ByteArray, mime: String): WebResourceResponse {
        return WebResourceResponse(
            mime, null, 200, "OK",
            mapOf(
                "Cache-Control" to "no-store",
                "X-Content-Type-Options" to "nosniff",
            ),
            ByteArrayInputStream(bytes),
        )
    }

    // The native decoder's header checks here reject HTML, SVG, JSON and
    // arbitrary binary data before the WebView image renderer receives bytes.
    private fun imageType(bytes: ByteArray): String? {
        if (bytes.size < 12) return null
        val prefix = bytes.take(12).map { it.toInt() and 0xff }
        return when {
            prefix[0] == 0xff && prefix[1] == 0xd8 && prefix[2] == 0xff -> "image/jpeg"
            prefix.take(8) == listOf(137,80,78,71,13,10,26,10) -> "image/png"
            bytes.size >= 12 && String(bytes, 0, 4, Charsets.US_ASCII) == "RIFF" &&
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
