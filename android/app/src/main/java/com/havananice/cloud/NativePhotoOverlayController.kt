package com.havananice.cloud

import android.app.Activity
import android.graphics.Canvas
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.FrameLayout
import java.util.concurrent.Future

/**
 * Draws Android photo pixels on top of the WebView viewer while React keeps
 * ownership of the ORIGINAL title, counter, close, details, download, delete
 * and history controls. No alternate visual toolbar or new screens.
 *
 * The bitmap engine reads only existing authenticated preview cache bytes.
 * A cache miss leaves the original viewer visible, with ZERO extra requests.
 */
internal class NativePhotoOverlayController(
    private val activity: Activity,
    private val root: FrameLayout,
    private val webView: WebView,
) {
    private val engine = NativePhotoBitmapEngine(activity.applicationContext)
    private val surface = object : NativePhotoGestureView(activity) {
        private var visibleTopFraction = 0.0
        private var visibleBottomFraction = 0.0
        private var gestureOwnedByWeb = false

        fun setChromeFractions(top: Double, bottom: Double) {
            visibleTopFraction = top
            visibleBottomFraction = bottom
            invalidate()
        }

        override fun onDraw(canvas: Canvas) {
            canvas.save()
            // Use actual React toolbar bounds rather than guessed dp heights.
            // If geometry cannot be measured, Android never activates.
            val top = (height * visibleTopFraction).toInt().coerceIn(0, height)
            val bottom = (height * visibleBottomFraction).toInt().coerceIn(0, height)
            canvas.clipRect(0, top, width, (height - bottom).coerceAtLeast(top))
            super.onDraw(canvas)
            canvas.restore()
        }

        override fun onTouchEvent(event: MotionEvent): Boolean {
            if (event.actionMasked == MotionEvent.ACTION_DOWN) {
                // Returning false here does NOT cause Android to redeliver the
                // touch to a sibling WebView. Forward the COMPLETE gesture,
                // using shared full-screen parent coordinates instead.
                gestureOwnedByWeb = NativePhotoChromeTouchPolicy.shouldPassToWeb(
                    event.y, height, visibleTopFraction, visibleBottomFraction,
                )
            }
            val useWeb = gestureOwnedByWeb
            val handled = if (useWeb) {
                webView.dispatchTouchEvent(event)
            } else {
                super.onTouchEvent(event)
            }
            if (event.actionMasked == MotionEvent.ACTION_UP ||
                event.actionMasked == MotionEvent.ACTION_CANCEL) {
                gestureOwnedByWeb = false
            }
            return handled || useWeb
        }
    }
    private var generation = 0L
    private var pending: Future<*>? = null
    private var url: String? = null
    private var active = false

    init {
        surface.visibility = View.GONE
        surface.onSwipe = { direction ->
            emit("hn-native-photo-swipe", "{\"direction\":" + direction + "}")
        }
        surface.onTapChrome = { emit("hn-native-photo-tap", "{}") }
        surface.onZoomChanged = { scale ->
            emit("hn-native-photo-zoom", "{\"zoomed\":" + (scale > 1.01f) + "}")
        }
        root.addView(surface, FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        ))
    }

    fun show(
        exactPreviewUrl: String,
        cssViewportHeight: Double,
        cssTop: Double,
        cssBottom: Double,
    ) {
        // Dimensions originate from actual existing WebView elements and
        // are independently range-checked by the JS interface.
        if (cssViewportHeight <= 0) return
        surface.setChromeFractions(
            cssTop / cssViewportHeight, cssBottom / cssViewportHeight,
        )
        generation++
        pending?.cancel(true)
        pending = null
        deactivate()
        val token = generation
        url = exactPreviewUrl
        pending = engine.requestCachedPreview(exactPreviewUrl) { bitmap ->
            if (token != generation || url != exactPreviewUrl) return@requestCachedPreview
            if (bitmap == null || activity.isFinishing || activity.isDestroyed) return@requestCachedPreview
            surface.show(bitmap)
            active = true
            surface.visibility = View.VISIBLE
            emit("hn-native-photo-ready", "{\"active\":true}")
        }
    }

    fun hide() {
        generation++
        pending?.cancel(true)
        pending = null
        url = null
        deactivate()
    }

    private fun deactivate() {
        if (active) emit("hn-native-photo-ready", "{\"active\":false}")
        active = false
        surface.visibility = View.GONE
        surface.show(null)
    }

    private fun emit(event: String, json: String) {
        // Event names and JSON keys are hardcoded; no user input is evaluated.
        webView.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('$event', {detail:$json}));",
            null,
        )
    }

    /** Never erase the official/offline libraries. Only pilot image bytes. */
    fun revokeSessionOnExplicitLogout() {
        hide()
        engine.evictDecodedPrivateImages()
        val cookieHeader = runCatching {
            android.webkit.CookieManager.getInstance().getCookie(AppConfig.BASE_URL)
        }.getOrNull().orEmpty()
        NativeGalleryImageStore.get(activity.applicationContext)
            .revokeAndErasePilotImageEntries(cookieHeader)
    }

    /** App background: lock the display and RAM, retain private disk entries. */
    fun suspendPrivateImageDisplay() {
        hide()
        engine.evictDecodedPrivateImages()
        NativeGalleryImageStore.get(activity.applicationContext)
            .suspendAuthorization()
    }

    fun release() {
        hide()
        root.removeView(surface)
        engine.release()
    }
}
