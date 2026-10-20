package com.havananice.cloud

import kotlin.math.max
import kotlin.math.min

/**
 * Pixel geometry for the native photo surface, independent of Android Views.
 *
 * The same object-fit:contain rules used by the existing WebView viewer:
 * center image at its intrinsic aspect ratio, keep zoom between 1x and 4x
 * and clamp panning so an enlarged photo cannot disappear from the screen.
 * No network, media reads, cache mutations or UI layout changes.
 */
internal object NativePhotoGestureMath {
    data class Extent(val width: Float, val height: Float)
    data class Position(val zoom: Float, val x: Float, val y: Float)

    fun fittedExtent(photo: Extent, viewport: Extent): Extent {
        if (photo.width <= 0f || photo.height <= 0f ||
            viewport.width <= 0f || viewport.height <= 0f) return Extent(0f, 0f)
        val fit = min(viewport.width / photo.width, viewport.height / photo.height)
        return Extent(photo.width * fit, photo.height * fit)
    }

    fun constrain(
        requestedZoom: Float,
        requestedX: Float,
        requestedY: Float,
        photo: Extent,
        viewport: Extent,
    ): Position {
        val zoom = if (requestedZoom.isFinite()) requestedZoom.coerceIn(1f, 4f) else 1f
        val fitted = fittedExtent(photo, viewport)
        val limitX = max(0f, (fitted.width * zoom - viewport.width) / 2f)
        val limitY = max(0f, (fitted.height * zoom - viewport.height) / 2f)
        val x = if (requestedX.isFinite()) requestedX.coerceIn(-limitX, limitX) else 0f
        val y = if (requestedY.isFinite()) requestedY.coerceIn(-limitY, limitY) else 0f
        return Position(zoom, x, y)
    }

    /**
     * Keep the bitmap coordinate under the user's pinch focal point anchored.
     * x/y represent bitmap-center translation relative to viewport center.
     */
    fun scaleAt(
        original: Position,
        scaleFactor: Float,
        focusX: Float,
        focusY: Float,
        photo: Extent,
        viewport: Extent,
    ): Position {
        if (!scaleFactor.isFinite() || scaleFactor <= 0f) return original
        val nextZoom = (original.zoom * scaleFactor).coerceIn(1f, 4f)
        val ratio = nextZoom / original.zoom.coerceAtLeast(1f)
        val centerX = viewport.width / 2f
        val centerY = viewport.height / 2f
        val anchorX = focusX - centerX
        val anchorY = focusY - centerY
        return constrain(
            nextZoom,
            original.x * ratio + anchorX * (1f - ratio),
            original.y * ratio + anchorY * (1f - ratio),
            photo, viewport,
        )
    }

    fun isZoomed(position: Position): Boolean = position.zoom > 1.01f
}
