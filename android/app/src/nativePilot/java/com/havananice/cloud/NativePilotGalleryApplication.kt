package com.havananice.cloud

import android.app.Activity
import android.app.Application
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.FrameLayout
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.Future

/**
 * Registered ONLY in the independent nativePilot manifest.
 *
 * MainActivity, its WebViewClient and its original React UI are frozen. This
 * lifecycle hook attaches a separate Android Canvas surface without editing
 * any shared Android or production sources. If the layout or ChromeClient
 * differs from the audited pilot, it leaves the original WebView untouched.
 */
class NativePilotGalleryApplication : Application() {
    private val hosts = mutableMapOf<Activity, NativePilotGalleryHost>()

    override fun onCreate() {
        super.onCreate()
        registerActivityLifecycleCallbacks(object : ActivityLifecycleCallbacks {
            override fun onActivityCreated(activity: Activity, state: Bundle?) {
                if (activity is MainActivity && BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
                    // Restore the official WebView network fetch path ONLY in
                    // nativePilot. The frozen 12-second blocking image gateway
                    // remains untouched for all other variants.
                    NativePilotFastMediaGateway.install(activity)
                    NativePilotGalleryHost.attach(activity)?.let { hosts[activity] = it }
                }
            }
            override fun onActivityStarted(activity: Activity) {}
            override fun onActivityResumed(activity: Activity) {
                hosts[activity]?.resumeVisiblePhoto()
            }
            override fun onActivityPaused(activity: Activity) {
                hosts[activity]?.suspendPrivateFrames()
            }
            override fun onActivityStopped(activity: Activity) {}
            override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) {}
            override fun onActivityDestroyed(activity: Activity) {
                hosts.remove(activity)?.release()
            }
        })
    }
}

/**
 * Pilot-only event host. Browser-to-native messages are authenticated by a
 * per-Activity nonce delivered to the verified top document, and the URLs
 * are admitted only by the strict preview policy. This is NOT a new HTTP
 * gateway: bitmap bytes come solely from the existing authenticated cache.
 */
internal class NativePilotGalleryHost private constructor(
    private val activity: MainActivity,
    private val root: FrameLayout,
    private val webView: WebView,
    private val previousChrome: WebChromeClient,
) {
    private val nonce = UUID.randomUUID().toString()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val lease = NativePilotSwipeWindowLease()
    private val engine = NativePhotoBitmapEngine(activity.applicationContext)
    private val surface = NativePilotPhotoSwipeView(activity)
    private val jobs = mutableListOf<Future<*>>()
    private var active = false
    private var visibleSelectedUrl: String? = null
    private var activeFrameEpoch: Long? = null
    private var released = false

    private fun trustedDocument(): Boolean {
        val base = Uri.parse(AppConfig.BASE_URL)
        val current = runCatching { Uri.parse(webView.url) }.getOrNull() ?: return false
        return current.scheme == "https" && current.host == base.host &&
            current.port == base.port && current.userInfo == null
    }

    private fun sendEvent(name: String, json: String) {
        if (released || !trustedDocument()) return
        // Fixed event identifiers, and fixed literal JSON only.
        webView.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('$name', {detail:$json}));",
            null,
        )
    }

    private fun hide() {
        val previousSelected = if (active) visibleSelectedUrl else null
        val previousEpoch = if (active) activeFrameEpoch else null
        lease.invalidate()
        jobs.forEach { it.cancel(true) }
        jobs.clear()
        // Mark inactive BEFORE resetting native gestures: reset callbacks
        // must not emit zoom events for an already-hidden viewer.
        active = false
        visibleSelectedUrl = null
        activeFrameEpoch = null
        surface.visibility = View.GONE
        surface.clearPrivateFrames()
        if (previousSelected != null && previousEpoch != null) {
            sendEvent(
                "hn-native-photo-ready",
                "{\"active\":false,\"pilot\":true,\"selected\":" +
                    JSONObject.quote(previousSelected) +
                    ",\"frameEpoch\":$previousEpoch}",
            )
        }
    }

    fun suspendPrivateFrames() {
        hide()
        engine.evictDecodedPrivateImages()
    }

    /** Activity resume is authoritative even when WebView visibilitychange
     * does not fire (e.g. Android dialogs or app switches). Invalidate the
     * prior private lease and let the pilot JS re-check the currently visible
     * React slide, its session, and the existing authenticated cache.
     */
    fun resumeVisiblePhoto() {
        sendEvent("hn-native-pilot-resume", "{}")
    }

    private fun onPilotConsole(message: ConsoleMessage): Boolean {
        val line = message.message() ?: return false
        if (line == "HN_NATIVE_PILOT_HELLO") {
            if (trustedDocument() && !released) {
                webView.post {
                    if (!released && trustedDocument()) {
                        // execute in TOP document, never inside a child iframe.
                        webView.evaluateJavascript(
                            "window.__hnNativePilotReceive && window.__hnNativePilotReceive(" +
                                JSONObject.quote(nonce) + ");", null,
                        )
                    }
                }
            }
            return true
        }
        val prefix = "HN_NATIVE_PILOT::"
        if (!line.startsWith(prefix)) return false
        val tail = line.removePrefix(prefix)
        val boundary = tail.indexOf("::")
        if (boundary <= 0 || boundary > 48 || tail.take(boundary) != nonce ||
            !trustedDocument() || released) return true
        val operation = tail.drop(boundary + 2)
        if (operation == "HIDE") {
            hide()
            return true
        }
        if (operation == "LOGOUT") {
            suspendPrivateFrames()
            return true
        }
        if (!operation.startsWith("WINDOW::") || operation.length > 7400) return true
        val objectValue = runCatching {
            JSONObject(operation.removePrefix("WINDOW::"))
        }.getOrNull() ?: return true
        val window = NativePilotSwipeWindowPolicy.validate(
            AppConfig.BASE_URL,
            objectValue.optString("selected", ""),
            objectValue.optString("previous", "").takeIf { it.isNotEmpty() },
            objectValue.optString("next", "").takeIf { it.isNotEmpty() },
            objectValue.optDouble("height", Double.NaN),
            objectValue.optDouble("top", Double.NaN),
            objectValue.optDouble("bottom", Double.NaN),
            viewerVisible = objectValue.optBoolean("viewerVisible", false),
            modalVisible = objectValue.optBoolean("modalVisible", true),
        )
        val frameEpochValue = objectValue.opt("frameEpoch") as? Number
        val frameEpoch = frameEpochValue?.toLong() ?: 0L
        // Reject epoch-free or malformed console messages, including a
        // fractional, negative or oversized integer. A URL alone cannot
        // distinguish closing and reopening the same photograph.
        if (window == null || frameEpoch !in 1L..2_147_483_646L ||
            frameEpochValue == null ||
            frameEpochValue.toDouble() != frameEpoch.toDouble()
        ) hide() else beginWindow(window, frameEpoch)
        return true
    }

    private fun beginWindow(
        window: NativePilotSwipeWindowPolicy.Window,
        frameEpoch: Long,
    ) {
        hide()
        val token = lease.begin(window)
        activeFrameEpoch = frameEpoch
        surface.setChromeFractions(window.topFraction, window.bottomFraction)

        // The selected photo is the ONLY prerequisite to mount the pilot.
        // Request it first; independent, authenticated neighbor reads start
        // only after that image is shown. All reads hit the existing PRIVATE
        // preview cache; no new network request, original or video is used.
        val totalBudget = 48L * 1024L * 1024L
        var decodedBytes = 0L
        var before: Bitmap? = null
        var after: Bitmap? = null

        fun isCurrent(url: String): Boolean =
            !released && activeFrameEpoch == frameEpoch && lease.accepts(token, url)

        fun requestNeighbor(url: String, isPrevious: Boolean) {
            engine.requestCachedPreview(url) { bitmap ->
                if (!isCurrent(url) || !active || bitmap == null) return@requestCachedPreview
                val bytes = bitmap.allocationByteCount.toLong()
                if (bytes <= 0L || decodedBytes + bytes > totalBudget) return@requestCachedPreview
                decodedBytes += bytes
                if (isPrevious) before = bitmap else after = bitmap
                // Does NOT rebind the selected frame, reset zoom or
                // interrupt a running native drag.
                surface.updateNeighborFrames(before, after)
            }?.let(jobs::add)
            // Null may mean a RAM-cache hit with a posted callback OR
            // a cache/session miss. Both leave this neighbor optional.
        }

        engine.requestCachedPreview(window.selected) { bitmap ->
            if (!isCurrent(window.selected)) return@requestCachedPreview
            if (bitmap == null ||
                bitmap.allocationByteCount <= 0 ||
                bitmap.allocationByteCount.toLong() > totalBudget
            ) {
                // No authorized local pixels: leave the old WebView viewer
                // completely untouched, without attempting network reads.
                hide()
                return@requestCachedPreview
            }

            decodedBytes = bitmap.allocationByteCount.toLong()
            surface.setExpectedNeighbors(
                window.previous != null,
                window.next != null,
            )
            surface.bindFrames(null, bitmap, null)
            visibleSelectedUrl = window.selected
            active = true
            surface.visibility = View.VISIBLE
            sendEvent(
                "hn-native-photo-ready",
                "{\"active\":true,\"pilot\":true,\"selected\":" +
                    JSONObject.quote(window.selected) +
                    ",\"frameEpoch\":$frameEpoch}",
            )

            // Never wait for neighbors before making the current
            // authenticated photo visible. Each neighbor is optional and
            // independently bounded; a cache miss routes that swipe to React.
            window.previous?.let { requestNeighbor(it, true) }
            window.next?.let { requestNeighbor(it, false) }
        }?.let(jobs::add)

        // requestCachedPreview may reject a stale/invalid session without
        // invoking its callback. Time out only if CURRENT is still absent.
        mainHandler.postDelayed({
            if (isCurrent(window.selected) && !active) hide()
        }, 1100L)
    }

    fun release() {
        hide()
        released = true
        engine.release()
        root.removeView(surface)
        if (webView.webChromeClient is NativePilotChromeClient) {
            webView.webChromeClient = previousChrome
        }
    }

    private inner class NativePilotChromeClient : WebChromeClient() {
        override fun onConsoleMessage(message: ConsoleMessage): Boolean =
            onPilotConsole(message) || previousChrome.onConsoleMessage(message)
    }

    private fun install() {
        surface.visibility = View.GONE
        surface.onMoveCommitted = { destination ->
            // Committing only follows a completed native Canvas gesture.
            // The existing React carousel performs the actual selection.
            val direction = when (destination) {
                NativePilotSwipePhysics.Destination.NEXT -> 1
                NativePilotSwipePhysics.Destination.PREVIOUS -> -1
                NativePilotSwipePhysics.Destination.CURRENT -> 0
            }
            val selected = visibleSelectedUrl
            val frameEpoch = activeFrameEpoch
            if (direction != 0 && active && selected != null && frameEpoch != null) {
                // Release private pixels before posting selection to the
                // existing WebView carousel. The JS handler validates BOTH
                // the current URL and the epoch before it moves the page.
                hide()
                sendEvent(
                    "hn-native-photo-swipe",
                    "{\"direction\":$direction,\"pilot\":true,\"selected\":" +
                        JSONObject.quote(selected) + ",\"frameEpoch\":$frameEpoch}",
                )
            }
        }
        surface.onChromeTouch = { event -> webView.dispatchTouchEvent(event) }
        surface.onPhotoTap = {
            val selected = visibleSelectedUrl
            val frameEpoch = activeFrameEpoch
            if (active && selected != null && frameEpoch != null) {
                sendEvent(
                    "hn-native-photo-tap",
                    "{\"pilot\":true,\"selected\":" + JSONObject.quote(selected) +
                        ",\"frameEpoch\":$frameEpoch}",
                )
            }
        }
        surface.onZoomChanged = { zoom ->
            val selected = visibleSelectedUrl
            val frameEpoch = activeFrameEpoch
            if (active && selected != null && frameEpoch != null) {
                sendEvent(
                    "hn-native-photo-zoom",
                    "{\"zoomed\":" + (zoom > 1.01f) +
                        ",\"pilot\":true,\"selected\":" + JSONObject.quote(selected) +
                        ",\"frameEpoch\":$frameEpoch}",
                )
            }
        }
        root.addView(surface, FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        ))
        webView.webChromeClient = NativePilotChromeClient()
    }

    companion object {
        fun attach(activity: MainActivity): NativePilotGalleryHost? {
            val content = activity.findViewById<ViewGroup>(android.R.id.content)
                ?: return null
            val root = content.getChildAt(0) as? FrameLayout ?: return null
            // A frozen MainActivity pilot has WebView + the original hidden
            // gesture overlay. Do not attach if this audited structure changes.
            if (root.childCount != 2) return null
            val webView = root.getChildAt(0) as? WebView ?: return null
            if (root.getChildAt(1) !is NativePhotoGestureView) return null
            val chrome = webView.webChromeClient ?: return null
            if (chrome.javaClass != WebChromeClient::class.java) return null
            return NativePilotGalleryHost(activity, root, webView, chrome)
                .also { it.install() }
        }
    }
}
