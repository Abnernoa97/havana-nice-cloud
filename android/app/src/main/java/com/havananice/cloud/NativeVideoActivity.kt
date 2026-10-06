package com.havananice.cloud

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.widget.ImageView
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
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.preload.DefaultPreloadManager
import androidx.media3.exoplayer.source.preload.TargetPreloadStatusControl
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.recyclerview.widget.RecyclerView
import androidx.viewpager2.widget.ViewPager2
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import kotlin.math.abs

@UnstableApi
class NativeVideoActivity : ComponentActivity() {
    private lateinit var pager: ViewPager2
    private lateinit var playerView: PlayerView
    private lateinit var player: ExoPlayer
    private lateinit var preloadManager: DefaultPreloadManager
    private lateinit var preloadControl: CarouselPreloadControl
    private lateinit var mediaCache: SimpleCache

    private lateinit var playIndicator: TextView
    private lateinit var timeline: LinearLayout
    private lateinit var currentTime: TextView
    private lateinit var durationTime: TextView
    private lateinit var seekBar: SeekBar
    private lateinit var counter: TextView
    private lateinit var thumbnailLoader: ThumbnailLoader

    private val handler = Handler(Looper.getMainLooper())
    private val videos = mutableListOf<NativeVideoItem>()
    private val mediaItems = mutableListOf<MediaItem>()
    private var currentIndex = 0
    private var pendingIndex = 0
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

        thumbnailLoader = ThumbnailLoader(cookie)

        val httpFactory = DefaultHttpDataSource.Factory()
            .setUserAgent("HAVANA NICE CLOUD Android")
            .setDefaultRequestProperties(
                buildMap {
                    if (cookie.isNotBlank()) put("Cookie", cookie)
                    put("Accept-Encoding", "identity")
                },
            )

        mediaCache = SimpleCache(
            java.io.File(cacheDir, "media3_video_cache"),
            LeastRecentlyUsedCacheEvictor(512L * 1024L * 1024L),
            StandaloneDatabaseProvider(this),
        )

        pendingIndex = currentIndex
        preloadControl = CarouselPreloadControl(currentIndex)

        val loadControl = DefaultLoadControl.Builder()
            .setBufferDurationsMs(
                12_000,
                60_000,
                300,
                900,
            )
            .setBackBuffer(5_000, true)
            .setPlayerTargetBufferBytes("preload", 64 * 1024 * 1024)
            .build()

        val preloadBuilder = DefaultPreloadManager.Builder(this, preloadControl)
            .setDataSourceFactory(httpFactory)
            .setCache(mediaCache)
            .setLoadControl(loadControl)

        preloadManager = preloadBuilder.build()
        player = preloadBuilder.buildExoPlayer()

        mediaItems += videos.map {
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
            adapter = VideoPagerAdapter(videos, thumbnailLoader)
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
            setShutterBackgroundColor(Color.TRANSPARENT)
            setBackgroundColor(Color.TRANSPARENT)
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

                    when (state) {
                        ViewPager2.SCROLL_STATE_DRAGGING -> {
                            player.pause()
                            playIndicator.visibility = View.GONE
                            timeline.visibility = View.GONE
                        }

                        ViewPager2.SCROLL_STATE_IDLE -> {
                            if (pendingIndex != currentIndex) {
                                currentIndex = pendingIndex
                                player.pause()
                                player.clearMediaItems()
                            }

                            counter.text = "${currentIndex + 1} / ${videos.size}"
                            preloadControl.currentPlayingIndex = currentIndex
                            preloadManager.setCurrentPlayingIndex(currentIndex)

                            attachPlayerTo(currentIndex)
                            prepareCurrent()
                        }
                    }
                }

                override fun onPageSelected(position: Int) {
                    if (position !in videos.indices) return
                    pendingIndex = position
                    counter.text = "${position + 1} / ${videos.size}"
                    preloadControl.currentPlayingIndex = position
                    preloadManager.setCurrentPlayingIndex(position)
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
        val mediaItem = mediaItems.getOrNull(currentIndex) ?: return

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
                val rawThumbnailUrl = item.optString("thumbnailUrl")

                if (key.isBlank() || rawUrl.isBlank()) continue

                videos += NativeVideoItem(
                    key = key,
                    name = name.ifBlank { "Video" },
                    url = if (rawUrl.startsWith("/")) {
                        AppConfig.BASE_URL + rawUrl
                    } else {
                        rawUrl
                    },
                    thumbnailUrl = if (rawThumbnailUrl.startsWith("/")) {
                        AppConfig.BASE_URL + rawThumbnailUrl
                    } else {
                        rawThumbnailUrl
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
        if (::thumbnailLoader.isInitialized) {
            thumbnailLoader.shutdown()
        }
        if (::mediaCache.isInitialized) {
            runCatching { mediaCache.release() }
        }
        super.onDestroy()
    }

    private data class NativeVideoItem(
        val key: String,
        val name: String,
        val url: String,
        val thumbnailUrl: String,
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
        private val items: List<NativeVideoItem>,
        private val thumbnailLoader: ThumbnailLoader,
    ) : RecyclerView.Adapter<VideoPagerAdapter.Holder>() {
        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): Holder {
            val container = FrameLayout(parent.context).apply {
                setBackgroundColor(Color.BLACK)
                layoutParams = ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                )
            }

            val thumbnail = ImageView(parent.context).apply {
                scaleType = ImageView.ScaleType.FIT_CENTER
                setBackgroundColor(Color.BLACK)
            }

            container.addView(
                thumbnail,
                FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                ),
            )

            return Holder(container, thumbnail)
        }

        override fun onBindViewHolder(holder: Holder, position: Int) {
            holder.thumbnail.setImageDrawable(null)
            thumbnailLoader.load(items[position].thumbnailUrl) { bitmap ->
                if (holder.bindingAdapterPosition == position) {
                    holder.thumbnail.setImageBitmap(bitmap)
                }
            }
        }

        override fun getItemCount(): Int = items.size

        class Holder(
            val container: FrameLayout,
            val thumbnail: ImageView,
        ) : RecyclerView.ViewHolder(container)
    }

    private class ThumbnailLoader(
        private val cookie: String,
    ) {
        private val executor = Executors.newFixedThreadPool(2)
        private val cache = android.util.LruCache<String, Bitmap>(16)

        fun load(url: String, callback: (Bitmap?) -> Unit) {
            if (url.isBlank()) {
                callback(null)
                return
            }

            val cached = cache.get(url)
            if (cached != null) {
                callback(cached)
                return
            }

            executor.execute {
                val bitmap = runCatching {
                    val connection = URL(url).openConnection() as HttpURLConnection
                    connection.connectTimeout = 8_000
                    connection.readTimeout = 12_000
                    if (cookie.isNotBlank()) {
                        connection.setRequestProperty("Cookie", cookie)
                    }
                    connection.setRequestProperty("Accept-Encoding", "identity")
                    connection.inputStream.use(BitmapFactory::decodeStream)
                        .also { connection.disconnect() }
                }.getOrNull()

                if (bitmap != null) {
                    cache.put(url, bitmap)
                }

                Handler(Looper.getMainLooper()).post {
                    callback(bitmap)
                }
            }
        }

        fun shutdown() {
            executor.shutdownNow()
            cache.evictAll()
        }
    }

    companion object {
        const val EXTRA_PAYLOAD = "hn_media_payload"
        const val EXTRA_COOKIE = "hn_media_cookie"
    }
}
