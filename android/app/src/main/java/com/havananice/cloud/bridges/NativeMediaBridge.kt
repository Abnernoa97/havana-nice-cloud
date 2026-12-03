package com.havananice.cloud

import android.webkit.JavascriptInterface

class NativeMediaBridge(
    private val activity: MainActivity,
) {
    @JavascriptInterface
    fun isAvailable(): Boolean = activity.isTrustedNativePage()

    @JavascriptInterface
    fun openVideos(payload: String) {
        activity.runForTrustedNativePage {
            activity.openNativeVideoViewer(payload)
        }
    }
}
