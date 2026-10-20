package com.havananice.cloud

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.CookieManager
import android.util.LruCache
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.Future
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/**
 * The native photo viewer's bitmap source, NOT a second downloader.
 *
 * - Reads only already-authenticated DISPLAY_PREVIEW bytes from the SAME
 *   private cache used by WebView's native streaming gateway.
 * - BitmapFactory decodes OFF the UI thread with a RAM/pixel cap.
 * - Uses a bounded two-thread queue; rapidly swiping does not queue hundreds
 *   of decodes. Cancellation is owned by the view/controller.
 * - Session changes evict decoded RAM copies.
 * - Never reads /content, videos, originals or the public Android gallery.
 *
 * This engine is code-ready. The actual native visual viewer remains gated
 * until it matches the current HAVANA CLOUD layout and callbacks.
 */
internal class NativePhotoBitmapEngine(context: Context) {
    private val imageStore = NativeGalleryImageStore.get(context)
    private val base = Uri.parse(AppConfig.BASE_URL)
    private val mainHandler = Handler(Looper.getMainLooper())
    private val pool = ThreadPoolExecutor(
        2, 2, 15L, TimeUnit.SECONDS,
        ArrayBlockingQueue(3),
        ThreadPoolExecutor.AbortPolicy(),
    )
    private val decoded = object : LruCache<String, Bitmap>(48 * 1024) {
        override fun sizeOf(key: String, value: Bitmap): Int =
            ((value.allocationByteCount.toLong() + 1023L) / 1024L)
                .coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
    }
    private var activeSession: String? = null
    @Volatile private var released = false

    /**
     * Returns null if the request is invalid or the bounded decoder is busy.
     * Results are delivered on Android's main thread, never within decode.
     * No network request is made by this method.
     */
    fun requestCachedPreview(exactUrl: String, onReady: (Bitmap?) -> Unit): Future<*>? {
        if (released) return null
        val url = runCatching { Uri.parse(exactUrl) }.getOrNull() ?: return null
        val tier = NativeGalleryRoutePolicy.classify(
            scheme = url.scheme,
            host = url.host,
            port = url.port,
            expectedHost = base.host,
            expectedPort = base.port,
            encodedUserInfo = url.encodedUserInfo,
            fragment = url.fragment,
            encodedPath = url.encodedPath,
        )
        if (tier != NativeGalleryRoutePolicy.Tier.DISPLAY_PREVIEW ||
            url.getQueryParameter("v").isNullOrBlank()) return null

        val currentCookies = runCatching {
            CookieManager.getInstance().getCookie(AppConfig.BASE_URL)
        }.getOrNull().orEmpty()
        if (currentCookies.isBlank()) return null
        val session = NativeGalleryImageIdentity.session(currentCookies)
        if (!imageStore.mayUseNativeCache(session)) return null
        // A cached bitmap never bypasses the network freshness proof. No
        // additional fetch is made here: on expiry the PWA viewer remains
        // visible while its normal network image refreshes the proof.
        if (!imageStore.authorization.recentlyAuthorized(session)) return null
        val key = NativeGalleryImageIdentity.imageKey(tier, session, exactUrl)

        synchronized(decoded) {
            if (activeSession != session) {
                decoded.evictAll()
                activeSession = session
            }
            decoded.get(key)?.let { already ->
                mainHandler.post {
                    if (!released && sameSession(session) &&
                        imageStore.mayUseNativeCache(session) &&
                        imageStore.authorization.recentlyAuthorized(session)) onReady(already)
                }
                return null
            }
        }

        return runCatching {
            pool.submit {
                val decodedBitmap = try {
                    val cache = imageStore.forTier(tier)
                    cache.setSession(session)
                    val bytes = cache.read(key, session)
                    if (bytes == null || Thread.currentThread().isInterrupted) null
                    else decodeBounded(bytes)
                } catch (_: OutOfMemoryError) {
                    // Decoding an unusually large/hostile image must not kill
                    // the app. WebView can retain its existing visual fallback.
                    null
                } catch (_: Exception) {
                    null
                }
                if (!released && !Thread.currentThread().isInterrupted &&
                    sameSession(session) && imageStore.mayUseNativeCache(session) &&
                    imageStore.authorization.recentlyAuthorized(session)) {
                    if (decodedBitmap != null) {
                        synchronized(decoded) {
                            if (activeSession == session) decoded.put(key, decodedBitmap)
                        }
                    }
                    mainHandler.post {
                        if (!released && sameSession(session) &&
                            imageStore.mayUseNativeCache(session) &&
                            imageStore.authorization.recentlyAuthorized(session)) onReady(decodedBitmap)
                    }
                }
            }
        }.getOrNull()
    }

    private fun decodeBounded(bytes: ByteArray): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        val options = BitmapFactory.Options().apply {
            inJustDecodeBounds = false
            inPreferredConfig = Bitmap.Config.ARGB_8888
            inSampleSize = NativePhotoDecodeSizing.sampleSize(
                bounds.outWidth, bounds.outHeight,
            )
        }
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
            ?.takeIf { it.byteCount <= 24 * 1024 * 1024 }
    }

    private fun sameSession(expected: String): Boolean {
        val cookies = runCatching {
            CookieManager.getInstance().getCookie(AppConfig.BASE_URL)
        }.getOrNull().orEmpty()
        return cookies.isNotBlank() && NativeGalleryImageIdentity.session(cookies) == expected
    }

    /**
     * Forget decoded private pixels on logout or background. In-flight jobs
     * still check authorization before returning anything to the view.
     */
    fun evictDecodedPrivateImages() {
        synchronized(decoded) {
            decoded.evictAll()
            activeSession = null
        }
    }

    fun release() {
        released = true
        pool.shutdownNow()
        synchronized(decoded) {
            decoded.evictAll()
            activeSession = null
        }
    }
}
