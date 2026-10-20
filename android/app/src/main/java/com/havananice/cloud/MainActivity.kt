package com.havananice.cloud

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.ServiceWorkerController
import android.webkit.ServiceWorkerClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.FrameLayout
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.ActivityCompat
import androidx.work.WorkManager
import java.util.UUID

class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private var nativePhotoOverlay: NativePhotoOverlayController? = null
    private val nativePhotoSecret = UUID.randomUUID().toString()
    private var pendingFolderKey: String? = null
    private var pendingFolderName: String = "RAÍZ"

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

        VideoDiagnostics.install(this)
        VideoDiagnostics.capturePreviousProcessExit(this)
        VideoDiagnostics.mark(this, "app:main_onCreate")

        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            flush()
        }

        val nativeGalleryClient = NativeGalleryWebViewClient(applicationContext, nativePhotoSecret)
        // Android's Service Worker may fetch the exact same thumbnail URLs.
        // The pilot routes those requests through the SAME protected native
        // engine; official debug/release builds never install this hook.
        if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            runCatching {
                ServiceWorkerController.getInstance().setServiceWorkerClient(
                    object : ServiceWorkerClient() {
                        override fun shouldInterceptRequest(
                            request: WebResourceRequest?,
                        ): WebResourceResponse? =
                            nativeGalleryClient.interceptThumbnail(request)
                    },
                )
            }
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.rgb(8, 8, 8))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.mediaPlaybackRequiresUserGesture = true
            settings.allowFileAccess = true
            settings.allowContentAccess = true
            webChromeClient = WebChromeClient()
            webViewClient = nativeGalleryClient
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
            if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
                addJavascriptInterface(
                    NativePhotoBridge(this@MainActivity, nativePhotoSecret),
                    "HavanaNativePhotos",
                )
            }
        }

        // The official Android app keeps the ORIGINAL single-WebView layout.
        // Only the separate nativePilot can overlay cached Android bitmap
        // pixels; WebView retains its exact viewer controls and CSS.
        if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
            val photoRoot = FrameLayout(this)
            photoRoot.addView(
                webView,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT,
                ),
            )
            nativePhotoOverlay = NativePhotoOverlayController(
                this, photoRoot, webView,
            )
            setContentView(photoRoot)
        } else {
            setContentView(webView)
        }
        webView.loadUrl(AppConfig.BASE_URL)
        UploadScheduler.ensureRunning(this)

        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ActivityCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS,
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            ActivityCompat.requestPermissions(
                this,
                arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                9701,
            )
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        finish()
                    }
                }
            },
        )
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) {
            UploadScheduler.ensureRunning(this)
            notifyWebStatus()
            notifyDiagnostics()
        }
    }

    override fun onPause() {
        // Hide private decoded pixels immediately when the pilot is sent to
        // the background; WebView's original viewer remains unaffected.
        if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
            nativePhotoOverlay?.suspendPrivateImageDisplay()
        }
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onStop() {
        CookieManager.getInstance().flush()
        super.onStop()
    }

    fun openNativePicker(folderKey: String?, folderName: String) {
        pendingFolderKey = folderKey
        pendingFolderName = folderName
        picker.launch(arrayOf("image/*", "video/*"))
    }

    fun cancelNativeUploads() {
        WorkManager.getInstance(this).cancelUniqueWork(AppConfig.UPLOAD_WORK_NAME)
    }

    fun openNativeVideoViewer(payload: String) {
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

    // Calls from NativePhotoBridge arrive on the Android UI thread.
    fun showNativePhotoPreview(
        url: String,
        cssViewportHeight: Double,
        cssTop: Double,
        cssBottom: Double,
    ) {
        if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) return
        nativePhotoOverlay?.show(url, cssViewportHeight, cssTop, cssBottom)
    }

    fun hideNativePhotoPreview() {
        if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) return
        nativePhotoOverlay?.hide()
    }

    fun revokeNativePhotoSessionOnLogout() {
        if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) return
        nativePhotoOverlay?.revokeSessionOnExplicitLogout()
    }

    override fun onDestroy() {
        nativePhotoOverlay?.release()
        nativePhotoOverlay = null
        super.onDestroy()
    }

    fun notifyWebStatus() {
        if (!::webView.isInitialized) return
        webView.evaluateJavascript(
            "window.dispatchEvent(new Event('hn-native-upload-status'));",
            null,
        )
    }

    private fun notifyDiagnostics() {
        if (!::webView.isInitialized) return
        webView.evaluateJavascript(
            "window.dispatchEvent(new Event('hn-native-diagnostics'));",
            null,
        )
    }
}
