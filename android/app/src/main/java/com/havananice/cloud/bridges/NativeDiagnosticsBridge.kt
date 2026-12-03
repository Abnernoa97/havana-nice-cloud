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
    fun getReport(): String = if (context.isTrustedNativePage()) VideoDiagnostics.getReport(context) else ""

    @JavascriptInterface
    fun clearReport() {
        if (context.isTrustedNativePage()) VideoDiagnostics.clearReport(context)
    }

    @JavascriptInterface
    fun copyReport(): Boolean {
        if (!context.isTrustedNativePage()) return false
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
