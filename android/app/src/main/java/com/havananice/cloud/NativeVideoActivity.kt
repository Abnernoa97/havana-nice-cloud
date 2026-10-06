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
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.preload.DefaultPreloadManager
import androidx.media3.exoplayer.source.preload.TargetPreloadStatusControl
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.recyclerview.widget.RecyclerView
import androidx.viewpager2.widget.ViewPager2
import org.json.JSONObject
import kotlin.math.abs

@UnstableApi
class NativeVideoActivity : ComponentActivity() {
    private lateinit var pager: ViewPager2
    private lateinit var playerView: PlayerView
    private lateinit var player: ExoPlayer
    private lateinit var preloadManager: DefaultPreloadManager
    private lateinit var preloadControl: CarouselPreloadControl

    private lateinit var playIndicator: TextView
    private lateinit var timeline: LinearLayout
    private lateinit var currentTime: TextView
    private lateinit var durationTime: TextView
    private lateinit var seekBar: SeekBar
    private lateinit var counter: TextView

    private val handler = Handler(Looper.getMainLooper())
    private val videos = mutableListOf<NativeVideoItem>()
    private var currentIndex = 0
    private var userSeeking = false
    private var pagerState = ViewPager2.SCROLL_STATE_IDLE

    private val progressUpdater = object : Runnable {
        override fun run() {
            updateProgress()
            handler.postDelayed(this, 200)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enterImmersiveMode()

        val payload = intent.getStringExtra(EXTRA_PAYLOAD).orEmpty()
        val cookie = intent.getStringExtra(EXTRA_COOKIE).orEmpty()
        parsePayload(payload)

        if (videos.isEmpty()) {
            finish()
            return
        }

        val httpFactory = DefaultHttpDataSource.Factory()
            .setUserAgent("HAVANA NICE CLOUD Android")
            .setDefaultRequestProperties(
                buildMap {
                    if (cookie.isNotBlank()) put("Cookie", cookie)
                    put("Accept-Encoding", "identity")
                },
            )

        preloadControl = CarouselPreloadControl(currentIndex)

        val loadControl = DefaultLoadControl.Builder()
            .setBufferDurationsMs(
                12_000,
                60_000,
                300,
                900,
            )
            .setBackBuffer(5_000, true)
            .build()

        val preloadBuilder = DefaultPreloadManager.Builder(this, preloadControl)
            .setDataSourceFactory(httpFactory)
            .setLoadControl(loadControl)

        preloadManager = preloadBuilder.build()
        player = preloadBuilder.buildExoPlayer()

        val mediaItems = videos.map {
            MediaItem.Builder()
                .setMediaId(it.key)
                .setUri(it.url)
                .setMediaMetadata(
                    androidx.media3.common.MediaMetadata.Builder()
                        .setTitle(it.name)
                        .build(),
                )
                .build()
        }

        preloadManager.addMediaItems(mediaItems, mediaItems.indices.toList())
        preloadManager.setCurrentPlayingIndex(currentIndex)

        buildUi()
        pager.setCurrentItem(currentIndex, false)
        pager.post {
            attachPlayerTo(currentIndex)
            prepareCurrent()
        }

        player.addListener(
            object : Player.Listener {
                override fun onIsPlayingChanged(isPlaying: Boolean) {
                    playIndicator.visibility = if (isPlaying) View.GONE else View.VISIBLE
                }

                override fun onPlaybackStateChanged(playbackState: Int) {
                    if (playbackState == Player.STATE_READY) {
                        timeline.visibility = View.VISIBLE
                        updateProgress()
                    }
                }
            },
        )

        handler.post(progressUpdater)

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    finish()
                }
            },
        )
    }

    private fun buildUi() {
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
        }

        pager = ViewPager2(this).apply {
            orientation = ViewPager2.ORIENTATION_HORIZONTAL
            adapter = VideoPagerAdapter(videos.size)
            offscreenPageLimit = 1
            setBackgroundColor(Color.BLACK)
        }

        root.addView(
            pager,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )

        playerView = PlayerView(this).apply {
            useController = false
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
            setShutterBackgroundColor(Color.BLACK)
            setBackgroundColor(Color.BLACK)
            player = this@NativeVideoActivity.player
            isClickable = true
            setOnClickListener {
                togglePlayback()
            }
        }

        playIndicator = TextView(this).apply {
            text = "▶"
            textSize = 28f
            gravity = Gravity.CENTER
            setTextColor(Color.rgb(25, 21, 17))
            setBackgroundColor(Color.argb(205, 246, 240, 232))
            alpha = 0.94f
            isClickable = false
        }

        root.addView(
            playIndicator,
            FrameLayout.LayoutParams(dp(62), dp(62), Gravity.CENTER),
        )

        counter = TextView(this).apply {
            textSize = 11f
            setTextColor(Color.argb(190, 255, 255, 255))
            gravity = Gravity.CENTER
            text = "${currentIndex + 1} / ${videos.size}"
        }

        root.addView(
            counter,
            FrameLayout.LayoutParams(
                dp(84),
                dp(40),
                Gravity.TOP or Gravity.CENTER_HORIZONTAL,
            ).apply {
                topMargin = dp(10)
            },
        )

        val close = TextView(this).apply {
            text = "×"
            textSize = 30f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.argb(90, 0, 0, 0))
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
            setBackgroundColor(Color.argb(115, 0, 0, 0))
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
                        if (!fromUser) return
                        val duration = player.duration
                        if (duration > 0) {
                            currentTime.text = formatTime(duration * progress / 1000L)
                        }
                    }

                    override fun onStartTrackingTouch(seekBar: SeekBar?) {
                        userSeeking = true
                    }

                    override fun onStopTrackingTouch(seekBar: SeekBar?) {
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

        pager.registerOnPageChangeCallback(
            object : ViewPager2.OnPageChangeCallback() {
                override fun onPageScrollStateChanged(state: Int) {
                    pagerState = state
                    if (state == ViewPager2.SCROLL_STATE_DRAGGING) {
                        player.pause()
                        playIndicator.visibility = View.GONE
                    }
                }

                override fun onPageSelected(position: Int) {
                    if (position !in videos.indices || position == currentIndex) return

                    currentIndex = position
                    counter.text = "${position + 1} / ${videos.size}"
                    preloadControl.currentPlayingIndex = position
                    preloadManager.setCurrentPlayingIndex(position)

                    player.pause()
                    player.clearMediaItems()
                    attachPlayerTo(position)
                    prepareCurrent()
                }

                override fun onPageScrolled(
                    position: Int,
                    positionOffset: Float,
                    positionOffsetPixels: Int,
                ) {
                    if (pagerState == ViewPager2.SCROLL_STATE_IDLE) return
                    playIndicator.visibility = View.GONE
                }
            },
        )
    }

    private fun prepareCurrent() {
        val video = videos.getOrNull(currentIndex) ?: return
        val mediaItem = MediaItem.Builder()
            .setMediaId(video.key)
            .setUri(video.url)
            .build()

        val preloaded = preloadManager.getMediaSource(mediaItem)
        if (preloaded != null) {
            player.setMediaSource(preloaded)
        } else {
            player.setMediaItem(mediaItem)
        }

        player.playWhenReady = false
        player.prepare()
        playIndicator.visibility = View.VISIBLE
        timeline.visibility = View.VISIBLE
        seekBar.progress = 0
        currentTime.text = "0:00"
        durationTime.text = "0:00"
    }

    private fun attachPlayerTo(position: Int) {
        val recycler = pager.getChildAt(0) as? RecyclerView ?: return
        val holder = recycler.findViewHolderForAdapterPosition(position) as? VideoPagerAdapter.Holder

        if (holder == null) {
            pager.postDelayed({ attachPlayerTo(position) }, 24)
            return
        }

        (playerView.parent as? ViewGroup)?.removeView(playerView)
        holder.container.removeAllViews()
        holder.container.addView(
            playerView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )
    }

    private fun togglePlayback() {
        if (player.isPlaying) {
            player.pause()
        } else {
            player.play()
        }
    }

    private fun updateProgress() {
        if (!::player.isInitialized || userSeeking) return

        val duration = player.duration
        val position = player.currentPosition

        currentTime.text = formatTime(position.coerceAtLeast(0L))
        durationTime.text = if (duration > 0) formatTime(duration) else "0:00"

        if (duration > 0) {
            seekBar.progress = ((position.coerceAtLeast(0L) * 1000L) / duration)
                .toInt()
                .coerceIn(0, 1000)
        } else {
            seekBar.progress = 0
        }
    }

    private fun parsePayload(payload: String) {
        runCatching {
            val root = JSONObject(payload)
            currentIndex = root.optInt("index", 0)
            val items = root.optJSONArray("items") ?: return@runCatching

            for (index in 0 until items.length()) {
                val item = items.optJSONObject(index) ?: continue
                val key = item.optString("key")
                val name = item.optString("name")
                val rawUrl = item.optString("url")

                if (key.isBlank() || rawUrl.isBlank()) continue

                videos += NativeVideoItem(
                    key = key,
                    name = name.ifBlank { "Video" },
                    url = if (rawUrl.startsWith("/")) {
                        AppConfig.BASE_URL + rawUrl
                    } else {
                        rawUrl
                    },
                )
            }
        }

        currentIndex = currentIndex.coerceIn(0, (videos.size - 1).coerceAtLeast(0))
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
        if (::preloadManager.isInitialized) {
            preloadManager.release()
        }
        super.onDestroy()
    }

    private data class NativeVideoItem(
        val key: String,
        val name: String,
        val url: String,
    )

    private class CarouselPreloadControl(
        var currentPlayingIndex: Int,
    ) : TargetPreloadStatusControl<Int, DefaultPreloadManager.PreloadStatus> {
        override fun getTargetPreloadStatus(
            rankingData: Int,
        ): DefaultPreloadManager.PreloadStatus {
            val distance = abs(rankingData - currentPlayingIndex)

            return when (distance) {
                1 -> DefaultPreloadManager.PreloadStatus.specifiedRangeLoaded(5_000L)
                2 -> DefaultPreloadManager.PreloadStatus.PRELOAD_STATUS_TRACKS_SELECTED
                3, 4 -> DefaultPreloadManager.PreloadStatus.PRELOAD_STATUS_SOURCE_PREPARED
                else -> DefaultPreloadManager.PreloadStatus.PRELOAD_STATUS_NOT_PRELOADED
            }
        }
    }

    private class VideoPagerAdapter(
        private val count: Int,
    ) : RecyclerView.Adapter<VideoPagerAdapter.Holder>() {
        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): Holder {
            val container = FrameLayout(parent.context).apply {
                setBackgroundColor(Color.BLACK)
                layoutParams = ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                )
            }
            return Holder(container)
        }

        override fun onBindViewHolder(holder: Holder, position: Int) {
            holder.container.setBackgroundColor(Color.BLACK)
        }

        override fun getItemCount(): Int = count

        class Holder(
            val container: FrameLayout,
        ) : RecyclerView.ViewHolder(container)
    }

    companion object {
        const val EXTRA_PAYLOAD = "hn_media_payload"
        const val EXTRA_COOKIE = "hn_media_cookie"
    }
}
