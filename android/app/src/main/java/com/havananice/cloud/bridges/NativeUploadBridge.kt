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
    fun supportsNativePhotoRepair(): Boolean = !NativePhotoQueueFeature.ENABLED

    @JavascriptInterface
    fun supportsConfirmedPhotoWrites(): Boolean = true
    @JavascriptInterface
    fun supportsNativePhotoStreaming(): Boolean = true
    @JavascriptInterface
    fun supportsNativeCatalogAuthority(): Boolean = activity.isTrustedNativePage()

    @JavascriptInterface
    fun supportsNativeOfflinePreferences(): Boolean = activity.isTrustedNativePage()

    @JavascriptInterface
    fun supportsNativeDeviceCredential(): Boolean = activity.isTrustedNativePage()

    @JavascriptInterface
    fun supportsNativePhotoSyncJournal(): Boolean = activity.isTrustedNativePage()

    @JavascriptInterface
    fun supportsNativeOfflineAccess(): Boolean = activity.isTrustedNativePage()

    @JavascriptInterface
    fun supportsNativePhotoPlanning(): Boolean = activity.isTrustedNativePage()
    @JavascriptInterface
    fun supportsNativePhotoQueue(): Boolean = NativePhotoQueueFeature.ENABLED && activity.isTrustedNativePage()

    @JavascriptInterface
    fun supportsFastNativePhotoRead(): Boolean = NativePhotoQueueFeature.ENABLED && activity.isTrustedNativePage()

    @JavascriptInterface
    fun supportsNativeCatalogBatchRead(): Boolean = NativePhotoQueueFeature.ENABLED && activity.isTrustedNativePage()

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
    fun getDrimeTimingReport(): String {
        val generation = activity.trustedNativePageGeneration() ?: return ""
        val report = NativeDrimeUploadTiming.report()
        return report.takeIf { activity.isCurrentNativePage(generation) }.orEmpty()
    }

    @JavascriptInterface
    fun supportsQueueRecovery(): Boolean = true

    // A retry is an admission request, not cancellation or a queue reset.
    // WorkManager keeps active jobs. Only the existing guarded scheduler may
    // wake a sleeping capacity or exact Direct V2 recovery queue.
    @JavascriptInterface
    fun retryPending() {
        activity.runForTrustedNativePage {
            UploadScheduler.resumeVisible(activity)
        }
    }

    @JavascriptInterface
    fun cancelAll() {
        activity.runForTrustedNativePage { activity.cancelNativeUploads() }
    }
}
