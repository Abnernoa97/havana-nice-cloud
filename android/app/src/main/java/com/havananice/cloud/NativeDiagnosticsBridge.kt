package com.havananice.cloud

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.webkit.JavascriptInterface

class NativeDiagnosticsBridge(
    private val context: Context,
) {
    @JavascriptInterface
    fun isAvailable(): Boolean = true

    /** Native media measurements without URLs, filenames, cookies or tokens. */
    @JavascriptInterface
    fun getGalleryPerfReport(): String =
        if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
            NativeGalleryPerfCounters.report()
        } else ""

    @JavascriptInterface
    fun getReport(): String = VideoDiagnostics.getReport(context)

    @JavascriptInterface
    fun clearReport() {
        VideoDiagnostics.clearReport(context)
    }

    @JavascriptInterface
    fun copyReport(): Boolean {
        val report = VideoDiagnostics.getReport(context)
        if (report.isBlank()) return false

        return runCatching {
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            clipboard.setPrimaryClip(
                ClipData.newPlainText("HAVANA NICE CLOUD video diagnostic", report),
            )
            true
        }.getOrDefault(false)
    }
}
