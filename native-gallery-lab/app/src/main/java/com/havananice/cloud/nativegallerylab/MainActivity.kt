package com.havananice.cloud.nativegallerylab

import android.graphics.Color as AndroidColor
import android.os.Bundle
import android.view.View
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent

/**
 * Deliberately separate from the production MainActivity and package.
 * No WebView, cookies, WorkManager, network, Google Drive or Cloudflare access.
 */
class MainActivity : ComponentActivity() {
    @Suppress("DEPRECATION")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = AndroidColor.rgb(247, 248, 250)
        window.navigationBarColor = AndroidColor.rgb(241, 234, 223)
        window.decorView.systemUiVisibility =
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        setContent { NativeGalleryLab() }
    }
}
