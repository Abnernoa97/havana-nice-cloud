package com.havananice.cloud

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView

@UnstableApi
class NativeVideoActivity : ComponentActivity() {
    private lateinit var player: ExoPlayer
    private lateinit var layout: NativeVideoLayout
    private lateinit var playerView: PlayerView
    private lateinit var posterView: ImageView
    private lateinit var buffering: ProgressBar
    private lateinit var playIndicator: TextView
    private lateinit var seekFeedback: TextView
    private lateinit var currentTime: TextView
    private lateinit var simpleCache: SimpleCache
    private lateinit var mediaSourceFactory: DefaultMediaSourceFactory

    private val handler = Handler(Looper.getMainLooper())
    private var userSeeking = false
    private var controlsVisible = true
    private var resumeOnStart = false
    private var drimeRetryButton = false
    private data class FrameTiming(val provider: String, val source: String, val started: Long)
    private var frameTiming: FrameTiming? = null

    private fun beginFrameTiming() {
        finishFrameTiming("aborted")
        val item = playlistItems.getOrNull(currentIndex) ?: return
        frameTiming = FrameTiming(
            if (item.key.startsWith("drime:")) "drime" else "google",
            if (originalGrant != null) "local" else "network-route",
            android.os.SystemClock.elapsedRealtime(),
        )
    }

    private fun finishFrameTiming(outcome: String) {
        val timing = frameTiming ?: return
        frameTiming = null
        VideoDiagnostics.recordFrameTiming(timing.provider, timing.source, outcome,
            android.os.SystemClock.elapsedRealtime() - timing.started)
    }
    private var firstFrameRendered = false
    private var playlistItems: List<NativeVideoItem> = emptyList()
    private var currentIndex = 0
    private var mediaCookie = ""
    private var originalGrant: NativeOriginalPlayback.Grant? = null
    private var nextOriginalCheck = 0L
    private val softwareFallbackAttemptedKeys = mutableSetOf<String>()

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
            val grant = originalGrant
            if (grant != null && android.os.SystemClock.elapsedRealtime() >= nextOriginalCheck) {
                nextOriginalCheck = android.os.SystemClock.elapsedRealtime() + 1000L
                if (!NativeOriginalPlayback.allowed(this@NativeVideoActivity,grant)) {
                    if (::player.isInitialized) player.pause()
                    hideStandaloneVideoSurface()
                    finish()
                    return
                }
            }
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
            val token = intent.getStringExtra(EXTRA_ORIGINAL_GRANT)
            val playlist = if (token != null) {
                val grant = NativeOriginalPlayback.consume(token)
                    ?: error("Copia local no autorizada. Vuelve a abrir el video.")
                check(NativeOriginalPlayback.allowed(this,grant))
                if(grant.offlineVideo!=null)window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
                originalGrant = grant
                val copy = grant.copy
                NativePlaylist(listOf(NativeVideoItem(copy.media.mediaKey,copy.media.displayName,
                    android.net.Uri.fromFile(copy.file).toString(),null)),0)
            } else {
                check(NativeUrlPolicy.isValidVideoPlaylist(payload))
                parsePlaylist(payload) ?: error("No llegó una lista de videos válida al reproductor.")
            }

            playlistItems = playlist.items
            currentIndex = playlist.index
            val video = playlistItems[currentIndex]
            VideoDiagnostics.mark(
                this,
                "video:playlist_parsed",
                "count=${playlistItems.size};index=$currentIndex;name=${video.name.take(120)}",
            )

            if (originalGrant != null) {
                // Direct private file source, not the temporary network cache.
                mediaSourceFactory = DefaultMediaSourceFactory(androidx.media3.datasource.FileDataSource.Factory())
            } else {
                mediaSourceFactory = NativeVideoSources.network(this, mediaCookie) { simpleCache = it }
            }

            val loadControl = NativeVideoPlayerFactory.createLoadControl()

            VideoDiagnostics.mark(this, "video:player_building")
            player = NativeVideoPlayerFactory.buildPlayer(this, mediaSourceFactory,
                loadControl = loadControl,
                preferSoftwareDecoder = false,
                privateFile = originalGrant != null,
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
                NativeVideoPlayerFactory.mediaItems(playlistItems),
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

    private fun showLoadingUi() = NativeVideoPresentation.showLoadingUi(this, ::dp)

    // Android 16 on vivo V2333 has reported a MediaCodec.setOutputSurface
    // race against a codec already in the Released state. Restrict the
    // synchronous-codec workaround to this observed device, so all other
    // phones keep their existing playback performance.
    private fun retryWithSoftwareDecoder(error: PlaybackException) {
        val item = playlistItems.getOrNull(currentIndex) ?: run {
            showPlaybackError(error)
            return
        }

        softwareFallbackAttemptedKeys.add(item.key)
        val surfaceReleased = NativeVideoPlayerFactory.hasReleasedCodecSurfaceError(error)

        val retryIndex = player.currentMediaItemIndex
            .takeIf { it in playlistItems.indices }
            ?: currentIndex
        val retryPosition = player.currentPosition.coerceAtLeast(0L)
        val shouldPlay = player.playWhenReady || player.isPlaying

        VideoDiagnostics.mark(
            this,
            if (surfaceReleased) "video:released_surface_recovery" else "video:software_decoder_fallback",
            "index=${retryIndex};position=${retryPosition};errorCode=${error.errorCode};syncCodec=${NativeVideoPlayerFactory.needsSynchronousCodecWorkaround()}",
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

            val loadControl = NativeVideoPlayerFactory.createLoadControl()

            player = NativeVideoPlayerFactory.buildPlayer(this, mediaSourceFactory,
                loadControl = loadControl,
                preferSoftwareDecoder = true,
                privateFile = originalGrant != null,
            )
            playerView.player = player
            attachPlayerListener()

            player.setMediaItems(
                NativeVideoPlayerFactory.mediaItems(playlistItems),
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
                "syncCodec=${NativeVideoPlayerFactory.needsSynchronousCodecWorkaround()};software=true",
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

    private fun attachPlayerListener() {
        val owner = player
        player.addListener(NativeVideoEvents(
            context = this,
            playIndicator = playIndicator,
            buffering = buffering,
            posterView = posterView,
            scheduleControlsHide = ::scheduleControlsHide,
            showControls = ::showControls,
            updateProgress = ::updateProgress,
            markFirstFrame = { firstFrameRendered = true; if (player === owner) finishFrameTiming("first-frame") },
            currentOwner = { player === owner && !isFinishing && !isDestroyed },
            localPlaybackIntent = { if (originalGrant != null) playbackIntent() else null },
            audioReady = {
                if (isLocalAudio() && frameTiming != null) {
                    finishFrameTiming("audio-ready")
                    VideoDiagnostics.mark(this, "audio:ready")
                    posterView.visibility = View.GONE
                }
            },
            itemTransition = {
                if (player !== owner) return@NativeVideoEvents
                currentIndex = player.currentMediaItemIndex.coerceIn(
                    0,
                    (playlistItems.size - 1).coerceAtLeast(0),
                )
                beginFrameTiming()
                refreshVideoChrome()
            },
            playerError = { error ->
                if (player === owner) finishFrameTiming("error")
                if (NativeVideoPlayerFactory.shouldTrySoftwareDecoderFallback(error, playlistItems.getOrNull(currentIndex), softwareFallbackAttemptedKeys)) {
                    retryWithSoftwareDecoder(error)
                } else {
                    showPlaybackError(error)
                }
            },
        ))
    }
    private fun buildPlayerUi() {
        layout = NativeVideoLayout(this,
            onClose = { finish() },
            onTogglePlayback = { togglePlayback() },
            onTap = {
                if (isLocalAudio()) showControls(autoHide = false)
                else if (controlsVisible) setControlsVisible(false)
                else showControls(autoHide = player.isPlaying)
            },
            onSeekBy = { seekBy(it) },
            onSwipe = { changeVideo(it) },
            onScrub = { progress ->
                if (::player.isInitialized && player.duration > 0) {
                    currentTime.text = formatTime(player.duration * progress / 1000L)
                }
            },
            onScrubStart = { userSeeking = true; handler.removeCallbacks(hideControls) },
            onScrubStop = { progress ->
                if (::player.isInitialized) {
                    val duration = player.duration
                    if (duration > 0 && progress != null) player.seekTo(duration * progress / 1000L)
                    userSeeking = false
                    if (player.isPlaying) scheduleControlsHide()
                }
            },
        )
        val root = layout.build(player)
        posterView = layout.posterView
        playerView = layout.playerView
        buffering = layout.buffering
        seekFeedback = layout.seekFeedback
        playIndicator = layout.playIndicator
        currentTime = layout.currentTime
        setContentView(root)
    }

    private fun refreshVideoChrome() {
        val item = playlistItems.getOrNull(currentIndex) ?: return
        restoreDrimeRetryButton()

        firstFrameRendered = false
        layout.resetChrome(item, currentIndex, playlistItems.size)

        loadPoster(item)
        showControls(autoHide = true)
    }

    private fun loadPoster(item: NativeVideoItem) {
        val rawUrl = item.posterUrl
        if (rawUrl.isNullOrBlank()) return

        val expectedKey = item.key
        val url = if (rawUrl.startsWith("/")) AppConfig.BASE_URL + rawUrl else rawUrl

        Thread {
            runCatching {
                NativeVideoPoster.read(url, mediaCookie)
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

    private fun changeVideo(delta: Int): Boolean {
        if (!::player.isInitialized || playlistItems.size <= 1) return false

        val target = currentIndex + delta
        if (target !in playlistItems.indices) {
            showEdgeFeedback(if (delta > 0) "ÚLTIMO VIDEO" else "PRIMER VIDEO")
            return true
        }

        val resumeAfterDrimeError = drimeRetryButton
        currentIndex = target
        refreshVideoChrome()

        player.seekTo(target, 0L)
        if (resumeAfterDrimeError && player.playbackState == Player.STATE_IDLE) player.prepare()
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

    // Network Drime uses the user's requested playback state, not the
    // decoder's instantaneous isPlaying (false during buffering).
    private fun drimeNetworkVideo(): Boolean = originalGrant == null &&
        playlistItems.getOrNull(currentIndex)?.key?.startsWith("drime:") == true

    private fun isLocalAudio(): Boolean =
        originalGrant?.copy?.media?.kind == NativeOfflineFiles.Kind.AUDIO

    private fun playbackIntent(): Boolean = if (drimeNetworkVideo() || originalGrant != null)
        player.playWhenReady && player.playerError == null && player.playbackState != Player.STATE_ENDED
    else player.isPlaying

    private fun togglePlayback() {
        runCatching {
            if (!::player.isInitialized) return

            if (playbackIntent()) {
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
        // A private audio file has no video frame; keep its player controls
        // visible rather than hiding the only useful surface.
        if (!isLocalAudio()) handler.postDelayed(hideControls, 2_500)
    }

    private fun setControlsVisible(visible: Boolean) {
        controlsVisible = visible
        layout.renderControls(visible)
    }

    private fun updateProgress() {
        if (!::player.isInitialized || userSeeking) return

        val duration = player.duration
        val position = player.currentPosition.coerceAtLeast(0L)
        val buffered = player.bufferedPosition.coerceAtLeast(position)
        layout.renderProgress(duration, position, buffered)
    }

    private fun restoreDrimeRetryButton() {
        if (!drimeRetryButton) return
        drimeRetryButton = false
        playIndicator.setOnClickListener { togglePlayback() }
    }

    // Explicit retry only. Media3 owns ordinary buffering/reconnection.
    // Keep the exact current video and its position after an exhausted
    // connection retry; do not convert an auth/format error into a retry loop.
    private fun offerDrimeConnectionRetry(error: Throwable): Boolean {
        if (!drimeNetworkVideo() || error !is PlaybackException ||
            (error.errorCode != PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED &&
                error.errorCode != PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT)) return false
        val failedPlayer = player
        val failedIndex = currentIndex
        val failedKey = playlistItems.getOrNull(failedIndex)?.key ?: return false
        if (failedPlayer.currentMediaItemIndex != failedIndex) return false
        val retryPosition = failedPlayer.currentPosition.coerceAtLeast(0L)
        failedPlayer.pause()
        buffering.visibility = View.GONE
        playIndicator.text = "↻"
        showControls(autoHide = false)
        drimeRetryButton = true
        playIndicator.setOnClickListener {
            if (!drimeRetryButton || isFinishing || isDestroyed || player !== failedPlayer ||
                currentIndex != failedIndex || playlistItems.getOrNull(currentIndex)?.key != failedKey) return@setOnClickListener
            restoreDrimeRetryButton()
            runCatching {
                player.seekTo(failedIndex, retryPosition)
                player.prepare()
                player.play()
            }.onFailure { showPlaybackError(it) }
        }
        android.widget.Toast.makeText(
            this, "Conexión interrumpida. Toca ↻ para continuar el video.",
            android.widget.Toast.LENGTH_LONG,
        ).show()
        VideoDiagnostics.mark(this, "video:drime_connection_retry_available", "errorCode=${error.errorCode}")
        return true
    }

    private fun showPlaybackError(error: Throwable) {
        if (offerDrimeConnectionRetry(error)) return
        restoreDrimeRetryButton()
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

    private fun showFatalError(error: Throwable) = NativeVideoPresentation.showFatalError(this, error, ::dp)

    private fun enterImmersiveMode() = NativeVideoPresentation.enterImmersiveMode(window)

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

    /** On native standalone revocation, remove pixels before closing.
     * The existing WebView-origin player and online rendering are unchanged. */
    private fun hideStandaloneVideoSurface(){
        if(originalGrant?.offlineVideo==null)return
        if(::playerView.isInitialized){
            playerView.player=null
            playerView.visibility=View.GONE
        }
        if(::posterView.isInitialized){
            posterView.setImageDrawable(null)
            posterView.visibility=View.GONE
        }
    }

    override fun onStart() {
        super.onStart()
        VideoDiagnostics.mark(this, "video:onStart")
        if (originalGrant?.let { !NativeOriginalPlayback.allowed(this,it) } == true) {
            hideStandaloneVideoSurface()
            finish()
            return
        }
        if (resumeOnStart && ::player.isInitialized) {
            player.play()
            resumeOnStart = false
        }
    }

    override fun onStop() {
        finishFrameTiming("aborted")
        VideoDiagnostics.mark(this, "video:onStop")
        if (::player.isInitialized) {
            resumeOnStart = playbackIntent()
            player.pause()
        }
        if (originalGrant != null) finish()
        super.onStop()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        if (::player.isInitialized) {
            outState.putLong(STATE_POSITION, player.currentPosition)
            outState.putBoolean(STATE_PLAYING, playbackIntent())
            outState.putInt(STATE_INDEX, player.currentMediaItemIndex.coerceAtLeast(0))
        }
        super.onSaveInstanceState(outState)
    }

    private fun dp(value: Int): Int {
        return (value * resources.displayMetrics.density).toInt()
    }

    override fun onDestroy() {
        finishFrameTiming("aborted")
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

    companion object {
        const val EXTRA_PAYLOAD = "hn_media_payload"
        const val EXTRA_COOKIE = "hn_media_cookie"
        const val EXTRA_ORIGINAL_GRANT = "hn_original_grant"

        private const val STATE_POSITION = "hn_video_position"
        private const val STATE_PLAYING = "hn_video_playing"
        private const val STATE_INDEX = "hn_video_index"
    }
}
