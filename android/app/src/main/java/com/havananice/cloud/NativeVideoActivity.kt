package com.havananice.cloud

import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.GestureDetector
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.SeekBar
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import org.json.JSONObject
import java.io.File
import java.io.ByteArrayOutputStream
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.Future
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.net.HttpURLConnection
import java.net.URL

@UnstableApi
class NativeVideoActivity : ComponentActivity() {
    private lateinit var player: ExoPlayer
    private lateinit var playerView: PlayerView
    private lateinit var posterView: ImageView
    private lateinit var buffering: ProgressBar
    private lateinit var playIndicator: TextView
    private lateinit var seekFeedback: TextView
    private lateinit var topBar: LinearLayout
    private lateinit var timeline: LinearLayout
    private lateinit var currentTime: TextView
    private lateinit var durationTime: TextView
    private lateinit var seekBar: SeekBar
    private lateinit var titleView: TextView
    private lateinit var counterView: TextView
    private lateinit var simpleCache: SimpleCache
    private lateinit var mediaSourceFactory: DefaultMediaSourceFactory

    private val handler = Handler(Looper.getMainLooper())
    private var userSeeking = false
    private var controlsVisible = true
    private var resumeOnStart = false
    private var firstFrameRendered = false
    private var playlistItems: List<NativeVideoItem> = emptyList()
    private var currentIndex = 0
    private var mediaCookie = ""
    private val softwareFallbackAttemptedKeys = mutableSetOf<String>()
    private val networkRecoveryAttemptedKeys = mutableSetOf<String>()
    private val nativeVideoTiming = NativeVideoStartupTiming()
    private val pilotPosterExecutor = ThreadPoolExecutor(
        1, 1, 10L, TimeUnit.SECONDS, ArrayBlockingQueue(1),
        ThreadPoolExecutor.DiscardOldestPolicy(),
    )
    private var pilotPosterRequest: Future<*>? = null
    @Volatile private var pilotPosterConnection: HttpURLConnection? = null

    private val hideControls = Runnable {
        if (::player.isInitialized && player.isPlaying) {
            setControlsVisible(false)
        }
    }

    private val clearSeekFeedback = Runnable {
        if (::seekFeedback.isInitialized) {
            seekFeedback.visibility = View.GONE
        }
    }

    private val progressUpdater = object : Runnable {
        override fun run() {
            runCatching { updateProgress() }
            handler.postDelayed(this, 200)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        VideoDiagnostics.install(this)
        VideoDiagnostics.mark(this, "video:onCreate")

        VideoDiagnostics.mark(this, "video:loading_ui_start")
        showLoadingUi()
        VideoDiagnostics.mark(this, "video:loading_ui_ready")

        safeEnterImmersiveMode("video:initial_immersive")

        runCatching {
            val payload = intent.getStringExtra(EXTRA_PAYLOAD).orEmpty()
            mediaCookie = intent.getStringExtra(EXTRA_COOKIE).orEmpty()
            VideoDiagnostics.mark(
                this,
                "video:payload_received",
                "chars=${payload.length};cookie=${if (mediaCookie.isBlank()) "missing" else "present"}",
            )
            val playlist = parsePlaylist(payload)
                ?: throw IllegalArgumentException("No llegó una lista de videos válida al reproductor.")

            playlistItems = playlist.items
            currentIndex = playlist.index
            val video = playlistItems[currentIndex]
            VideoDiagnostics.mark(
                this,
                "video:playlist_parsed",
                "count=${playlistItems.size};index=$currentIndex;name=${video.name.take(120)}",
            )

            val httpFactory = DefaultHttpDataSource.Factory()
                .setUserAgent("HAVANA NICE CLOUD Android")
                .setConnectTimeoutMs(15_000)
                .setReadTimeoutMs(45_000)
                .setAllowCrossProtocolRedirects(true)
                .setDefaultRequestProperties(
                    buildMap {
                        if (mediaCookie.isNotBlank()) put("Cookie", mediaCookie)
                        put("Accept-Encoding", "identity")
                    },
                )

            VideoDiagnostics.mark(this, "video:cache_opening")
            val pilotPrivateDir = if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
                NativeVideoCachePolicy.privateDirectoryName(mediaCookie)
            } else null
            if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED &&
                pilotPrivateDir == null) {
                // No verified session fingerprint: never persist segments
                // that could later be delivered to another anonymous user.
                mediaSourceFactory = DefaultMediaSourceFactory(httpFactory)
                VideoDiagnostics.mark(this, "video:pilot_cache_disabled_no_session")
            } else {
                val cacheDirectory = if (pilotPrivateDir != null) {
                    File(cacheDir, pilotPrivateDir)
                } else {
                    // OFFICIAL/legacy behavior is byte-for-byte equivalent:
                    // this branch is only exercised when the flag is OFF.
                    File(cacheDir, "hn_video_cache")
                }
                val capBytes = if (pilotPrivateDir != null) {
                    NativeVideoCachePolicy.MAX_PILOT_SESSION_BYTES
                } else 512L * 1024L * 1024L
                simpleCache = SimpleCache(
                    cacheDirectory,
                    LeastRecentlyUsedCacheEvictor(capBytes),
                    StandaloneDatabaseProvider(this),
                )
                val cacheFactory = CacheDataSource.Factory()
                    .setCache(simpleCache)
                    .setUpstreamDataSourceFactory(httpFactory)
                    .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
                mediaSourceFactory = DefaultMediaSourceFactory(cacheFactory)
                VideoDiagnostics.mark(
                    this, "video:cache_ready",
                    "pilotSessionScoped=${pilotPrivateDir != null};maxBytes=$capBytes",
                )
            }

            val loadControl = DefaultLoadControl.Builder()
                .setBufferDurationsMs(
                    15_000,
                    50_000,
                    750,
                    1_500,
                )
                .setBackBuffer(15_000, true)
                .build()

            VideoDiagnostics.mark(this, "video:player_building")
            player = buildPlayer(
                loadControl = loadControl,
                preferSoftwareDecoder = false,
            )
            VideoDiagnostics.mark(this, "video:player_ready")

            buildPlayerUi()
            VideoDiagnostics.mark(this, "video:ui_ready")
            loadPoster(video)

            attachPlayerListener()

            val startPosition = savedInstanceState?.getLong(STATE_POSITION, 0L) ?: 0L
            val savedIndex = savedInstanceState?.getInt(STATE_INDEX, currentIndex) ?: currentIndex
            currentIndex = savedIndex.coerceIn(0, playlistItems.lastIndex)
            val shouldPlay = savedInstanceState?.getBoolean(STATE_PLAYING, true) ?: true

            player.setMediaItems(
                playlistItems.map { item ->
                    MediaItem.Builder()
                        .setMediaId(item.key)
                        .setUri(item.url)
                        .build()
                },
                currentIndex,
                startPosition,
            )
            VideoDiagnostics.mark(
                this,
                "video:media_items_set",
                "count=${playlistItems.size};index=$currentIndex",
            )
            player.prepare()
            VideoDiagnostics.mark(this, "video:prepare_called")
            if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
                nativeVideoTiming.begin(SystemClock.elapsedRealtime())
            }
            player.playWhenReady = shouldPlay

            handler.post(progressUpdater)
            showControls(autoHide = true)
        }.onFailure { error ->
            VideoDiagnostics.recordThrowable(this, "video_onCreate_failure", error)
            showFatalError(error)
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    finish()
                }
            },
        )
    }

    private fun showLoadingUi() {
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
        }

        val loading = ProgressBar(this).apply {
            isIndeterminate = true
        }

        root.addView(
            loading,
            FrameLayout.LayoutParams(dp(46), dp(46), Gravity.CENTER),
        )

        setContentView(root)
    }

    // Android 16 on vivo V2333 has reported a MediaCodec.setOutputSurface
    // race against a codec already in the Released state. Restrict the
    // synchronous-codec workaround to this observed device, so all other
    // phones keep their existing playback performance.
    private fun needsSynchronousCodecWorkaround(): Boolean =
        android.os.Build.MANUFACTURER.equals("vivo", ignoreCase = true) &&
            android.os.Build.MODEL.equals("V2333", ignoreCase = true) &&
            android.os.Build.VERSION.SDK_INT >= 36

    private fun hasReleasedCodecSurfaceError(error: Throwable): Boolean {
        var cause: Throwable? = error
        var depth = 0
        while (cause != null && depth < 10) {
            val detail = cause.message.orEmpty()
            if (cause is IllegalStateException &&
                detail.contains("Released state", ignoreCase = true) &&
                (detail.contains("surface", ignoreCase = true) ||
                    detail.contains("setOutputSurface", ignoreCase = true))) {
                return true
            }
            cause = cause.cause
            depth += 1
        }
        return false
    }

    private fun buildPlayer(
        loadControl: DefaultLoadControl,
        preferSoftwareDecoder: Boolean,
    ): ExoPlayer {
        val renderersFactory = DefaultRenderersFactory(this)
            .setEnableDecoderFallback(true)
            .apply {
                if (needsSynchronousCodecWorkaround()) {
                    // Prevent asynchronous MediaCodec surface operations from
                    // racing with codec release on this affected vivo model.
                    forceDisableMediaCodecAsynchronousQueueing()
                }
                if (preferSoftwareDecoder) {
                    setMediaCodecSelector(MediaCodecSelector.PREFER_SOFTWARE)
                }
            }

        return ExoPlayer.Builder(this, renderersFactory)
            .setLoadControl(loadControl)
            .setMediaSourceFactory(mediaSourceFactory)
            .setSeekBackIncrementMs(10_000)
            .setSeekForwardIncrementMs(10_000)
            .build()
            .apply {
                setHandleAudioBecomingNoisy(true)
                setWakeMode(C.WAKE_MODE_NETWORK)
            }
    }

    private fun shouldTrySoftwareDecoderFallback(error: PlaybackException): Boolean {
        val item = playlistItems.getOrNull(currentIndex) ?: return false
        if (softwareFallbackAttemptedKeys.contains(item.key)) return false

        val decoderError = error.errorCode == PlaybackException.ERROR_CODE_DECODER_INIT_FAILED ||
            error.errorCode == PlaybackException.ERROR_CODE_DECODING_FAILED ||
            error.errorCode == PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES ||
            error.errorCode == PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED

        // This surfaces as "Unexpected runtime error", not a decoder error.
        // On the reported vivo, retry only once with a fresh synchronous
        // player and software decoder. Do not loop on other phones or errors.
        if (needsSynchronousCodecWorkaround() && hasReleasedCodecSurfaceError(error)) return true
        if (!decoderError) return false

        val message = buildString {
            append(error.message.orEmpty())
            var cause = error.cause
            var depth = 0
            while (cause != null && depth < 8) {
                append(' ')
                append(cause.javaClass.name)
                append(' ')
                append(cause.message.orEmpty())
                cause = cause.cause
                depth += 1
            }
        }

        return message.contains("MediaCodecVideo", ignoreCase = true) ||
            message.contains("video/", ignoreCase = true) ||
            message.contains("decoder", ignoreCase = true)
    }

    private fun retryWithSoftwareDecoder(error: PlaybackException) {
        val item = playlistItems.getOrNull(currentIndex) ?: run {
            showPlaybackError(error)
            return
        }

        softwareFallbackAttemptedKeys.add(item.key)
        val surfaceReleased = hasReleasedCodecSurfaceError(error)

        val retryIndex = player.currentMediaItemIndex
            .takeIf { it in playlistItems.indices }
            ?: currentIndex
        val retryPosition = player.currentPosition.coerceAtLeast(0L)
        val shouldPlay = player.playWhenReady || player.isPlaying

        VideoDiagnostics.mark(
            this,
            if (surfaceReleased) "video:released_surface_recovery" else "video:software_decoder_fallback",
            "index=${retryIndex};position=${retryPosition};errorCode=${error.errorCode};syncCodec=${needsSynchronousCodecWorkaround()}",
        )

        android.widget.Toast.makeText(
            this,
            "Probando modo compatible para este video…",
            android.widget.Toast.LENGTH_SHORT,
        ).show()

        runCatching {
            val oldPlayer = player
            playerView.player = null
            oldPlayer.release()

            val loadControl = DefaultLoadControl.Builder()
                .setBufferDurationsMs(
                    15_000,
                    50_000,
                    750,
                    1_500,
                )
                .setBackBuffer(15_000, true)
                .build()

            player = buildPlayer(
                loadControl = loadControl,
                preferSoftwareDecoder = true,
            )
            playerView.player = player
            attachPlayerListener()

            player.setMediaItems(
                playlistItems.map { video ->
                    MediaItem.Builder()
                        .setMediaId(video.key)
                        .setUri(video.url)
                        .build()
                },
                retryIndex,
                retryPosition,
            )
            currentIndex = retryIndex
            refreshVideoChrome()
            player.prepare()
            player.playWhenReady = shouldPlay
            VideoDiagnostics.mark(
                this,
                "video:decoder_recovery_prepared",
                "syncCodec=${needsSynchronousCodecWorkaround()};software=true",
            )
        }.onFailure { fallbackError ->
            VideoDiagnostics.recordThrowable(
                this,
                "video:software_decoder_fallback_failed",
                fallbackError,
            )
            showPlaybackError(fallbackError)
        }
    }

    /**
     * Collect only upstream status codes, never video URLs, cookies or IDs.
     * In the isolated pilot, transient 408/5xx responses can retry ONCE.
     * 401/403, 429 and device codec limitations are NOT network retries.
     */
    private fun videoHttpStatus(error: Throwable): Int? {
        var cause: Throwable? = error
        var depth = 0
        while (cause != null && depth < 12) {
            if (cause is HttpDataSource.InvalidResponseCodeException) {
                return cause.responseCode
            }
            cause = cause.cause
            depth++
        }
        return null
    }

    private fun videoRetryAfterHeader(error: Throwable): String? {
        var cause: Throwable? = error
        var depth = 0
        while (cause != null && depth < 12) {
            if (cause is HttpDataSource.InvalidResponseCodeException) {
                return cause.headerFields.entries.firstOrNull {
                    it.key.equals("retry-after", ignoreCase = true)
                }?.value?.firstOrNull()?.takeIf { it.isNotBlank() }
            }
            cause = cause.cause
            depth++
        }
        return null
    }

    private fun recoverTransientVideoOnce(error: PlaybackException): Boolean {
        if (!BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED || !::player.isInitialized) {
            return false
        }
        val video = playlistItems.getOrNull(currentIndex) ?: return false
        val previouslyAttempted = networkRecoveryAttemptedKeys.contains(video.key)
        val status = videoHttpStatus(error)
        val action = NativeVideoFailurePolicy.classify(
            httpStatus = status,
            diagnostic = error.message.orEmpty(),
            retryAlreadyAttempted = previouslyAttempted,
            retryAfterHeader = videoRetryAfterHeader(error),
        )
        VideoDiagnostics.mark(
            this,
            "video:native_failure_classified",
            "httpStatus=${status ?: 0};action=${action.name};retried=$previouslyAttempted",
        )
        if (action != NativeVideoFailurePolicy.Action.RETRY_NETWORK_ONCE) {
            return false
        }
        networkRecoveryAttemptedKeys.add(video.key)
        val desiredIndex = currentIndex
        val desiredPosition = player.currentPosition.coerceAtLeast(0L)
        val desiredPlayback = player.playWhenReady
        buffering.visibility = View.VISIBLE
        // Schedule AFTER the current player callback unwinds to avoid reentrant
        // ExoPlayer prepare() on an existing onPlayerError callback.
        handler.postDelayed({
            if (isFinishing || isDestroyed || !::player.isInitialized) {
                return@postDelayed
            }
            if (currentIndex != desiredIndex ||
                playlistItems.getOrNull(currentIndex)?.key != video.key) {
                return@postDelayed
            }
            runCatching {
                player.seekTo(desiredIndex, desiredPosition)
                player.prepare()
                if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
                    nativeVideoTiming.begin(SystemClock.elapsedRealtime())
                }
                player.playWhenReady = desiredPlayback
                VideoDiagnostics.mark(
                    this,
                    "video:network_recovery_prepared",
                    "status=${status ?: 0};once=true",
                )
            }.onFailure { failure ->
                VideoDiagnostics.recordThrowable(this, "video:network_recovery_failed", failure)
                showPlaybackError(failure)
            }
        }, 650L)
        return true
    }

    private fun attachPlayerListener() {
        player.addListener(
            object : Player.Listener {
                override fun onIsPlayingChanged(isPlaying: Boolean) {
                    runCatching {
                        playIndicator.text = if (isPlaying) "Ⅱ" else "▶"
                        if (isPlaying) {
                            scheduleControlsHide()
                        } else {
                            showControls(autoHide = false)
                        }
                    }
                }

                override fun onPlaybackStateChanged(playbackState: Int) {
                    runCatching {
                        val stateName = when (playbackState) {
                            Player.STATE_IDLE -> "idle"
                            Player.STATE_BUFFERING -> "buffering"
                            Player.STATE_READY -> "ready"
                            Player.STATE_ENDED -> "ended"
                            else -> "unknown"
                        }
                        VideoDiagnostics.mark(
                            this@NativeVideoActivity,
                            "video:playback_$stateName",
                        )

                        buffering.visibility =
                            if (playbackState == Player.STATE_BUFFERING) View.VISIBLE else View.GONE

                        if (playbackState == Player.STATE_READY) {
                            updateProgress()
                        }

                        if (playbackState == Player.STATE_ENDED) {
                            playIndicator.text = "↻"
                            showControls(autoHide = false)
                        }
                    }
                }

                override fun onRenderedFirstFrame() {
                    val latency = if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
                        nativeVideoTiming.firstFrame(SystemClock.elapsedRealtime())
                    } else null
                    VideoDiagnostics.mark(
                        this@NativeVideoActivity,
                        "video:first_frame",
                        if (latency != null) "pilot_startup_ms=$latency" else "",
                    )
                    firstFrameRendered = true
                    posterView.visibility = View.GONE
                }

                override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
                    VideoDiagnostics.mark(
                        this@NativeVideoActivity,
                        "video:item_transition",
                        "mediaId=${mediaItem?.mediaId.orEmpty()};reason=$reason",
                    )
                    currentIndex = player.currentMediaItemIndex.coerceIn(
                        0,
                        (playlistItems.size - 1).coerceAtLeast(0),
                    )
                    if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
                        nativeVideoTiming.begin(SystemClock.elapsedRealtime())
                    }
                    refreshVideoChrome()
                }

                override fun onPlayerError(error: PlaybackException) {
                    VideoDiagnostics.recordPlayerError(this@NativeVideoActivity, error)

                    if (recoverTransientVideoOnce(error)) return

                    if (shouldTrySoftwareDecoderFallback(error)) {
                        retryWithSoftwareDecoder(error)
                        return
                    }

                    showPlaybackError(error)
                }
            },
        )
    }
    private fun buildPlayerUi() {
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
        }

        posterView = ImageView(this).apply {
            setBackgroundColor(Color.BLACK)
            scaleType = ImageView.ScaleType.FIT_CENTER
        }

        root.addView(
            posterView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )

        playerView = PlayerView(this).apply {
            useController = false
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER)
            setShutterBackgroundColor(Color.TRANSPARENT)
            setBackgroundColor(Color.TRANSPARENT)
            player = this@NativeVideoActivity.player
            keepScreenOn = true
        }

        root.addView(
            playerView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )

        buffering = ProgressBar(this).apply {
            isIndeterminate = true
            visibility = View.VISIBLE
        }

        root.addView(
            buffering,
            FrameLayout.LayoutParams(dp(40), dp(40), Gravity.CENTER),
        )

        seekFeedback = TextView(this).apply {
            visibility = View.GONE
            gravity = Gravity.CENTER
            textSize = 14f
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.argb(135, 0, 0, 0))
            setPadding(dp(14), dp(8), dp(14), dp(8))
        }

        root.addView(
            seekFeedback,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER,
            ),
        )

        val gestureDetector = GestureDetector(
            this,
            object : GestureDetector.SimpleOnGestureListener() {
                override fun onDown(e: MotionEvent): Boolean = true

                override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                    if (controlsVisible) {
                        setControlsVisible(false)
                    } else {
                        showControls(autoHide = player.isPlaying)
                    }
                    return true
                }

                override fun onDoubleTap(e: MotionEvent): Boolean {
                    val width = playerView.width.takeIf { it > 0 } ?: resources.displayMetrics.widthPixels
                    val delta = if (e.x < width / 2f) -10_000L else 10_000L
                    seekBy(delta)
                    return true
                }

                override fun onFling(
                    e1: MotionEvent?,
                    e2: MotionEvent,
                    velocityX: Float,
                    velocityY: Float,
                ): Boolean {
                    if (e1 == null) return false

                    val deltaX = e2.x - e1.x
                    val deltaY = e2.y - e1.y

                    if (
                        kotlin.math.abs(deltaX) < dp(70) ||
                        kotlin.math.abs(deltaX) < kotlin.math.abs(deltaY) * 1.2f ||
                        kotlin.math.abs(velocityX) < 350f
                    ) {
                        return false
                    }

                    return if (deltaX < 0) {
                        changeVideo(1)
                    } else {
                        changeVideo(-1)
                    }
                }
            },
        )

        playerView.setOnTouchListener { _, event ->
            gestureDetector.onTouchEvent(event)
            true
        }

        topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10), dp(8), dp(10), dp(8))
            setBackgroundColor(Color.argb(92, 0, 0, 0))
        }

        val close = TextView(this).apply {
            text = "×"
            textSize = 30f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            setOnClickListener { finish() }
        }

        titleView = TextView(this).apply {
            text = "VIDEO"
            maxLines = 1
            textSize = 11f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            includeFontPadding = false
        }

        counterView = TextView(this).apply {
            textSize = 9f
            setTextColor(Color.argb(190, 255, 255, 255))
            gravity = Gravity.CENTER
            includeFontPadding = false
        }

        topBar.addView(close, LinearLayout.LayoutParams(dp(44), dp(44)))
        topBar.addView(
            titleView,
            LinearLayout.LayoutParams(0, dp(44), 1f).apply {
                marginStart = dp(4)
                marginEnd = dp(4)
            },
        )
        topBar.addView(counterView, LinearLayout.LayoutParams(dp(52), dp(44)))

        root.addView(
            topBar,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(60),
                Gravity.TOP,
            ),
        )

        playIndicator = TextView(this).apply {
            text = "Ⅱ"
            textSize = 27f
            gravity = Gravity.CENTER
            setTextColor(Color.rgb(25, 21, 17))
            setBackgroundColor(Color.argb(216, 246, 240, 232))
            alpha = 0.96f
            setOnClickListener { togglePlayback() }
        }

        root.addView(
            playIndicator,
            FrameLayout.LayoutParams(dp(62), dp(62), Gravity.CENTER),
        )

        timeline = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(12), dp(8), dp(12), dp(8))
            setBackgroundColor(Color.argb(110, 0, 0, 0))
        }

        currentTime = timeText()
        durationTime = timeText()

        seekBar = SeekBar(this).apply {
            max = 1000
            progress = 0
            secondaryProgress = 0
            setPadding(0, 0, 0, 0)

            setOnSeekBarChangeListener(
                object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(
                        seekBar: SeekBar?,
                        progress: Int,
                        fromUser: Boolean,
                    ) {
                        if (!fromUser || !::player.isInitialized) return
                        val duration = player.duration
                        if (duration > 0) {
                            currentTime.text = formatTime(duration * progress / 1000L)
                        }
                    }

                    override fun onStartTrackingTouch(seekBar: SeekBar?) {
                        userSeeking = true
                        handler.removeCallbacks(hideControls)
                    }

                    override fun onStopTrackingTouch(seekBar: SeekBar?) {
                        if (!::player.isInitialized) return

                        val duration = player.duration
                        if (duration > 0 && seekBar != null) {
                            player.seekTo(duration * seekBar.progress / 1000L)
                        }

                        userSeeking = false
                        if (player.isPlaying) scheduleControlsHide()
                    }
                },
            )
        }

        timeline.addView(currentTime, LinearLayout.LayoutParams(dp(46), dp(32)))
        timeline.addView(
            seekBar,
            LinearLayout.LayoutParams(0, dp(38), 1f).apply {
                marginStart = dp(6)
                marginEnd = dp(6)
            },
        )
        timeline.addView(durationTime, LinearLayout.LayoutParams(dp(46), dp(32)))

        root.addView(
            timeline,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(58),
                Gravity.BOTTOM,
            ).apply {
                leftMargin = dp(8)
                rightMargin = dp(8)
                bottomMargin = dp(10)
            },
        )

        setContentView(root)
    }

    private fun refreshVideoChrome() {
        val item = playlistItems.getOrNull(currentIndex) ?: return

        firstFrameRendered = false
        posterView.visibility = View.VISIBLE
        posterView.setImageDrawable(null)
        buffering.visibility = View.VISIBLE
        seekBar.progress = 0
        seekBar.secondaryProgress = 0
        currentTime.text = "0:00"
        durationTime.text = "0:00"
        titleView.text = item.name.ifBlank { "VIDEO" }
        counterView.text = if (playlistItems.size > 1) {
            "${currentIndex + 1} / ${playlistItems.size}"
        } else {
            ""
        }

        loadPoster(item)
        showControls(autoHide = true)
    }

    private fun loadPoster(item: NativeVideoItem) {
        if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
            loadPilotPoster(item)
            return
        }
        val rawUrl = item.posterUrl
        if (rawUrl.isNullOrBlank()) return

        val expectedKey = item.key
        val url = if (rawUrl.startsWith("/")) AppConfig.BASE_URL + rawUrl else rawUrl

        Thread {
            runCatching {
                val connection = (URL(url).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 10_000
                    readTimeout = 15_000
                    setRequestProperty("User-Agent", "HAVANA NICE CLOUD Android")
                    setRequestProperty("Accept-Encoding", "identity")
                    if (mediaCookie.isNotBlank()) setRequestProperty("Cookie", mediaCookie)
                }

                connection.inputStream.use { BitmapFactory.decodeStream(it) }
            }.getOrNull()?.let { bitmap ->
                runOnUiThread {
                    val activeKey = playlistItems.getOrNull(currentIndex)?.key
                    if (!isFinishing && !firstFrameRendered && activeKey == expectedKey) {
                        posterView.setImageBitmap(bitmap)
                    }
                }
            }
        }.start()
    }

    /**
     * Pilot-only: one in-flight poster at a time, no redirect, no external
     * authenticated image URL, no unbounded photo decode or download.
     * Rapid video swipes cancel old previews rather than spawn more threads.
     */
    private fun loadPilotPoster(item: NativeVideoItem) {
        pilotPosterRequest?.cancel(true)
        pilotPosterConnection?.disconnect()
        pilotPosterRequest = null
        val rawUrl = item.posterUrl ?: return
        val safeUrl = NativeVideoPosterPolicy.allow(rawUrl, AppConfig.BASE_URL)
            ?: run {
                VideoDiagnostics.mark(this, "video:poster_rejected_untrusted_origin")
                return
            }
        val expectedKey = item.key
        pilotPosterRequest = runCatching {
            pilotPosterExecutor.submit {
                var connection: HttpURLConnection? = null
                try {
                    val opened = (URL(safeUrl).openConnection() as HttpURLConnection).apply {
                        instanceFollowRedirects = false
                        connectTimeout = 5_000
                        readTimeout = 12_000
                        setRequestProperty("User-Agent", "HAVANA NICE CLOUD Android")
                        setRequestProperty("Accept-Encoding", "identity")
                        if (mediaCookie.isNotBlank()) setRequestProperty("Cookie", mediaCookie)
                    }
                    connection = opened
                    pilotPosterConnection = opened
                    if (opened.responseCode != HttpURLConnection.HTTP_OK ||
                        !opened.contentType.orEmpty().startsWith("image/",ignoreCase=true)) {
                        return@submit
                    }
                    val maxBytes = 3 * 1024 * 1024
                    val compressed = ByteArrayOutputStream()
                    opened.inputStream.use { stream ->
                        val buffer = ByteArray(8192)
                        var size = 0
                        while (!Thread.currentThread().isInterrupted) {
                            val n = stream.read(buffer)
                            if (n < 0) break
                            size += n
                            if (size > maxBytes) return@submit
                            compressed.write(buffer, 0, n)
                        }
                        if (Thread.currentThread().isInterrupted) return@submit
                    }
                    val bytes = compressed.toByteArray()
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return@submit
                    val options = BitmapFactory.Options().apply {
                        inSampleSize = NativePhotoDecodeSizing.sampleSize(
                            bounds.outWidth, bounds.outHeight,
                            maxSide = 720, maxPixels = 800_000L,
                        )
                    }
                    val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
                        ?: return@submit
                    runOnUiThread {
                        if (!isFinishing && !isDestroyed && !firstFrameRendered &&
                            playlistItems.getOrNull(currentIndex)?.key == expectedKey) {
                            posterView.setImageBitmap(bitmap)
                        }
                    }
                } catch (_: OutOfMemoryError) {
                    // Oversized or malformed poster never kills video playback.
                } catch (_: Exception) {
                    // Poster is decorative; a failed poster MUST NOT block
                    // Media3's independent video buffering and first frame.
                } finally {
                    if (pilotPosterConnection === connection) pilotPosterConnection = null
                    connection?.disconnect()
                }
            }
        }.getOrNull()
    }

    private fun changeVideo(delta: Int): Boolean {
        if (!::player.isInitialized || playlistItems.size <= 1) return false

        val target = currentIndex + delta
        if (target !in playlistItems.indices) {
            showEdgeFeedback(if (delta > 0) "ÚLTIMO VIDEO" else "PRIMER VIDEO")
            return true
        }

        currentIndex = target
        refreshVideoChrome()

        player.seekTo(target, 0L)
        player.playWhenReady = true
        player.play()
        return true
    }

    private fun showEdgeFeedback(text: String) {
        seekFeedback.text = text
        seekFeedback.visibility = View.VISIBLE
        handler.removeCallbacks(clearSeekFeedback)
        handler.postDelayed(clearSeekFeedback, 700)
    }

    private fun togglePlayback() {
        runCatching {
            if (!::player.isInitialized) return

            if (player.isPlaying) {
                player.pause()
            } else {
                if (player.playbackState == Player.STATE_ENDED) {
                    player.seekTo(0L)
                }
                player.play()
            }
        }.onFailure {
            showPlaybackError(it)
        }
    }

    private fun seekBy(deltaMs: Long) {
        if (!::player.isInitialized) return

        val duration = player.duration.takeIf { it > 0 } ?: Long.MAX_VALUE
        val target = (player.currentPosition + deltaMs).coerceIn(0L, duration)
        player.seekTo(target)

        seekFeedback.text = if (deltaMs < 0) "−10 s" else "+10 s"
        seekFeedback.visibility = View.VISIBLE
        handler.removeCallbacks(clearSeekFeedback)
        handler.postDelayed(clearSeekFeedback, 700)

        showControls(autoHide = player.isPlaying)
    }

    private fun showControls(autoHide: Boolean) {
        setControlsVisible(true)

        if (autoHide) {
            scheduleControlsHide()
        } else {
            handler.removeCallbacks(hideControls)
        }
    }

    private fun scheduleControlsHide() {
        handler.removeCallbacks(hideControls)
        handler.postDelayed(hideControls, 2_500)
    }

    private fun setControlsVisible(visible: Boolean) {
        controlsVisible = visible
        val visibility = if (visible) View.VISIBLE else View.GONE

        topBar.visibility = visibility
        timeline.visibility = visibility
        playIndicator.visibility = if (visible) View.VISIBLE else View.GONE
    }

    private fun updateProgress() {
        if (!::player.isInitialized || userSeeking) return

        val duration = player.duration
        val position = player.currentPosition.coerceAtLeast(0L)
        val buffered = player.bufferedPosition.coerceAtLeast(position)

        currentTime.text = formatTime(position)
        durationTime.text = if (duration > 0) formatTime(duration) else "0:00"

        if (duration > 0) {
            seekBar.progress = ((position * 1000L) / duration)
                .toInt()
                .coerceIn(0, 1000)

            seekBar.secondaryProgress = ((buffered * 1000L) / duration)
                .toInt()
                .coerceIn(0, 1000)
        } else {
            seekBar.progress = 0
            seekBar.secondaryProgress = 0
        }
    }

    private fun parsePlaylist(payload: String): NativePlaylist? {
        return runCatching {
            val root = JSONObject(payload)
            val itemsJson = root.optJSONArray("items") ?: return@runCatching null

            val items = buildList {
                for (index in 0 until itemsJson.length()) {
                    val item = itemsJson.optJSONObject(index) ?: continue
                    val key = item.optString("key")
                    val rawUrl = item.optString("url")
                    val rawPoster = item.optString("posterUrl")
                    val name = item.optString("name", "VIDEO")

                    if (key.isBlank() || rawUrl.isBlank()) continue

                    add(
                        NativeVideoItem(
                            key = key,
                            name = name,
                            url = if (rawUrl.startsWith("/")) AppConfig.BASE_URL + rawUrl else rawUrl,
                            posterUrl = rawPoster.takeIf { it.isNotBlank() },
                        ),
                    )
                }
            }

            if (items.isEmpty()) return@runCatching null

            NativePlaylist(
                items = items,
                index = root.optInt("index", 0).coerceIn(0, items.lastIndex),
            )
        }.getOrNull()
    }

    private fun showPlaybackError(error: Throwable) {
        val activeKey = playlistItems.getOrNull(currentIndex)?.key
        val compatibilityAttempted =
            activeKey != null && softwareFallbackAttemptedKeys.contains(activeKey)

        runCatching {
            player.pause()
            buffering.visibility = View.GONE
            playIndicator.text = if (compatibilityAttempted) "!" else "↻"
            showControls(autoHide = false)

            playIndicator.setOnClickListener {
                if (compatibilityAttempted) {
                    if (!changeVideo(1)) {
                        showEdgeFeedback("VIDEO NO COMPATIBLE")
                    }
                } else {
                    runCatching {
                        player.prepare()
                        player.play()
                    }
                }
            }
        }

        android.widget.Toast.makeText(
            this,
            if (compatibilityAttempted) {
                "Este video supera la capacidad de reproducción de este teléfono."
            } else {
                "No se pudo reproducir el video. Toca ↻ para reintentar."
            },
            android.widget.Toast.LENGTH_LONG,
        ).show()

        VideoDiagnostics.mark(
            this,
            if (compatibilityAttempted) "video:device_codec_limit" else "video:playback_error_ui",
            error.message.orEmpty().take(500),
        )
    }

    private fun showFatalError(error: Throwable) {
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
        }

        val message = TextView(this).apply {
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

        val close = TextView(this).apply {
            text = "VOLVER"
            setTextColor(Color.WHITE)
            textSize = 12f
            gravity = Gravity.CENTER
            setBackgroundColor(Color.argb(90, 255, 255, 255))
            setOnClickListener { finish() }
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

        setContentView(root)
    }

    private fun timeText() = TextView(this).apply {
        textSize = 10f
        setTextColor(Color.WHITE)
        gravity = Gravity.CENTER
        includeFontPadding = false
    }

    private fun formatTime(milliseconds: Long): String {
        val totalSeconds = (milliseconds / 1000L).coerceAtLeast(0L)
        val hours = totalSeconds / 3600L
        val minutes = (totalSeconds % 3600L) / 60L
        val seconds = totalSeconds % 60L

        return if (hours > 0) {
            "${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}"
        } else {
            "${minutes}:${seconds.toString().padStart(2, '0')}"
        }
    }

    private fun enterImmersiveMode() {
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

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            safeEnterImmersiveMode("video:focus_immersive")
        }
    }

    private fun safeEnterImmersiveMode(stage: String) {
        VideoDiagnostics.mark(this, "$stage:start")

        runCatching {
            enterImmersiveMode()
        }.onSuccess {
            VideoDiagnostics.mark(this, "$stage:ok")
        }.onFailure { error ->
            VideoDiagnostics.recordThrowable(this, stage, error)
            VideoDiagnostics.mark(
                this,
                "$stage:failed",
                "${error.javaClass.simpleName}: ${error.message.orEmpty().take(500)}",
            )
        }
    }

    override fun onStart() {
        super.onStart()
        VideoDiagnostics.mark(this, "video:onStart")
        if (resumeOnStart && ::player.isInitialized) {
            player.play()
            resumeOnStart = false
        }
    }

    override fun onStop() {
        if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
            pilotPosterRequest?.cancel(true)
            pilotPosterConnection?.disconnect()
        }
        VideoDiagnostics.mark(this, "video:onStop")
        if (::player.isInitialized) {
            resumeOnStart = player.isPlaying
            player.pause()
        }
        super.onStop()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        if (::player.isInitialized) {
            outState.putLong(STATE_POSITION, player.currentPosition)
            outState.putBoolean(STATE_PLAYING, player.isPlaying)
            outState.putInt(STATE_INDEX, player.currentMediaItemIndex.coerceAtLeast(0))
        }
        super.onSaveInstanceState(outState)
    }

    private fun dp(value: Int): Int {
        return (value * resources.displayMetrics.density).toInt()
    }

    override fun onDestroy() {
        if (BuildConfig.NATIVE_GALLERY_ENGINE_ENABLED) {
            pilotPosterRequest?.cancel(true)
            pilotPosterConnection?.disconnect()
        }
        pilotPosterExecutor.shutdownNow()
        VideoDiagnostics.mark(this, "video:onDestroy")
        handler.removeCallbacksAndMessages(null)

        if (::player.isInitialized) {
            // Detach UI output first: don't leave a SurfaceView pointing at
            // a player/codec that has already been released.
            runCatching {
                if (::playerView.isInitialized) playerView.player = null
            }
            runCatching { player.release() }.onFailure { error ->
                VideoDiagnostics.recordThrowable(this, "video:release_failed", error)
            }
        }

        if (::simpleCache.isInitialized) {
            runCatching { simpleCache.release() }
        }

        super.onDestroy()
    }

    private data class NativeVideoItem(
        val key: String,
        val name: String,
        val url: String,
        val posterUrl: String?,
    )

    private data class NativePlaylist(
        val items: List<NativeVideoItem>,
        val index: Int,
    )

    companion object {
        const val EXTRA_PAYLOAD = "hn_media_payload"
        const val EXTRA_COOKIE = "hn_media_cookie"

        private const val STATE_POSITION = "hn_video_position"
        private const val STATE_PLAYING = "hn_video_playing"
        private const val STATE_INDEX = "hn_video_index"
    }
}
