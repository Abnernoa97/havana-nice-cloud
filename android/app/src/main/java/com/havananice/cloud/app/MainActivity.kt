package com.havananice.cloud

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebResourceRequest
import android.webkit.RenderProcessGoneDetail
import android.widget.Button
import android.webkit.ValueCallback
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.app.ActivityCompat

class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private var photoMessages: NativePhotoMessages? = null
    @Volatile private var trustedPage = false
    @Volatile private var nativePageGeneration = 0L
    private var rendererAvailable = false
    private var lastRendererRecovery = -60_001L
    private var originalReconnect: NativeOriginalReconnect? = null

    fun isTrustedNativePage(): Boolean = trustedPage

    /** Snapshot for synchronous legacy bridges without blocking the WebView thread. */
    internal fun trustedNativePageGeneration(): Long? {
        val generation = nativePageGeneration
        return generation.takeIf { isCurrentNativePage(it) }
    }

    internal fun isCurrentNativePage(generation: Long): Boolean =
        isTrustedNativePage() && nativePageGeneration == generation

    /** Capture trust before crossing threads and reject work from a previous page. */
    internal fun runForTrustedNativePage(action: () -> Unit) {
        val generation = nativePageGeneration
        if (!isTrustedNativePage()) return
        runOnUiThread {
            if (isTrustedNativePage() && nativePageGeneration == generation) action()
        }
    }

    private fun invalidateNativePage() {
        trustedPage = false
        nativePageGeneration++
    }
    private val documentPickers = NativeDocumentPickers(this, ::notifyWebStatus)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        documentPickers.restore(savedInstanceState)

        VideoDiagnostics.install(this)
        VideoDiagnostics.capturePreviousProcessExit(this)
        VideoDiagnostics.mark(this, "app:main_onCreate")

        // Keep cookie flushing off the launch critical path.
        CookieManager.getInstance().setAcceptCookie(true)

        createCloudWebView()
        UploadScheduler.ensureRunning(this)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ActivityCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
            !getPreferences(MODE_PRIVATE).getBoolean("notificationPrompted", false)
        ) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("notificationPrompted", true).apply()
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 9701)
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (rendererAvailable && webView.canGoBack()) webView.goBack()
                else if (!moveTaskToBack(true)) finish()
            }
        })
    }

    private fun createCloudWebView() {
        invalidateNativePage()
        rendererAvailable = false
        photoMessages = NativePhotoMessages(this)
        val shell = NativeCloudShell(applicationContext)
        shell.installServiceWorkerInterceptor()
        webView = WebView(this).apply {
            NativeWebViewSettings.configure(this)
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    webView: WebView,
                    filePathCallback: ValueCallback<Array<Uri>>,
                    fileChooserParams: FileChooserParams,
                ): Boolean {
                    if (!NativeAudioChooserPolicy.accepts(webView.url, fileChooserParams)) return false

                    documentPickers.chooseLegacyAudio(filePathCallback)
                    return true
                }
            }
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): android.webkit.WebResourceResponse? =
                    shell.intercept(request)
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val url = request.url.toString()
                    if (!request.isForMainFrame) return false
                    if (NativeUrlPolicy.isCloudOrigin(url)) return false
                    // Keep Google's existing account authorization flow and its cookies.
                    // Privileged bridge calls are disabled while outside the Cloud origin.
                    if (NativeUrlPolicy.isGoogleAuthorization(url)) {
                        invalidateNativePage()
                        return false
                    }
                    if (request.hasGesture() && NativeUrlPolicy.isExternalHttps(url)) {
                        runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                    }
                    return true
                }

                override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                    if (view === webView) {
                        invalidateNativePage()
                        photoMessages?.invalidatePage()
                        trustedPage = NativeUrlPolicy.isCloudOrigin(url.orEmpty())
                    }
                    super.onPageStarted(view, url, favicon)
                }

                override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                    if (view !== webView) {
                        view.destroy()
                        return true
                    }
                    recoverRenderer(view)
                    return true
                }
            }
            photoMessages?.attach(this)
            addJavascriptInterface(
                NativeUploadBridge(this@MainActivity),
                "HavanaNativeUploads",
            )
            addJavascriptInterface(
                NativeMediaBridge(this@MainActivity),
                "HavanaNativeMedia",
            )
            addJavascriptInterface(
                NativeDownloadBridge(this@MainActivity),
                "HavanaNativeDownloads",
            )
            addJavascriptInterface(
                NativeDiagnosticsBridge(this@MainActivity),
                "HavanaNativeDiagnostics",
            )
        }

        rendererAvailable = true
        setContentView(webView)
        shell.open(webView)
    }

    private fun disposeWebView(view: WebView) {
        invalidateNativePage()
        photoMessages?.close()
        photoMessages = null
        rendererAvailable = false
        documentPickers.cancelLegacyAudioCallback()
        (view.parent as? android.view.ViewGroup)?.removeView(view)
        view.destroy()
    }

    private fun recoverRenderer(view: WebView) {
        disposeWebView(view)
        val now = SystemClock.elapsedRealtime()
        VideoDiagnostics.mark(this, "app:webview_renderer_gone")
        if (isFinishing || isDestroyed) return
        if (now - lastRendererRecovery >= 60_000L) {
            lastRendererRecovery = now
            createCloudWebView()
        } else {
            // Stop repeated renderer-crash loops without deleting any app data.
            setContentView(Button(this).apply {
                text = "Reabrir HAVANA CLOUD"
                setOnClickListener {
                    lastRendererRecovery = SystemClock.elapsedRealtime()
                    createCloudWebView()
                }
            })
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        documentPickers.save(outState)
        super.onSaveInstanceState(outState)
    }

    override fun onStart() {
        super.onStart()
        // Activity base context is attached only AFTER construction. Optional
        // offline maintenance must never prevent the primary UI from opening.
        runCatching {
            val reconnect = originalReconnect ?: NativeOriginalReconnect(applicationContext).also {
                originalReconnect = it
            }
            reconnect.start()
        }.onFailure { VideoDiagnostics.recordThrowable(this, "original_reconnect_start_failure", it) }
    }

    override fun onResume() {
        super.onResume()
        if (rendererAvailable) {
            UploadScheduler.resumeVisible(this)
            photoMessages?.ensureRepairs()
            notifyWebStatus()
            notifyDiagnostics()
            // Wake only the authenticated-origin catalog lifecycle. No reload,
            // cache clearing or new native storage operation is required.
            if (trustedPage) webView.evaluateJavascript(
                "window.dispatchEvent(new Event('hn-native-catalog-resume'));",
                null,
            )
        }
    }

    override fun onDestroy() {
        if (rendererAvailable) disposeWebView(webView)
        CookieManager.getInstance().flush()
        super.onDestroy()
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onStop() {
        originalReconnect?.stop()
        super.onStop()
    }

    fun openNativePicker(folderKey: String?, folderName: String) {
        if (!isTrustedNativePage()) return
        documentPickers.openNativePicker(folderKey, folderName)
    }

    fun openNativeAudioPicker(folderKey: String?, folderName: String) {
        if (!isTrustedNativePage()) return
        documentPickers.openNativeAudioPicker(folderKey, folderName)
    }

    fun cancelNativeAudioUploads() {
        if (!isTrustedNativePage()) return
        UploadStore.cancelQueued(this, category = "audio")
        notifyWebStatus()
    }

    fun cancelNativeUploads() {
        if (!isTrustedNativePage()) return
        UploadStore.cancelQueued(this)
        notifyWebStatus()
    }

    fun openNativeVideoViewer(payload: String) {
        if (!isTrustedNativePage() || !NativeUrlPolicy.isValidVideoPlaylist(payload)) return
        val cookie = CookieManager.getInstance().getCookie(AppConfig.BASE_URL).orEmpty()
        VideoDiagnostics.mark(
            this,
            "video:launch_requested",
            "payloadChars=${payload.length};cookie=${if (cookie.isBlank()) "missing" else "present"}",
        )

        val intent = Intent(this, NativeVideoActivity::class.java).apply {
            putExtra(NativeVideoActivity.EXTRA_PAYLOAD, payload)
            putExtra(NativeVideoActivity.EXTRA_COOKIE, cookie)
        }

        runCatching {
            startActivity(intent)
        }.onFailure { error ->
            VideoDiagnostics.recordThrowable(this, "start_native_video_activity", error)
            throw error
        }
    }

    fun notifyWebStatus() {
        if (!rendererAvailable || !trustedPage) return
        webView.evaluateJavascript(
            "window.dispatchEvent(new Event('hn-native-upload-status'));",
            null,
        )
    }

    private fun notifyDiagnostics() {
        if (!rendererAvailable || !trustedPage) return
        webView.evaluateJavascript(
            "window.dispatchEvent(new Event('hn-native-diagnostics'));",
            null,
        )
    }
}
