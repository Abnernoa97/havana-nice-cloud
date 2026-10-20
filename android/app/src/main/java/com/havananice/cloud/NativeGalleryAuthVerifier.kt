package com.havananice.cloud

import android.webkit.CookieManager
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

/**
 * Validates stale native image-cache authorization using only Cloudflare's
 * existing, lightweight /api/auth/status endpoint. Does NOT redownload a
 * photo to learn whether its session still passes authentication.
 *
 * Invoked solely on WebView's request worker threads (never the main thread).
 * One at-a-time status checks prevent a stampede when many thumbnails load
 * together. A failed check NEVER makes cached bytes visible; the original
 * image network path remains the fallback.
 *
 * This does not solve server-side stateless-token revocation; see workboard.
 */
internal class NativeGalleryAuthVerifier(
    private val proof: NativeGallerySessionFreshness,
    private val allowsSession: (String) -> Boolean,
) {
    private val client = OkHttpClient.Builder()
        .followRedirects(false)
        .followSslRedirects(false)
        .retryOnConnectionFailure(false)
        .connectTimeout(2, TimeUnit.SECONDS)
        .readTimeout(2, TimeUnit.SECONDS)
        .callTimeout(3, TimeUnit.SECONDS)
        .build()

    @Synchronized
    fun verifyWhenStale(session: String, cookieHeader: String): Boolean {
        if (proof.recentlyAuthorized(session)) return allowsSession(session)
        if (cookieHeader.isBlank() || !allowsSession(session)) return false

        val url = AppConfig.BASE_URL.trimEnd('/') + "/api/auth/status"
        val request = Request.Builder().url(url)
            .get()
            .header("Cookie", cookieHeader)
            .header("Accept", "application/json")
            .header("Cache-Control", "no-cache")
            .build()

        val verified = runCatching {
            client.newCall(request).execute().use { response ->
                NativeGalleryAuthStatusPolicy.permits(
                    response.code,
                    response.header("Content-Type"),
                    response.peekBody(512).string(),
                )
            }
        }.getOrDefault(false)
        if (!verified || !allowsSession(session)) return false

        // Reject an old response if the user changed cookie/account during
        // network I/O. Nothing here updates WebView cookies or session data.
        val present = runCatching {
            CookieManager.getInstance().getCookie(AppConfig.BASE_URL)
        }.getOrNull().orEmpty()
        if (present.isBlank() || NativeGalleryImageIdentity.session(present) != session) {
            return false
        }
        proof.verifiedByAuthenticatedResponse(session)
        return allowsSession(session)
    }
}
