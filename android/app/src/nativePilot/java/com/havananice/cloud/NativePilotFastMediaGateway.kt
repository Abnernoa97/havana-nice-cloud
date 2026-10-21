package com.havananice.cloud

import android.app.Activity
import android.os.Build
import android.view.ViewGroup
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout

/**
 * EXPERIMENTAL BASELINE FOR PR #39, nativePilot ONLY.
 *
 * Real Vivo testing showed nativePilot thumbnails/preview take 13-15 s to
 * first draw, compared with <=1 s on the unchanged official WebView. The
 * frozen NativeGalleryWebViewClient has an OkHttp readTimeout(12 s) and can
 * hold every cold image inside shouldInterceptRequest before WebView sees
 * it. For the NEXT physical comparison, bypass interception and allow the
 * original authenticated browser/Service Worker path to fetch media.
 *
 * The existing Canvas may remain in its WebView fallback on a cold cache;
 * this is intentional: prove fast visible pixels before optimizing Canvas.
 * Never touch Cloudflare, Drive, offline copies, user data or frozen sources.
 */
internal object NativePilotFastMediaGateway {
    fun isMediaRequest(request: WebResourceRequest?): Boolean {
        if (request == null || request.isForMainFrame || request.method != "GET") return false
        return request.url.encodedPath?.matches(
            Regex("^/api/media/[^/]+/(?:thumbnail|preview)$")
        ) == true
    }

    fun install(activity: Activity): Boolean {
        if (activity !is MainActivity || !BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
            return false
        }
        val content = activity.findViewById<ViewGroup>(android.R.id.content)
            ?: return false
        val root = content.getChildAt(0) as? FrameLayout ?: return false
        val webView = root.getChildAt(0) as? WebView ?: return false
        val previous = webView.webViewClient
        if (previous !is NativeGalleryWebViewClient) return false

        // Keep the frozen injection and normal page lifecycle untouched.
        // Its exact image GET path is the only operation bypassed, so a cold
        // media response never waits 12 seconds inside the native interceptor.
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?,
            ): WebResourceResponse? =
                if (isMediaRequest(request)) null
                else previous.shouldInterceptRequest(view, request)

            override fun onPageFinished(view: WebView?, url: String?) {
                previous.onPageFinished(view, url)
            }
        }

        // MainActivity also registered a worker-level interceptor. That
        // independent path must be bypassed or the same 12-second stall may
        // still occur. Returning null is Android's documented pass-through.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            runCatching {
                ServiceWorkerController.getInstance().setServiceWorkerClient(
                    object : ServiceWorkerClient() {
                        override fun shouldInterceptRequest(
                            request: WebResourceRequest?,
                        ): WebResourceResponse? = null
                    },
                )
            }
        }
        return true
    }
}
