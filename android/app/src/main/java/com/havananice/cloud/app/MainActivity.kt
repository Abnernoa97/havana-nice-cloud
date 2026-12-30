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
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.ActivityCompat

class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private var photoMessages: NativePhotoMessages? = null
    @Volatile private var trustedPage = false
    @Volatile private var nativePageGeneration = 0L
    private var rendererAvailable = false
    private var lastRendererRecovery = -60_001L
    private var originalReconnect: NativeOriginalReconnect? = null
    private val entryExecutor=java.util.concurrent.Executors.newSingleThreadExecutor()
    @Volatile private var nativeEntryGeneration=0L
    private var nativeEntryLanding=false
    private var nativeEntryChecking=false
    private var nativeEntryResumed=false
    private var nativeEntryAutoOpen=false
    private var nativeEntryLaunchPending=false
    private var nativeEntryDenied=false
    private var nativeEntryDeviceOwned=false
    private var nativeEnrollmentStop:NativePhotoCancellation?=null
    private var nativeEnrollmentPassword:CharArray?=null
    private var nativeEnrollmentView:NativeEnrollmentView?=null
    private var nativeEnrollmentRetryOnResume=false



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

    // Stable explicit key, independent of the document pickers' registration order.
    private val nativeLibraryLauncher=activityResultRegistry.register("hn.offline.library",this,ActivityResultContracts.StartActivityForResult()) { result ->
        nativeEntryLaunchPending=false
        nativeEntryAutoOpen=false
        // Cerrar or system Back in the offline library closes this task,
        // rather than exposing a second home screen or an old web page.
        if(NativePhotoQueueFeature.ENABLED&&nativeEntryLanding&&!isFinishing){
            if(!isOfflineNow()&&result.resultCode==RESULT_OK)restoreCloudSurface()
            else if(nativeEntryDeviceOwned||isOfflineNow())finish()
            else chooseStartupSurface()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        documentPickers.restore(savedInstanceState)

        VideoDiagnostics.install(this)
        VideoDiagnostics.capturePreviousProcessExit(this)
        VideoDiagnostics.mark(this, "app:main_onCreate")

        nativeEntryLaunchPending=savedInstanceState?.getBoolean("nativeLibraryLaunchPending") == true
        if(NativePhotoQueueFeature.ENABLED&&nativeEntryLaunchPending)showNativeChecking()
        else if(NativePhotoQueueFeature.ENABLED)chooseStartupSurface()
        else createCloudWebView()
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
                if (!nativeEntryLanding && rendererAvailable && webView.canGoBack()) webView.goBack()
                else if (!moveTaskToBack(true)) finish()
            }
        })
    }

    /** No validated network means local mode. A failed connectivity probe
     * also fails closed; it must not force an offline user into web login. */
    private fun isOfflineNow():Boolean=runCatching {
        NativeOfflineNetwork(this).connectionIdentity()==null
    }.getOrDefault(true)

    /** One entry for cold start and returning from the foreground/background.
     * The proof check stays off the main thread; the library independently
     * revalidates the proof before displaying any catalog data or pixels. */
    private fun chooseStartupSurface() {
        if(nativeEntryChecking||nativeEntryLaunchPending||isFinishing||isDestroyed)return
        val ticket=++nativeEntryGeneration
        nativeEntryChecking=true
        nativeEntryAutoOpen=false
        showNativeChecking()
        entryExecutor.execute {
            val app=applicationContext
            NativeOfflineAccess.promoteLegacy(app)
            val offer=NativeOfflineLibrary.canOffer(app)
            val deviceOwned=offer&&runCatching{NativeOfflineAccess.nativeReaderProof(app)!=null}.getOrDefault(false)
            val hasCredential=runCatching{NativeDeviceCredential.recordWitness(app)!=null}.getOrDefault(false)
            val disabled=runCatching{NativeOfflinePreferences.read(app)?.enabled==false}.getOrDefault(true)
            runOnUiThread {
                if(ticket!=nativeEntryGeneration||isFinishing||isDestroyed)return@runOnUiThread
                nativeEntryChecking=false
                nativeEntryDeviceOwned=deviceOwned
                if(offer&&(deviceOwned||isOfflineNow())){
                    if(nativeEntryResumed)openNativeLibrary() else nativeEntryAutoOpen=true
                }else if(isOfflineNow())showNativeLanding(false)
                else showNativeEnrollment(hasCredential,disabled)
            }
        }
    }

    private fun clearEnrollmentView(){
        nativeEnrollmentView?.clearPassword()
        nativeEnrollmentView=null
    }

    private fun showNativeChecking(message:String="Verificando biblioteca local…"){
        clearEnrollmentView()
        nativeEntryLanding=true
        nativeEntryDenied=false
        setContentView(android.widget.TextView(this).apply{
            text=message;gravity=android.view.Gravity.CENTER;textSize=18f
        })
    }

    private fun showNativeLanding(offer:Boolean){
        clearEnrollmentView()
        nativeEntryLanding=true
        nativeEntryDenied=!offer
        setContentView(android.widget.LinearLayout(this).apply{
            orientation=android.widget.LinearLayout.VERTICAL
            gravity=android.view.Gravity.CENTER
            val pad=(24*resources.displayMetrics.density).toInt()
            setPadding(pad,pad,pad,pad)
            addView(android.widget.TextView(this@MainActivity).apply{
                text=if(offer)"HAVANA CLOUD · Biblioteca sin conexión"
                    else "Biblioteca local no autorizada. Conecta Internet para verificar tu sesión. No se borrarán las copias guardadas."
                textSize=20f
                gravity=android.view.Gravity.CENTER
            })
            addView(Button(this@MainActivity).apply{
                text=if(offer)"Abrir biblioteca local" else "Reintentar"
                setOnClickListener{if(offer)openNativeLibrary() else chooseStartupSurface()}
            })
            addView(Button(this@MainActivity).apply{
                text="Volver a la nube";setOnClickListener{resumeCloudFromLanding()}
            })
        })
    }

    /** Missing authorization is handled inside Android. The previous cloud
     * surface stays available only through an explicit user action. */
    private fun showNativeEnrollment(hasCredential:Boolean,disabled:Boolean,message:String?=null){
        clearEnrollmentView()
        nativeEntryLanding=true
        nativeEntryDenied=false
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        val view=NativeEnrollmentView(this,hasCredential,disabled,message,
            ::startNativeEnrollment,::resumeCloudFromLanding)
        nativeEnrollmentView=view
        setContentView(view)
    }

    private fun startNativeEnrollment(password:CharArray?){
        if(nativeEntryChecking||nativeEntryLaunchPending||!nativeEntryResumed||isFinishing||isDestroyed){
            password?.fill('\u0000');return
        }
        val ticket=++nativeEntryGeneration
        val stop=NativePhotoCancellation()
        nativeEnrollmentStop=stop
        nativeEnrollmentPassword=password
        nativeEntryChecking=true
        showNativeChecking("Verificando autorización…")
        entryExecutor.execute{
            val app=applicationContext
            val current={nativeEntryGeneration==ticket&&stop.running()}
            val outcome=if(password==null)NativeDeviceEnrollment.recover(app,stop,current)
                else NativeDeviceEnrollment.enroll(app,password,stop,current)
            val hasCredential=runCatching{NativeDeviceCredential.recordWitness(app)!=null}.getOrDefault(false)
            val disabled=runCatching{NativeOfflinePreferences.read(app)?.enabled==false}.getOrDefault(true)
            runOnUiThread{
                if(ticket!=nativeEntryGeneration||nativeEnrollmentStop!==stop||isFinishing||isDestroyed)return@runOnUiThread
                nativeEnrollmentStop=null
                nativeEnrollmentPassword?.fill('\u0000');nativeEnrollmentPassword=null
                nativeEntryChecking=false
                if(outcome==NativeDeviceEnrollment.Outcome.READY){
                    chooseStartupSurface()
                }else{
                    val message=when(outcome){
                        NativeDeviceEnrollment.Outcome.NEED_PASSWORD->"Introduce tu contraseña para autorizar este teléfono."
                        NativeDeviceEnrollment.Outcome.REJECTED->"Contraseña incorrecta. Intenta nuevamente."
                        NativeDeviceEnrollment.Outcome.RATE_LIMITED->"Demasiados intentos. Espera antes de reintentar."
                        NativeDeviceEnrollment.Outcome.OFFLINE->"Sin conexión. Las copias guardadas no se han borrado."
                        NativeDeviceEnrollment.Outcome.DISABLED->"El almacenamiento local está desactivado."
                        NativeDeviceEnrollment.Outcome.BUSY->"Otra operación local está en curso. Reintenta cuando termine."
                        else->"No se pudo verificar la biblioteca. Reintenta sin borrar tus copias."
                    }
                    showNativeEnrollment(hasCredential,disabled,message)
                }
            }
        }
    }

    private fun openNativeLibrary(){
        if(!NativePhotoQueueFeature.ENABLED||!nativeEntryLanding||nativeEntryChecking||
            !nativeEntryResumed||nativeEntryLaunchPending||isFinishing)return
        if(!isOfflineNow()&&!nativeEntryDeviceOwned){chooseStartupSurface();return}
        nativeEntryLaunchPending=true
        runCatching{nativeLibraryLauncher.launch(Intent(this,NativeOfflineLibraryActivity::class.java))}
            .onFailure{nativeEntryLaunchPending=false;showNativeLanding(true);VideoDiagnostics.recordThrowable(this,"native_library_launch_failure",it)}
    }

    private fun resumeCloudFromLanding(){
        if(!nativeEntryLanding||nativeEntryChecking||nativeEntryLaunchPending||isFinishing)return
        if(!isOfflineNow())restoreCloudSurface()
        else android.widget.Toast.makeText(this,"Recupera la conexión para volver a la nube.",android.widget.Toast.LENGTH_SHORT).show()
    }

    /** Preserve the existing online renderer when transitioning from a warm
     * launch. Do not reload it, clear cookies/storage or interrupt uploads. */
    private fun restoreCloudSurface(){
        clearEnrollmentView()
        window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        nativeEntryLanding=false
        nativeEntryDeviceOwned=false
        nativeEntryDenied=false
        nativeEntryAutoOpen=false
        if(rendererAvailable){
            (webView.parent as? android.view.ViewGroup)?.removeView(webView)
            setContentView(webView)
            resumeCloudRuntime()
        } else createCloudWebView()
    }

    /** A retained cloud Activity may become offline while in Recents or when
     * airplane mode is toggled from quick settings. Reevaluate on resume/focus. */
    private fun routeOfflineIfNeeded():Boolean {
        if(!NativePhotoQueueFeature.ENABLED)return false
        if(nativeEntryChecking||nativeEntryLaunchPending)return true
        if(nativeEntryLanding){
            if(nativeEntryDenied&&!isOfflineNow())chooseStartupSurface()
            return true
        }
        if(!isOfflineNow())return false
        chooseStartupSurface()
        return true
    }

    private fun createCloudWebView() {
        // Cookie persistence is handled on pause/close, never on the cold
        // launch critical path. Offline entry does not initialize a renderer.
        CookieManager.getInstance().setAcceptCookie(true)
        invalidateNativePage()
        rendererAvailable = false
        photoMessages = NativePhotoMessages(this)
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
        webView.loadUrl(AppConfig.BASE_URL)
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
        if (isFinishing || isDestroyed || nativeEntryLanding || routeOfflineIfNeeded()) return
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
        outState.putBoolean("nativeLibraryLaunchPending",nativeEntryLaunchPending)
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
        nativeEntryResumed=true
        if(nativeEnrollmentRetryOnResume){
            nativeEnrollmentRetryOnResume=false
            chooseStartupSurface()
        }
        if(nativeEntryAutoOpen){nativeEntryAutoOpen=false;openNativeLibrary()}
        if(!routeOfflineIfNeeded())resumeCloudRuntime()
    }

    override fun onWindowFocusChanged(hasFocus:Boolean){
        super.onWindowFocusChanged(hasFocus)
        if(hasFocus&&nativeEntryResumed)routeOfflineIfNeeded()
    }

    private fun resumeCloudRuntime(){
        if (rendererAvailable&&!nativeEntryLanding) {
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
        nativeEntryGeneration++
        nativeEnrollmentStop?.cancel()
        nativeEnrollmentStop=null
        nativeEnrollmentPassword?.fill('\u0000');nativeEnrollmentPassword=null
        clearEnrollmentView()
        entryExecutor.shutdownNow()
        if (rendererAvailable) {CookieManager.getInstance().flush();disposeWebView(webView)}
        super.onDestroy()
    }

    override fun onPause() {
        nativeEntryResumed=false
        nativeEnrollmentView?.clearPassword()
        if(nativeEnrollmentStop!=null){
            nativeEntryGeneration++
            nativeEnrollmentStop?.cancel()
            nativeEnrollmentStop=null
            nativeEnrollmentPassword?.fill('\u0000');nativeEnrollmentPassword=null
            nativeEntryChecking=false
            nativeEnrollmentRetryOnResume=true
        }
        if(rendererAvailable)CookieManager.getInstance().flush()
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


