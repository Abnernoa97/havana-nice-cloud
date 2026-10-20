package com.havananice.cloud

import android.content.Context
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
    private val thumbnail = NativeGalleryThumbCache(
        File(cacheRoot, "hn-native-gallery-thumbs-pilot-v1"),
    )

    private val displayPreview = NativeGalleryThumbCache(
        File(cacheRoot, "hn-native-gallery-previews-pilot-v1"),
        maxBytes = 64L * 1024 * 1024,
        ttlMs = 10L * 60L * 1000L,
        maxEntryBytes = 6 * 1024 * 1024,
    )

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
