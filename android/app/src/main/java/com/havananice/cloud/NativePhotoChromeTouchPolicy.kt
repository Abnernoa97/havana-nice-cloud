package com.havananice.cloud

/**
 * Pure pixel-space policy for deciding which touches must stay owned by the
 * original WebView chrome, not the native Canvas.
 *
 * The view AND the WebView use the same full-screen parent coordinates. A
 * gesture beginning in protected chrome keeps its owner until UP/CANCEL.
 */
internal object NativePhotoChromeTouchPolicy {
    fun shouldPassToWeb(
        downY: Float,
        overlayHeightPx: Int,
        topFraction: Double,
        bottomFraction: Double,
    ): Boolean {
        if (!downY.isFinite() || overlayHeightPx <= 0 ||
            !topFraction.isFinite() || !bottomFraction.isFinite() ||
            topFraction !in 0.0..0.35 || bottomFraction !in 0.0..0.35 ||
            topFraction + bottomFraction >= 0.7) return true
        val top = overlayHeightPx * topFraction
        val bottomEdge = overlayHeightPx * (1.0 - bottomFraction)
        return downY < top || downY >= bottomEdge
    }
}
