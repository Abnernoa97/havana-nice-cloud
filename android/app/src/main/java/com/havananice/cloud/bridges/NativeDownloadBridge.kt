package com.havananice.cloud

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import org.json.JSONObject

class NativeDownloadBridge(
    private val context: MainActivity,
) {
    @JavascriptInterface
    fun isAvailable(): Boolean = context.isTrustedNativePage()

    @JavascriptInterface
    fun downloadItems(payload: String): Int {
        val generation = context.trustedNativePageGeneration() ?: return 0
        val root = runCatching { JSONObject(payload) }.getOrNull() ?: return 0
        val items = root.optJSONArray("items") ?: return 0
        val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        var queued = 0

        for (index in 0 until items.length()) {
            if (!context.isCurrentNativePage(generation)) break
            val item = items.optJSONObject(index) ?: continue
            val rawUrl = item.optString("url").trim()
            val rawName = item.optString("name").trim()
            val mimeType = item.optString("mimeType").trim()

            if (rawUrl.isBlank() || rawName.isBlank()) continue

            val url = NativeUrlPolicy.mediaUrl(rawUrl, allowAudio = true, downloadOnly = true) ?: continue

            val safeName = sanitizeFileName(rawName)
            val request = runCatching { DownloadManager.Request(Uri.parse(url))
                .setTitle(safeName)
                .setDescription("HAVANA NICE CLOUD")
                .setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED,
                )
                .setAllowedOverMetered(true)
                .setAllowedOverRoaming(true)
                .setDestinationInExternalPublicDir(
                    Environment.DIRECTORY_DOWNLOADS,
                    safeName,
                ) }.getOrNull() ?: continue

            if (mimeType.isNotBlank()) {
                request.setMimeType(mimeType)
            }

            val cookie = CookieManager.getInstance().getCookie(url)
            if (!cookie.isNullOrBlank()) {
                request.addRequestHeader("Cookie", cookie)
            }
            request.addRequestHeader("User-Agent", "HAVANA NICE CLOUD Android")

            // Do not enqueue additional files after navigation invalidates this batch.
            if (!context.isCurrentNativePage(generation)) break
            runCatching {
                manager.enqueue(request)
            }.onSuccess {
                queued += 1
            }
        }

        return queued
    }

    private fun sanitizeFileName(value: String): String {
        val cleaned = value
            .replace(Regex("[\\/:*?\"<>|\\r\\n]+"), "_")
            .trim()
            .take(180)

        return cleaned.takeUnless { it.isBlank() || it == "." || it == ".." } ?: "HAVANA-NICE-CLOUD"
    }
}
