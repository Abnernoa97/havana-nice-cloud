package com.havananice.cloud

import android.app.Activity
import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.ProgressBar

/** Error surface and system-bar presentation only. Playback and lifecycle stay in NativeVideoActivity. */
internal object NativeVideoPresentation {
    fun showLoadingUi(activity: Activity, dp: (Int) -> Int) {
        val root = FrameLayout(activity).apply {
            setBackgroundColor(Color.BLACK)
        }

        val loading = ProgressBar(activity).apply {
            isIndeterminate = true
        }

        root.addView(
            loading,
            FrameLayout.LayoutParams(dp(46), dp(46), Gravity.CENTER),
        )

        activity.setContentView(root)
    }

    fun showFatalError(activity: Activity, error: Throwable, dp: (Int) -> Int) {
        val root = FrameLayout(activity).apply {
            setBackgroundColor(Color.BLACK)
        }

        val message = TextView(activity).apply {
            text = buildString {
                append("NO SE PUDO ABRIR EL VIDEO\n\n")
                append(error.javaClass.simpleName)
                error.message?.takeIf { it.isNotBlank() }?.let {
                    append("\n")
                    append(it.take(700))
                }
            }
            setTextColor(Color.WHITE)
            textSize = 13f
            gravity = Gravity.CENTER
            setPadding(dp(28), dp(28), dp(28), dp(28))
        }

        val close = TextView(activity).apply {
            text = "VOLVER"
            setTextColor(Color.WHITE)
            textSize = 12f
            gravity = Gravity.CENTER
            setBackgroundColor(Color.argb(90, 255, 255, 255))
            setOnClickListener { activity.finish() }
        }

        root.addView(
            message,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )

        root.addView(
            close,
            FrameLayout.LayoutParams(dp(110), dp(44), Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply {
                bottomMargin = dp(28)
            },
        )

        activity.setContentView(root)
    }

    fun enterImmersiveMode(window: Window) {
        window.statusBarColor = Color.BLACK
        window.navigationBarColor = Color.BLACK

        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
            window.insetsController?.apply {
                hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                systemBarsBehavior =
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                )
        }
    }
}
