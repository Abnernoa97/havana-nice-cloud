package com.havananice.cloud

/**
 * Process-local, URL-free Media3 startup measurements. One begin() for every
 * chosen item or explicit retry; one firstFrame() result at most.
 *
 * This records the time from Media3 prepare/request to decoded first frame,
 * not round-trip latency, 60 FPS, or any guaranteed user-visible performance.
 * The production video player does not use it.
 */
internal class NativeVideoStartupTiming {
    private var begunAtMs: Long? = null
    private var firstFrameRecorded = false

    fun begin(elapsedRealtimeMs: Long) {
        begunAtMs = elapsedRealtimeMs.takeIf { it >= 0L }
        firstFrameRecorded = false
    }

    fun firstFrame(elapsedRealtimeMs: Long): Long? {
        val begun = begunAtMs ?: return null
        if (firstFrameRecorded || elapsedRealtimeMs < begun) return null
        val duration = elapsedRealtimeMs - begun
        if (duration > 5L * 60L * 1000L) return null
        firstFrameRecorded = true
        return duration
    }
}
