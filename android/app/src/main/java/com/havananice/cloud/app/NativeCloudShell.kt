package com.havananice.cloud

import android.content.Context
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.webkit.ServiceWorkerClientCompat
import androidx.webkit.ServiceWorkerControllerCompat
import androidx.webkit.WebViewFeature
import java.io.ByteArrayInputStream
import java.io.FileNotFoundException

/** Render the existing Cloud client from the signed APK. The original origin
 * is deliberately preserved: existing cookies, origin storage and bridges
 * must not be migrated or cleared by installing this update. API requests
 * are never intercepted by this class. */
internal class NativeCloudShell(context: Context) {
    private val assets = context.assets
    private val root = "hn-cloud-shell"
    private val html = runCatching {
        assets.open("$root/index.html").bufferedReader(Charsets.UTF_8).use { it.readText() }
    }.getOrNull()
    private val available = html != null

    fun open(view: WebView) {
        if (html != null) {
            // No HTTP navigation, DNS, cache lookup or service worker is
            // required for the initial document. Keep the trusted HTTPS origin.
            view.loadDataWithBaseURL(AppConfig.BASE_URL + "/", html, "text/html", "UTF-8", AppConfig.BASE_URL + "/")
        } else {
            // Only storage-fixture/debug builds may omit the real client.
            check(BuildConfig.DEBUG) { "Original bundled Cloud interface is missing" }
            view.loadUrl(AppConfig.BASE_URL)
        }
    }

    fun installServiceWorkerInterceptor() {
        if (!available || !WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_SHOULD_INTERCEPT_REQUEST)) return
        // An older installed web shell may still control a navigation until
        // its registration is removed. Its asset fetches must also be local.
        ServiceWorkerControllerCompat.getInstance().setServiceWorkerClient(object : ServiceWorkerClientCompat() {
            override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? =
                intercept(request)
        })
    }

    fun intercept(request: WebResourceRequest): WebResourceResponse? {
        if (!available || request.method != "GET" || !NativeUrlPolicy.isCloudOrigin(request.url.toString())) return null
        val path = request.url.encodedPath ?: return null
        if (path.startsWith("/api/") || path == "/api") return null
        if (path != "/" && !path.matches(Regex("^/[A-Za-z0-9_.@/-]+$"))) return null
        val name = if (path == "/") "index.html" else path.removePrefix("/")
        if (name.split('/').any { it.isBlank() || it == "." || it == ".." }) return null
        val stream = try { assets.open("$root/$name") } catch (_: FileNotFoundException) {
            // App bundles must never silently download a missing compiled chunk.
            if (name.startsWith("assets/") || name.startsWith("ort/")) return missing()
            return null
        }
        val mime = when (name.substringAfterLast('.').lowercase()) {
            "html" -> "text/html"
            "js", "mjs" -> "application/javascript"
            "css" -> "text/css"
            "json", "map" -> "application/json"
            "webmanifest" -> "application/manifest+json"
            "wasm" -> "application/wasm"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "ico" -> "image/x-icon"
            "woff" -> "font/woff"
            "woff2" -> "font/woff2"
            "ttf" -> "font/ttf"
            else -> "application/octet-stream"
        }
        val encoding = if (mime.startsWith("text/") || mime in setOf("application/javascript","application/json","application/manifest+json","image/svg+xml")) "UTF-8" else null
        return WebResourceResponse(mime, encoding, 200, "OK", mapOf("Cache-Control" to "no-store"), stream)
    }

    private fun missing() = WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
        mapOf("Cache-Control" to "no-store"), ByteArrayInputStream(ByteArray(0)))
}
