package com.havananice.cloud

import android.net.Uri
import android.webkit.WebChromeClient

/** Only classifies the existing AUDIO chooser; no launcher, callback or trust state. */
internal object NativeAudioChooserPolicy {
    fun accepts(pageUrl: String?, fileChooserParams: WebChromeClient.FileChooserParams): Boolean {
        // Only the single-audio file input in React AUDIO is handled.
        // Do not intercept photos/videos, camera, folders or save dialogs.
        val wantsAudio = fileChooserParams.acceptTypes
            .flatMap { it.split(',') }
            .any { type ->
                type.trim().lowercase() in setOf(
                    ".mp3", "audio/mpeg", "audio/mp3", "audio/x-mpeg",
                    ".m4a", "audio/mp4", "audio/x-m4a", "audio/m4a", "audio/aac",
                )
            }
        val currentUrl = Uri.parse(pageUrl.orEmpty())
        val trustedHost = Uri.parse(AppConfig.BASE_URL).host
        if (!wantsAudio || fileChooserParams.mode != WebChromeClient.FileChooserParams.MODE_OPEN ||
            fileChooserParams.isCaptureEnabled ||
            currentUrl.scheme != "https" || currentUrl.host != trustedHost
        ) return false
        return true
    }
}
