package com.havananice.cloud

import android.graphics.Color
import android.webkit.WebSettings
import android.webkit.WebView

/** Configuration only; navigation, trust, file chooser and bridges remain in MainActivity. */
internal object NativeWebViewSettings {
    fun configure(view: WebView) = with(view) {
        setBackgroundColor(Color.rgb(8, 8, 8))
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mediaPlaybackRequiresUserGesture = true
        settings.allowFileAccess = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.allowContentAccess = true
    }
}
