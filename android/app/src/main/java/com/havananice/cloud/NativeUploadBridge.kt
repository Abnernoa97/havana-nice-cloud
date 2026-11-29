package com.havananice.cloud

import android.webkit.JavascriptInterface

class NativeUploadBridge(
    private val activity: MainActivity,
) {
    @JavascriptInterface
    fun isAvailable(): Boolean = true

    // Old APKs do not expose this method; React checks before opening a file.
    @JavascriptInterface
    fun supportsAudioPicker(): Boolean = true

    @JavascriptInterface
    fun pickFiles(folderKey: String, folderName: String) {
        activity.runOnUiThread {
            activity.openNativePicker(
                folderKey.takeIf { it.isNotBlank() },
                folderName.ifBlank { "RAÍZ" },
            )
        }
    }

    @JavascriptInterface
    fun getStatus(): String = UploadStore.status(activity).toString()

    @JavascriptInterface
    fun supportsQueueRecovery(): Boolean = true

    @JavascriptInterface
    fun cancelAll() {
        activity.runOnUiThread { activity.cancelNativeUploads() }
    }
}
