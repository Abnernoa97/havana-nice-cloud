package com.havananice.cloud

import android.webkit.JavascriptInterface

/**
 * Pilot-only photo gestures bridge. Calls carry only SAME-ORIGIN preview URLs;
 * cookies never enter JavaScript. Android does not issue any network prefetch.
 */
internal class NativePhotoBridge(private val activity: MainActivity) {
    @JavascriptInterface
    fun isAvailable(): Boolean = BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED

    @JavascriptInterface
    fun showPreview(exactUrl: String) {
        if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED ||
            exactUrl.length !in 12..2048) return
        activity.runOnUiThread { activity.showNativePhotoPreview(exactUrl) }
    }

    @JavascriptInterface
    fun hidePreview() {
        if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) return
        activity.runOnUiThread { activity.hideNativePhotoPreview() }
    }
}
