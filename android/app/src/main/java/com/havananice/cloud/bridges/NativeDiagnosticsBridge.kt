package com.havananice.cloud

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.webkit.JavascriptInterface

class NativeDiagnosticsBridge(
    private val context: MainActivity,
) {
    @JavascriptInterface
    fun isAvailable(): Boolean = context.isTrustedNativePage()

    @JavascriptInterface
    fun getReport(): String {
        val generation = context.trustedNativePageGeneration() ?: return ""
        val report = VideoDiagnostics.getReport(context)
        return report.takeIf { context.isCurrentNativePage(generation) }.orEmpty()
    }

    @JavascriptInterface
    fun getPlaybackMetrics(): String {
        val generation = context.trustedNativePageGeneration() ?: return ""
        val report = VideoDiagnostics.playbackMetrics()
        return report.takeIf { context.isCurrentNativePage(generation) }.orEmpty()
    }

    @JavascriptInterface
    fun clearReport() {
        val generation = context.trustedNativePageGeneration() ?: return
        if (context.isCurrentNativePage(generation)) VideoDiagnostics.clearReport(context)
    }

    @JavascriptInterface
    fun copyReport(): Boolean {
        val generation = context.trustedNativePageGeneration() ?: return false
        val report = VideoDiagnostics.getReport(context)
        if (report.isBlank()) return false

        return runCatching {
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            if (!context.isCurrentNativePage(generation)) return false
            clipboard.setPrimaryClip(
                ClipData.newPlainText("HAVANA NICE CLOUD video diagnostic", report),
            )
            true
        }.getOrDefault(false)
    }
}
