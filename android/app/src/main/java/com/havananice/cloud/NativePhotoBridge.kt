package com.havananice.cloud

import android.webkit.JavascriptInterface

/**
 * Pilot-only image overlay bridge. Android's @JavascriptInterface is visible
 * to child frames, so mutations require a per-Activity nonce known only to
 * the first-party top-level adapter injected after same-origin navigation.
 * Cookies, accounts and originals never enter this bridge.
 */
internal class NativePhotoBridge(
    private val activity: MainActivity,
    private val nonce: String,
) {
    @JavascriptInterface
    fun isAvailable(): Boolean = BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED

    @JavascriptInterface
    fun showPreview(
        exactUrl: String,
        cssViewportHeight: Double,
        cssTop: Double,
        cssBottom: Double,
        authorization: String,
    ) {
        if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED ||
            authorization != nonce || exactUrl.length !in 12..2048 ||
            !cssViewportHeight.isFinite() || !cssTop.isFinite() || !cssBottom.isFinite() ||
            cssViewportHeight !in 200.0..4000.0 ||
            cssTop !in 0.0..(cssViewportHeight * 0.35) ||
            cssBottom !in 0.0..(cssViewportHeight * 0.35) ||
            cssTop + cssBottom >= cssViewportHeight * 0.7) return
        activity.runOnUiThread {
            activity.showNativePhotoPreview(
                exactUrl, cssViewportHeight, cssTop, cssBottom,
            )
        }
    }

    /**
     * Invoked only after a direct user interaction with the app's existing
     * Log out control (inside the pilot's top-level same-origin adapter).
     * Revokes the overlay immediately even if the network logout fails.
     */
    @JavascriptInterface
    fun beginLogout(authorization: String) {
        if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED ||
            authorization != nonce) return
        activity.runOnUiThread { activity.revokeNativePhotoSessionOnLogout() }
    }

    @JavascriptInterface
    fun hidePreview(authorization: String) {
        if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED ||
            authorization != nonce) return
        activity.runOnUiThread { activity.hideNativePhotoPreview() }
    }
}
