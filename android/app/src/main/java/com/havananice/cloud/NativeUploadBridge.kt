package com.havananice.cloud

import android.webkit.JavascriptInterface

class NativeUploadBridge(
    private val activity: MainActivity,
) {
    @JavascriptInterface
    fun isAvailable(): Boolean = true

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
    fun getStatus(): String = UploadScheduler.status(activity).toString()

    @JavascriptInterface
    fun cancelAll() {
        activity.cancelNativeUploads()
    }
}
