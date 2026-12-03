package com.havananice.cloud

import android.content.Context
import android.graphics.Color
import android.view.GestureDetector
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.SeekBar
import android.widget.TextView
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView

/** Layout and gesture dispatch only. Activity retains playback, state and release. */
@UnstableApi
internal class NativeVideoLayout(
    private val context: Context,
    private val player: ExoPlayer,
    private val onClose: () -> Unit,
    private val onTogglePlayback: () -> Unit,
    private val onTap: () -> Unit,
    private val onSeekBy: (Long) -> Unit,
    private val onSwipe: (Int) -> Boolean,
    private val onScrub: (Int) -> Unit,
    private val onScrubStart: () -> Unit,
    private val onScrubStop: (Int?) -> Unit,
) {
    lateinit var posterView: ImageView
        private set
    lateinit var playerView: PlayerView
        private set
    lateinit var buffering: ProgressBar
        private set
    lateinit var seekFeedback: TextView
        private set
    lateinit var topBar: LinearLayout
        private set
    lateinit var titleView: TextView
        private set
    lateinit var counterView: TextView
        private set
    lateinit var playIndicator: TextView
        private set
    lateinit var timeline: LinearLayout
        private set
    lateinit var currentTime: TextView
        private set
    lateinit var durationTime: TextView
        private set
    lateinit var seekBar: SeekBar
        private set
    fun resetChrome(item: NativeVideoItem, currentIndex: Int, count: Int) {
        posterView.visibility = View.VISIBLE
        posterView.setImageDrawable(null)
        buffering.visibility = View.VISIBLE
        seekBar.progress = 0
        seekBar.secondaryProgress = 0
        currentTime.text = "0:00"
        durationTime.text = "0:00"
        titleView.text = item.name.ifBlank { "VIDEO" }
        counterView.text = if (count > 1) {
            "${currentIndex + 1} / ${count}"
        } else {
            ""
        }
    }

    fun renderControls(visible: Boolean) {
        val visibility = if (visible) View.VISIBLE else View.GONE

        topBar.visibility = visibility
        timeline.visibility = visibility
        playIndicator.visibility = if (visible) View.VISIBLE else View.GONE
    }

    fun renderProgress(duration: Long, position: Long, buffered: Long) {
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

    fun build(): FrameLayout {
        val root = FrameLayout(context).apply {
            setBackgroundColor(Color.BLACK)
        }

        posterView = ImageView(context).apply {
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

        playerView = PlayerView(context).apply {
            useController = false
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER)
            setShutterBackgroundColor(Color.TRANSPARENT)
            setBackgroundColor(Color.TRANSPARENT)
            player = this@NativeVideoLayout.player
            keepScreenOn = true
        }

        root.addView(
            playerView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )

        buffering = ProgressBar(context).apply {
            isIndeterminate = true
            visibility = View.VISIBLE
        }

        root.addView(
            buffering,
            FrameLayout.LayoutParams(dp(40), dp(40), Gravity.CENTER),
        )

        seekFeedback = TextView(context).apply {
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
            context,
            object : GestureDetector.SimpleOnGestureListener() {
                override fun onDown(e: MotionEvent): Boolean = true

                override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                    onTap()
                    return true
                }

                override fun onDoubleTap(e: MotionEvent): Boolean {
                    val width = playerView.width.takeIf { it > 0 } ?: context.resources.displayMetrics.widthPixels
                    val delta = if (e.x < width / 2f) -10_000L else 10_000L
                    onSeekBy(delta)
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
                        onSwipe(1)
                    } else {
                        onSwipe(-1)
                    }
                }
            },
        )

        playerView.setOnTouchListener { _, event ->
            gestureDetector.onTouchEvent(event)
            true
        }

        topBar = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10), dp(8), dp(10), dp(8))
            setBackgroundColor(Color.argb(92, 0, 0, 0))
        }

        val close = TextView(context).apply {
            text = "×"
            textSize = 30f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            setOnClickListener { onClose() }
        }

        titleView = TextView(context).apply {
            text = "VIDEO"
            maxLines = 1
            textSize = 11f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            includeFontPadding = false
        }

        counterView = TextView(context).apply {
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

        playIndicator = TextView(context).apply {
            text = "Ⅱ"
            textSize = 27f
            gravity = Gravity.CENTER
            setTextColor(Color.rgb(25, 21, 17))
            setBackgroundColor(Color.argb(216, 246, 240, 232))
            alpha = 0.96f
            setOnClickListener { onTogglePlayback() }
        }

        root.addView(
            playIndicator,
            FrameLayout.LayoutParams(dp(62), dp(62), Gravity.CENTER),
        )

        timeline = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(12), dp(8), dp(12), dp(8))
            setBackgroundColor(Color.argb(110, 0, 0, 0))
        }

        currentTime = timeText()
        durationTime = timeText()

        seekBar = SeekBar(context).apply {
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
                        if (fromUser) onScrub(progress)
                    }

                    override fun onStartTrackingTouch(seekBar: SeekBar?) {
                        onScrubStart()
                    }

                    override fun onStopTrackingTouch(seekBar: SeekBar?) {
                        onScrubStop(seekBar?.progress)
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

        return root
    }

    private fun timeText() = TextView(context).apply {
        textSize = 10f
        setTextColor(Color.WHITE)
        gravity = Gravity.CENTER
        includeFontPadding = false
    }

    private fun dp(value: Int): Int = (value * context.resources.displayMetrics.density).toInt()
}
