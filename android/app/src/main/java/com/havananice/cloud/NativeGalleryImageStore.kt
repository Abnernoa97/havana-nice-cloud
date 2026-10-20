package com.havananice.cloud

import android.content.Context
import android.os.SystemClock
import java.io.File

/**
 * One app-private source of cached image bytes for the WebView image gateway
 * and the future native photo viewer. No second copy of a cached preview.
 *
 * Cache directories remain identical to the pilot's existing locations, so
 * this refactor does NOT move, clear or duplicate existing media.
 * NO MediaStore, public Pictures gallery or original/video storage.
 */
internal class NativeGalleryImageStore private constructor(cacheRoot: File) {
    // Shared proof for both native WebView image responses and BitmapFactory
    // cache reads. No additional network requests; an expired proof causes
    // one normal upstream image fetch, which can renew the proof on HTTP 200.
    val authorization = NativeGallerySessionFreshness(
        nowElapsedMs = { SystemClock.elapsedRealtime() },
    )
    private val loggedOut = NativePhotoLogoutGuard()

    fun mayUseNativeCache(session: String): Boolean = loggedOut.allows(session)

    private val thumbnail = NativeGalleryThumbCache(
        File(cacheRoot, "hn-native-gallery-thumbs-pilot-v1"),
    )

    private val displayPreview = NativeGalleryThumbCache(
        File(cacheRoot, "hn-native-gallery-previews-pilot-v1"),
        maxBytes = 64L * 1024 * 1024,
        ttlMs = 10L * 60L * 1000L,
        maxEntryBytes = 6 * 1024 * 1024,
    )

    /** Explicit sign-out revokes native-only cached images, never offline sync. */
    fun revokeAndErasePilotImageEntries(cookieHeader: String) {
        if (cookieHeader.isNotBlank()) {
            loggedOut.block(NativeGalleryImageIdentity.session(cookieHeader))
        }
        authorization.invalidateAll()
        thumbnail.clearOwnEntriesOnLogout()
        displayPreview.clearOwnEntriesOnLogout()
    }

    /** Backgrounding revokes in-memory authorization without deleting storage. */
    fun suspendAuthorization() {
        authorization.invalidateAll()
    }

    fun forTier(tier: NativeGalleryRoutePolicy.Tier): NativeGalleryThumbCache =
        when (tier) {
            NativeGalleryRoutePolicy.Tier.THUMBNAIL -> thumbnail
            NativeGalleryRoutePolicy.Tier.DISPLAY_PREVIEW -> displayPreview
        }

    companion object {
        @Volatile private var singleton: NativeGalleryImageStore? = null

        fun get(context: Context): NativeGalleryImageStore {
            return singleton ?: synchronized(this) {
                singleton ?: NativeGalleryImageStore(context.applicationContext.cacheDir)
                    .also { singleton = it }
            }
        }
    }
}
