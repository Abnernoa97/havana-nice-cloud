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
    fun supportsNativeCompressedOffline(): Boolean = activity.isTrustedNativePage()

    @JavascriptInterface
    fun isNativeVideoWifiAvailable(): Boolean = activity.isTrustedNativePage() &&
        runCatching { NativeOfflineNetwork(activity.applicationContext).onWifi() }.getOrDefault(false)

    @JavascriptInterface
    fun pickAudioFiles(folderKey: String, folderName: String) {
        activity.runForTrustedNativePage {
            activity.openNativeAudioPicker(folderKey.takeIf { it.isNotBlank() }, folderName.ifBlank { "AUDIO" })
        }
    }

    @JavascriptInterface
    fun cancelAudioPending() {
        activity.runForTrustedNativePage { activity.cancelNativeAudioUploads() }
    }

    @JavascriptInterface
    fun pickFiles(folderKey: String, folderName: String) {
        activity.runForTrustedNativePage {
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

    // A retry is an admission request, not cancellation or a queue reset.
    // WorkManager keeps active jobs; only the existing safe quota recovery
    // policy may wake a sleeping, entirely unstarted queue.
    @JavascriptInterface
    fun retryPending() {
        activity.runForTrustedNativePage {
            UploadScheduler.ensureRunning(activity.applicationContext)
        }
    }

    @JavascriptInterface
    fun cancelAll() {
        activity.runForTrustedNativePage { activity.cancelNativeUploads() }
    }
}
