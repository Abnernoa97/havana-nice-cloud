package com.havananice.cloud

import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory

/** Player construction and decoder recovery policy; the Activity owns lifecycle and UI. */
@UnstableApi
internal object NativeVideoPlayerFactory {
    fun needsSynchronousCodecWorkaround(): Boolean =
        android.os.Build.MANUFACTURER.equals("vivo", ignoreCase = true) &&
            android.os.Build.MODEL.equals("V2333", ignoreCase = true) &&
            android.os.Build.VERSION.SDK_INT >= 36

    fun hasReleasedCodecSurfaceError(error: Throwable): Boolean {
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

    fun mediaItems(items: List<NativeVideoItem>): List<MediaItem> = items.map { item ->
        MediaItem.Builder()
            .setMediaId(item.key)
            .setUri(item.url)
            .build()
    }

    fun createLoadControl(): DefaultLoadControl = DefaultLoadControl.Builder()
        .setBufferDurationsMs(
            15_000,
            50_000,
            750,
            1_500,
        )
        .setBackBuffer(15_000, true)
        .build()

    fun buildPlayer(
        context: android.content.Context,
        mediaSourceFactory: DefaultMediaSourceFactory,
        loadControl: DefaultLoadControl,
        preferSoftwareDecoder: Boolean,
        privateFile: Boolean = false,
    ): ExoPlayer {
        val renderersFactory = DefaultRenderersFactory(context)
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

        return ExoPlayer.Builder(context, renderersFactory)
            .setLoadControl(loadControl)
            .setMediaSourceFactory(mediaSourceFactory)
            .setSeekBackIncrementMs(10_000)
            .setSeekForwardIncrementMs(10_000)
            .build()
            .apply {
                setHandleAudioBecomingNoisy(true)
                setWakeMode(if (privateFile) C.WAKE_MODE_LOCAL else C.WAKE_MODE_NETWORK)
            }
    }

    fun shouldTrySoftwareDecoderFallback(error: PlaybackException, item: NativeVideoItem?, softwareFallbackAttemptedKeys: Set<String>): Boolean {
        if (item == null || softwareFallbackAttemptedKeys.contains(item.key)) return false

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
}
