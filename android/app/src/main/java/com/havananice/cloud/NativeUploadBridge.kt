package com.havananice.cloud

import android.webkit.JavascriptInterface

class NativeUploadBridge(
    private val activity: MainActivity,
) {
    @JavascriptInterface
    fun isAvailable(): Boolean = activity.isTrustedNativePage()

    // Old APKs do not expose this method; React checks before opening a file.
    @JavascriptInterface
    fun supportsAudioPicker(): Boolean = true

    @JavascriptInterface
    fun supportsNativeAudioUpload(): Boolean = true

    @JavascriptInterface
    fun supportsNativePhotoRepair(): Boolean = true

    @JavascriptInterface
    fun supportsNativePhotoPreparation(): Boolean = activity.isTrustedNativePage()

    /** Use Android's validated, unmetered Wi-Fi policy, not WebView's often
     * absent navigator.connection.type. No IO or network request here. */
    @JavascriptInterface
    fun isOfflineWifiAvailable(): Boolean = activity.isTrustedNativePage() &&
        runCatching { NativeOfflineNetwork(activity.applicationContext).onWifi() }.getOrDefault(false)

    @JavascriptInterface
    fun pickAudioFiles(folderKey: String, folderName: String) {
        activity.runOnUiThread {
            activity.openNativeAudioPicker(folderKey.takeIf { it.isNotBlank() }, folderName.ifBlank { "AUDIO" })
        }
    }

    @JavascriptInterface
    fun cancelAudioPending() {
        activity.runOnUiThread { activity.cancelNativeAudioUploads() }
    }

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
    fun getStatus(): String = if (activity.isTrustedNativePage()) UploadStore.status(activity).toString() else "{}"

    @JavascriptInterface
    fun supportsQueueRecovery(): Boolean = true

    @JavascriptInterface
    fun cancelAll() {
        activity.runOnUiThread { activity.cancelNativeUploads() }
    }
}
