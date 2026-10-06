package com.havananice.cloud

import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import org.json.JSONObject

@UnstableApi
class NativeVideoActivity : ComponentActivity() {
    private lateinit var player: ExoPlayer
    private lateinit var playerView: PlayerView
    private lateinit var playIndicator: TextView
    private lateinit var timeline: LinearLayout
    private lateinit var currentTime: TextView
    private lateinit var durationTime: TextView
    private lateinit var seekBar: SeekBar

    private val handler = Handler(Looper.getMainLooper())
    private var userSeeking = false

    private val progressUpdater = object : Runnable {
        override fun run() {
            runCatching { updateProgress() }
            handler.postDelayed(this, 200)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        showLoadingUi()

        runCatching {
            enterImmersiveMode()

            val payload = intent.getStringExtra(EXTRA_PAYLOAD).orEmpty()
            val cookie = intent.getStringExtra(EXTRA_COOKIE).orEmpty()
            val video = parseSelectedVideo(payload)
                ?: throw IllegalArgumentException("No llegó un video válido al reproductor.")

            val httpFactory = DefaultHttpDataSource.Factory()
                .setUserAgent("HAVANA NICE CLOUD Android")
                .setDefaultRequestProperties(
                    buildMap {
                        if (cookie.isNotBlank()) put("Cookie", cookie)
                        put("Accept-Encoding", "identity")
                    },
                )

            player = ExoPlayer.Builder(this)
                .setMediaSourceFactory(DefaultMediaSourceFactory(httpFactory))
                .build()

            buildPlayerUi()

            player.setMediaItem(
                MediaItem.Builder()
                    .setMediaId(video.key)
                    .setUri(video.url)
                    .build(),
            )
            player.playWhenReady = false
            player.prepare()

            player.addListener(
                object : Player.Listener {
                    override fun onIsPlayingChanged(isPlaying: Boolean) {
                        runCatching {
                            playIndicator.text = "▶"
                            playIndicator.visibility = if (isPlaying) View.GONE else View.VISIBLE
                        }
                    }

                    override fun onPlaybackStateChanged(playbackState: Int) {
                        runCatching {
                            if (playbackState == Player.STATE_READY) {
                                timeline.visibility = View.VISIBLE
                                updateProgress()
                            }
                        }
                    }

                    override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                        showPlaybackError(error)
                    }
                },
            )

            handler.post(progressUpdater)
        }.onFailure { error ->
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

        val loading = TextView(this).apply {
            text = "CARGANDO VIDEO…"
            setTextColor(Color.argb(180, 255, 255, 255))
            textSize = 11f
            gravity = Gravity.CENTER
        }

        root.addView(
            loading,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )

        setContentView(root)
    }

    private fun buildPlayerUi() {
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
        }

        playerView = PlayerView(this).apply {
            useController = false
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
            setShutterBackgroundColor(Color.BLACK)
            setBackgroundColor(Color.BLACK)
            player = this@NativeVideoActivity.player
            isClickable = true
            setOnClickListener { togglePlayback() }
        }

        root.addView(
            playerView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )

        playIndicator = TextView(this).apply {
            text = "▶"
            textSize = 28f
            gravity = Gravity.CENTER
            setTextColor(Color.rgb(25, 21, 17))
            setBackgroundColor(Color.argb(205, 246, 240, 232))
            alpha = 0.94f
            setOnClickListener { togglePlayback() }
        }

        root.addView(
            playIndicator,
            FrameLayout.LayoutParams(dp(62), dp(62), Gravity.CENTER),
        )

        val close = TextView(this).apply {
            text = "×"
            textSize = 30f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.argb(80, 0, 0, 0))
            setOnClickListener { finish() }
        }

        root.addView(
            close,
            FrameLayout.LayoutParams(dp(42), dp(42), Gravity.TOP or Gravity.START).apply {
                topMargin = dp(10)
                leftMargin = dp(10)
            },
        )

        timeline = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(12), dp(8), dp(12), dp(8))
            setBackgroundColor(Color.argb(100, 0, 0, 0))
            visibility = View.INVISIBLE
        }

        currentTime = timeText()
        durationTime = timeText()
        seekBar = SeekBar(this).apply {
            max = 1000
            progress = 0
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
                    }

                    override fun onStopTrackingTouch(seekBar: SeekBar?) {
                        if (!::player.isInitialized) return
                        val duration = player.duration
                        if (duration > 0 && seekBar != null) {
                            player.seekTo(duration * seekBar.progress / 1000L)
                        }
                        userSeeking = false
                    }
                },
            )
        }

        timeline.addView(currentTime, LinearLayout.LayoutParams(dp(42), dp(28)))
        timeline.addView(
            seekBar,
            LinearLayout.LayoutParams(0, dp(34), 1f).apply {
                marginStart = dp(6)
                marginEnd = dp(6)
            },
        )
        timeline.addView(durationTime, LinearLayout.LayoutParams(dp(42), dp(28)))

        root.addView(
            timeline,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(52),
                Gravity.BOTTOM,
            ).apply {
                leftMargin = dp(10)
                rightMargin = dp(10)
                bottomMargin = dp(12)
            },
        )

        setContentView(root)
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

    private fun updateProgress() {
        if (!::player.isInitialized || userSeeking) return

        val duration = player.duration
        val position = player.currentPosition

        currentTime.text = formatTime(position.coerceAtLeast(0L))
        durationTime.text = if (duration > 0) formatTime(duration) else "0:00"

        seekBar.progress = if (duration > 0) {
            ((position.coerceAtLeast(0L) * 1000L) / duration)
                .toInt()
                .coerceIn(0, 1000)
        } else {
            0
        }
    }

    private fun parseSelectedVideo(payload: String): NativeVideoItem? {
        return runCatching {
            val root = JSONObject(payload)
            val items = root.optJSONArray("items") ?: return@runCatching null
            val requestedIndex = root.optInt("index", 0)
                .coerceIn(0, (items.length() - 1).coerceAtLeast(0))
            val item = items.optJSONObject(requestedIndex) ?: return@runCatching null

            val key = item.optString("key")
            val rawUrl = item.optString("url")
            if (key.isBlank() || rawUrl.isBlank()) return@runCatching null

            NativeVideoItem(
                key = key,
                url = if (rawUrl.startsWith("/")) AppConfig.BASE_URL + rawUrl else rawUrl,
            )
        }.getOrNull()
    }

    private fun showPlaybackError(error: Throwable) {
        runCatching {
            player.pause()
            playIndicator.text = "↻"
            playIndicator.visibility = View.VISIBLE
            timeline.visibility = View.VISIBLE
            durationTime.text = "ERROR"
        }

        android.widget.Toast.makeText(
            this,
            "No se pudo reproducir: ${error.javaClass.simpleName}",
            android.widget.Toast.LENGTH_LONG,
        ).show()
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
        val minutes = totalSeconds / 60L
        val seconds = totalSeconds % 60L
        return "$minutes:${seconds.toString().padStart(2, '0')}"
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

    private fun dp(value: Int): Int {
        return (value * resources.displayMetrics.density).toInt()
    }

    override fun onDestroy() {
        handler.removeCallbacks(progressUpdater)
        if (::player.isInitialized) {
            player.release()
        }
        super.onDestroy()
    }

    private data class NativeVideoItem(
        val key: String,
        val url: String,
    )

    companion object {
        const val EXTRA_PAYLOAD = "hn_media_payload"
        const val EXTRA_COOKIE = "hn_media_cookie"
    }
}
