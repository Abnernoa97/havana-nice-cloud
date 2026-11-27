package com.havananice.cloud

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.provider.OpenableColumns
import android.os.Build
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.ValueCallback
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.ActivityCompat
import androidx.work.WorkManager

class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private var pendingFolderKey: String? = null
    private var pendingFolderName: String = "RAÍZ"
    // AUDIO uses one WebView HTML file callback. The photo/video queue stays separate.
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

        VideoDiagnostics.install(this)
        VideoDiagnostics.capturePreviousProcessExit(this)
        VideoDiagnostics.mark(this, "app:main_onCreate")

        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            flush()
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
            webViewClient = WebViewClient()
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

        setContentView(webView)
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

    override fun onDestroy() {
        // On cancel, destroy or replacement, a file chooser callback is resolved once.
        pendingAudioFileCallback?.onReceiveValue(null)
        pendingAudioFileCallback = null
        super.onDestroy()
    }

    override fun onPause() {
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
