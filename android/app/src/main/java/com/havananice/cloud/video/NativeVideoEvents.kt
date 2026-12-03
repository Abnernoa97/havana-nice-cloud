package com.havananice.cloud

import android.content.Context
import android.view.View
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.TextView
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi

/** Media3 event presentation and diagnostics. The Activity owns playback, fallback and lifecycle. */
@UnstableApi
internal class NativeVideoEvents(
    private val context: Context,
    private val playIndicator: TextView,
    private val buffering: ProgressBar,
    private val posterView: ImageView,
    private val scheduleControlsHide: () -> Unit,
    private val showControls: (Boolean) -> Unit,
    private val updateProgress: () -> Unit,
    private val markFirstFrame: () -> Unit,
    private val itemTransition: () -> Unit,
    private val playerError: (PlaybackException) -> Unit,
) : Player.Listener {
    override fun onIsPlayingChanged(isPlaying: Boolean) {
        runCatching {
            playIndicator.text = if (isPlaying) "Ⅱ" else "▶"
            if (isPlaying) {
                scheduleControlsHide()
            } else {
                showControls(false)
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
                context,
                "video:playback_$stateName",
            )

            buffering.visibility =
                if (playbackState == Player.STATE_BUFFERING) View.VISIBLE else View.GONE

            if (playbackState == Player.STATE_READY) {
                updateProgress()
            }

            if (playbackState == Player.STATE_ENDED) {
                playIndicator.text = "↻"
                showControls(false)
            }
        }
    }

    override fun onRenderedFirstFrame() {
        VideoDiagnostics.mark(context, "video:first_frame")
        markFirstFrame()
        posterView.visibility = View.GONE
    }

    override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
        VideoDiagnostics.mark(
            context,
            "video:item_transition",
            "mediaId=${mediaItem?.mediaId.orEmpty()};reason=$reason",
        )
        itemTransition()
    }

    override fun onPlayerError(error: PlaybackException) {
        VideoDiagnostics.recordPlayerError(context, error)
        playerError(error)
    }
}
