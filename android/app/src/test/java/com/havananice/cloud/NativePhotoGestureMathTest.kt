package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativePhotoGestureMathTest {
    private val viewport = NativePhotoGestureMath.Extent(400f, 800f)
    private val photo = NativePhotoGestureMath.Extent(1600f, 1200f)

    @Test fun fitCenterMatchesContainWithoutCroppingPortraitOrLandscape() {
        val fitted = NativePhotoGestureMath.fittedExtent(photo, viewport)
        assertEquals(400f, fitted.width, 0.001f)
        assertEquals(300f, fitted.height, 0.001f)
        val vertical = NativePhotoGestureMath.fittedExtent(
            NativePhotoGestureMath.Extent(1200f, 1600f), viewport)
        assertEquals(400f, vertical.width, 0.001f)
        assertEquals(533.333f, vertical.height, 0.01f)
    }

    @Test fun limitsPanningAtNormalZoomButAllowsOnlyContentBoundsAtHigherZoom() {
        val initial = NativePhotoGestureMath.constrain(1f, 999f, -999f, photo, viewport)
        assertEquals(0f, initial.x, 0.001f)
        assertEquals(0f, initial.y, 0.001f)
        val zoomed = NativePhotoGestureMath.constrain(3f, 500f, -500f, photo, viewport)
        assertEquals(400f, zoomed.x, 0.001f)
        assertEquals(-50f, zoomed.y, 0.001f)
    }

    @Test fun doubleTapAndPinchCannotOverzoomOrLoseBitmap() {
        val initial = NativePhotoGestureMath.Position(1f, 0f, 0f)
        val tapped = NativePhotoGestureMath.scaleAt(initial, 2.5f, 200f, 400f, photo, viewport)
        assertEquals(2.5f, tapped.zoom, 0.001f)
        assertEquals(0f, tapped.x, 0.001f)
        assertEquals(0f, tapped.y, 0.001f)
        val maximum = NativePhotoGestureMath.scaleAt(tapped, 100f, 20f, 40f, photo, viewport)
        assertEquals(4f, maximum.zoom, 0.001f)
        val reset = NativePhotoGestureMath.scaleAt(maximum, 0.01f, 200f, 400f, photo, viewport)
        assertEquals(1f, reset.zoom, 0.001f)
        assertEquals(0f, reset.x, 0.001f)
        assertEquals(0f, reset.y, 0.001f)
    }

    @Test fun invalidGeometryCannotYieldNaNAndDoesNotMoveImage() {
        val v = NativePhotoGestureMath.constrain(
            Float.NaN, Float.POSITIVE_INFINITY, -200f,
            NativePhotoGestureMath.Extent(0f, 0f), viewport)
        assertEquals(1f, v.zoom, 0.001f)
        assertEquals(0f, v.x, 0.001f)
        assertEquals(0f, v.y, 0.001f)
        assertFalse(NativePhotoGestureMath.isZoomed(v))
    }
}
