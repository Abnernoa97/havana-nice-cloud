package com.havananice.cloud

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.provider.OpenableColumns
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebResourceRequest
import android.webkit.RenderProcessGoneDetail
import android.widget.Button
import android.webkit.ValueCallback
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.ActivityCompat

class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private var photoMessages: NativePhotoMessages? = null
    @Volatile private var trustedPage = false
    private var rendererAvailable = false
    private var lastRendererRecovery = -60_001L
    private var originalReconnect: NativeOriginalReconnect? = null

    fun isTrustedNativePage(): Boolean = trustedPage
    private var pendingFolderKey: String? = null
    private var pendingFolderName: String = "RAÍZ"
    // Retain the legacy HTML chooser for older web deployments.
    private var pendingNativeAudioFolderKey: String? = null
    private var pendingNativeAudioFolderName: String = "AUDIO"
    private val nativeAudioPicker = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments(),
    ) { uris ->
        if (uris.isEmpty()) return@registerForActivityResult
        val granted = uris.distinct().filter { uri ->
            uri.scheme == "content" && runCatching {
                contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                true
            }.getOrDefault(false)
        }
        val added = UploadStore.enqueueBatch(this, granted, pendingNativeAudioFolderKey,
            pendingNativeAudioFolderName, category = "audio")
        if (added > 0) {
            UploadScheduler.enqueue(this)
            notifyWebStatus()
        }
        if (added < uris.distinct().size) Toast.makeText(this,
            "AUDIO: solo MP3 o M4A válidos de hasta 3 GB, con permiso de lectura.", Toast.LENGTH_LONG).show()
    }

    private var pendingAudioFileCallback: ValueCallback<Array<Uri>>? = null

    private val audioPicker = registerForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        val callback = pendingAudioFileCallback
        pendingAudioFileCallback = null
        if (callback == null) return@registerForActivityResult

        // SAF results can come from third-party providers: return only
        // content:// documents with a confirmed .mp3 or .m4a display name.
        val safeUri = uri?.takeIf { it.scheme == "content" }?.takeIf { document ->
            runCatching {
                contentResolver.query(
                    document,
                    arrayOf(OpenableColumns.DISPLAY_NAME),
                    null, null, null,
                )?.use { cursor ->
                    val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    cursor.moveToFirst() && index >= 0 &&
                        cursor.getString(index)?.let { name ->
                            name.endsWith(".mp3", ignoreCase = true) || name.endsWith(".m4a", ignoreCase = true)
                        } == true
                } == true
            }.getOrDefault(false)
        }
        callback.onReceiveValue(safeUri?.let { arrayOf(it) })
    }

    private val picker = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments(),
    ) { uris ->
        if (uris.isEmpty()) return@registerForActivityResult

        uris.forEach { uri ->
            runCatching {
                contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION,
                )
            }
        }

        val added = UploadStore.enqueueBatch(
            this,
            uris,
            pendingFolderKey,
            pendingFolderName,
        )

        if (added > 0) {
            UploadScheduler.enqueue(this)
            notifyWebStatus()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pendingFolderKey = savedInstanceState?.getString("galleryFolderKey")
        pendingFolderName = savedInstanceState?.getString("galleryFolderName") ?: "RAÍZ"
        pendingNativeAudioFolderKey = savedInstanceState?.getString("nativeAudioFolderKey")
        pendingNativeAudioFolderName = savedInstanceState?.getString("nativeAudioFolderName") ?: "AUDIO"

        VideoDiagnostics.install(this)
        VideoDiagnostics.capturePreviousProcessExit(this)
        VideoDiagnostics.mark(this, "app:main_onCreate")

        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            flush()
        }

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
                if (rendererAvailable && webView.canGoBack()) webView.goBack() else finish()
            }
        })
    }

    private fun createCloudWebView() {
        trustedPage = false
        rendererAvailable = false
        photoMessages = NativePhotoMessages(this)
        webView = WebView(this).apply {
            setBackgroundColor(Color.rgb(8, 8, 8))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.mediaPlaybackRequiresUserGesture = true
            settings.allowFileAccess = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.allowContentAccess = true
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    webView: WebView,
                    filePathCallback: ValueCallback<Array<Uri>>,
                    fileChooserParams: FileChooserParams,
                ): Boolean {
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
                    val currentUrl = Uri.parse(webView.url.orEmpty())
                    val trustedHost = Uri.parse(AppConfig.BASE_URL).host
                    if (!wantsAudio || fileChooserParams.mode != FileChooserParams.MODE_OPEN ||
                        fileChooserParams.isCaptureEnabled ||
                        currentUrl.scheme != "https" || currentUrl.host != trustedHost
                    ) return false

                    pendingAudioFileCallback?.onReceiveValue(null)
                    pendingAudioFileCallback = filePathCallback
                    runCatching { audioPicker.launch(arrayOf("audio/*")) }
                        .onFailure {
                            pendingAudioFileCallback = null
                            filePathCallback.onReceiveValue(null)
                        }
                    return true
                }
            }
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val url = request.url.toString()
                    if (!request.isForMainFrame) return false
                    if (NativeUrlPolicy.isCloudOrigin(url)) return false
                    // Keep Google's existing account authorization flow and its cookies.
                    // Privileged bridge calls are disabled while outside the Cloud origin.
                    if (NativeUrlPolicy.isGoogleAuthorization(url)) {
                        trustedPage = false
                        return false
                    }
                    if (request.hasGesture() && NativeUrlPolicy.isExternalHttps(url)) {
                        runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                    }
                    return true
                }

                override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                    if (view === webView) {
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
        webView.loadUrl(AppConfig.BASE_URL)
    }

    private fun disposeWebView(view: WebView) {
        photoMessages?.close()
        photoMessages = null
        trustedPage = false
        rendererAvailable = false
        pendingAudioFileCallback?.onReceiveValue(null)
        pendingAudioFileCallback = null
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
        outState.putString("galleryFolderKey", pendingFolderKey)
        outState.putString("galleryFolderName", pendingFolderName)
        outState.putString("nativeAudioFolderKey", pendingNativeAudioFolderKey)
        outState.putString("nativeAudioFolderName", pendingNativeAudioFolderName)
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
            UploadScheduler.ensureRunning(this)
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
        CookieManager.getInstance().flush()
        super.onStop()
    }

    fun openNativePicker(folderKey: String?, folderName: String) {
        if (!isTrustedNativePage()) return
        pendingFolderKey = folderKey
        pendingFolderName = folderName
        runCatching { picker.launch(arrayOf("image/*", "video/*")) }.onFailure {
            Toast.makeText(this, "No se pudo abrir el selector de galería.", Toast.LENGTH_LONG).show()
        }
    }

    fun openNativeAudioPicker(folderKey: String?, folderName: String) {
        if (!isTrustedNativePage()) return
        pendingNativeAudioFolderKey = folderKey
        pendingNativeAudioFolderName = folderName
        runCatching { nativeAudioPicker.launch(arrayOf("audio/*")) }.onFailure {
            Toast.makeText(this, "No se pudo abrir el selector de AUDIO.", Toast.LENGTH_LONG).show()
        }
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
