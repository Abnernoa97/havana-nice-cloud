package com.havananice.cloud

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * NativePilot-only horizontal swipe model.
 *
 * Pure, bounded pixel mathematics: no WebView/React state, cloud request,
 * media id, image storage, or official app dependencies.
 *
 * This model can drive each touch MOVE on the Android drawing thread. The
 * adjacent bitmap must already be authorized and supplied by the controller.
 * A missing neighbor can NEVER trigger a network fetch from the gesture.
 */
internal object NativePilotSwipePhysics {
    enum class Destination { PREVIOUS, CURRENT, NEXT }

    private const val TRIGGER_FRACTION = 0.24f
    private const val MIN_FLING_FRACTION = 0.06f
    private const val FLING_VELOCITY_PX_PER_SEC = 900f
    private const val EDGE_RESISTANCE = 0.16f

    /** Signed content translation: negative is a swipe toward NEXT. */
    fun dragOffset(
        deltaX: Float,
        viewportWidth: Float,
        hasPrevious: Boolean,
        hasNext: Boolean,
    ): Float {
        if (!deltaX.isFinite() || !viewportWidth.isFinite() ||
            viewportWidth <= 0f) return 0f
        val permitted = if (deltaX < 0f) hasNext else hasPrevious
        val bounded = deltaX.coerceIn(-viewportWidth, viewportWidth)
        return if (permitted) bounded
        else bounded * EDGE_RESISTANCE
    }

    /**
     * An edge or absent bitmap NEVER navigates. Velocity matters only after
     * moving at least 6% of the viewport, so accidental tiny flicks are not
     * treated as page changes.
     */
    fun destination(
        offsetX: Float,
        velocityX: Float,
        viewportWidth: Float,
        hasPrevious: Boolean,
        hasNext: Boolean,
    ): Destination {
        if (!offsetX.isFinite() || !velocityX.isFinite() ||
            !viewportWidth.isFinite() || viewportWidth <= 0f) return Destination.CURRENT
        val moved = abs(offsetX)
        val farEnough = moved >= viewportWidth * TRIGGER_FRACTION
        val fastEnough = moved >= viewportWidth * MIN_FLING_FRACTION &&
            abs(velocityX) >= FLING_VELOCITY_PX_PER_SEC &&
            (offsetX < 0f) == (velocityX < 0f)
        if (!farEnough && !fastEnough) return Destination.CURRENT
        return when {
            offsetX < 0f && hasNext -> Destination.NEXT
            offsetX > 0f && hasPrevious -> Destination.PREVIOUS
            else -> Destination.CURRENT
        }
    }

    /**
     * Use the untouched React carousel when a DOM-confirmed neighbor exists,
     * but its authorized bitmap has not arrived in the native cache.
     * Unlike a native strip, this path changes pages ONLY on release; it
     * never draws an empty neighbor or requests a network download.
     */
    fun missingNeighborFallback(
        dragX: Float,
        velocityX: Float,
        viewportWidth: Float,
        expectedPrevious: Boolean,
        expectedNext: Boolean,
        decodedPrevious: Boolean,
        decodedNext: Boolean,
    ): Destination {
        val desired = destination(
            dragX, velocityX, viewportWidth,
            expectedPrevious, expectedNext,
        )
        return when (desired) {
            Destination.PREVIOUS -> if (expectedPrevious && !decodedPrevious) desired else Destination.CURRENT
            Destination.NEXT -> if (expectedNext && !decodedNext) desired else Destination.CURRENT
            Destination.CURRENT -> Destination.CURRENT
        }
    }

    /** Target translation used by the native Canvas animator after ACTION_UP. */
    fun targetOffset(destination: Destination, viewportWidth: Float): Float {
        if (!viewportWidth.isFinite() || viewportWidth <= 0f) return 0f
        return when (destination) {
            Destination.PREVIOUS -> viewportWidth
            Destination.CURRENT -> 0f
            Destination.NEXT -> -viewportWidth
        }
    }

    /**
     * Animation time is bounded and a function of remaining distance,
     * rather than triggering a fixed-duration React page transition.
     */
    fun settleDurationMs(
        startOffset: Float,
        targetOffset: Float,
        viewportWidth: Float,
    ): Long {
        if (!startOffset.isFinite() || !targetOffset.isFinite() ||
            !viewportWidth.isFinite() || viewportWidth <= 0f) return 180L
        val fraction = min(1f, max(0f, abs(targetOffset - startOffset) / viewportWidth))
        return (120f + fraction * 130f).toLong().coerceIn(120L, 250L)
    }
}
