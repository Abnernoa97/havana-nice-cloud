package com.havananice.cloud

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewConfiguration
import kotlin.math.abs
import kotlin.math.min

/**
 * The PHOTO IMAGE surface only. The current PWA owns ALL visible chrome:
 * title, counter, close, details, download, delete and history.
 *
 * Real Android Canvas/GestureDetector/ScaleGestureDetector draw and handle
 * gestures off React's animation loop. Native bitmap content is injected
 * only after its authenticated cache entry has been verified.
 *
 * This view contains no network and never modifies gallery/media records.
 */
internal open class NativePhotoGestureView(context: Context) : View(context) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private var bitmap: Bitmap? = null
    private var position = NativePhotoGestureMath.Position(1f, 0f, 0f)
    private var touchStartX = 0f
    private var touchStartY = 0f
    private var wasPinching = false
    private val swipeThreshold = ViewConfiguration.get(context).scaledTouchSlop * 6f

    var onTapChrome: (() -> Unit)? = null
    var onSwipe: ((Int) -> Unit)? = null
    var onZoomChanged: ((Float) -> Unit)? = null

    private fun extent(): NativePhotoGestureMath.Extent {
        val image = bitmap
        return if (image == null) NativePhotoGestureMath.Extent(0f, 0f)
        else NativePhotoGestureMath.Extent(image.width.toFloat(), image.height.toFloat())
    }

    private fun viewport() = NativePhotoGestureMath.Extent(
        width.toFloat(), height.toFloat(),
    )

    private val scaling = ScaleGestureDetector(context,
        object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScale(detector: ScaleGestureDetector): Boolean {
                if (bitmap == null) return false
                wasPinching = true
                val before = position
                position = NativePhotoGestureMath.scaleAt(
                    before, detector.scaleFactor,
                    detector.focusX, detector.focusY,
                    extent(), viewport(),
                )
                if (position.zoom != before.zoom) onZoomChanged?.invoke(position.zoom)
                invalidate()
                return true
            }
        },
    )

    private val gestures = GestureDetector(context,
        object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(event: MotionEvent): Boolean = bitmap != null

            override fun onScroll(
                start: MotionEvent?,
                current: MotionEvent,
                distanceX: Float,
                distanceY: Float,
            ): Boolean {
                if (bitmap == null || scaling.isInProgress ||
                    !NativePhotoGestureMath.isZoomed(position)) return false
                position = NativePhotoGestureMath.constrain(
                    position.zoom, position.x - distanceX, position.y - distanceY,
                    extent(), viewport(),
                )
                invalidate()
                return true
            }

            override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                onTapChrome?.invoke()
                return true
            }

            override fun onDoubleTap(e: MotionEvent): Boolean {
                if (bitmap == null) return false
                position = if (NativePhotoGestureMath.isZoomed(position)) {
                    NativePhotoGestureMath.Position(1f, 0f, 0f)
                } else {
                    NativePhotoGestureMath.scaleAt(
                        position, 2.5f, e.x, e.y, extent(), viewport(),
                    )
                }
                onZoomChanged?.invoke(position.zoom)
                invalidate()
                return true
            }
        },
    )

    /** The owning controller holds no bitmap beyond its own lifecycle. */
    fun show(image: Bitmap?) {
        bitmap = image
        position = NativePhotoGestureMath.Position(1f, 0f, 0f)
        wasPinching = false
        onZoomChanged?.invoke(1f)
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val image = bitmap ?: return
        if (width <= 0 || height <= 0) return
        val fit = min(width.toFloat() / image.width, height.toFloat() / image.height)
        val scale = fit * position.zoom
        canvas.save()
        canvas.translate(width / 2f + position.x, height / 2f + position.y)
        canvas.scale(scale, scale)
        canvas.drawBitmap(image, -image.width / 2f, -image.height / 2f, paint)
        canvas.restore()
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (bitmap == null) return false
        if (event.actionMasked == MotionEvent.ACTION_DOWN) {
            touchStartX = event.x
            touchStartY = event.y
            wasPinching = false
        }
        if (event.pointerCount > 1) wasPinching = true
        scaling.onTouchEvent(event)
        // Multi-touch gestures are owned by ScaleGestureDetector, never by
        // the single-finger carousel swipe handler.
        if (!scaling.isInProgress && event.pointerCount == 1) {
            gestures.onTouchEvent(event)
        }
        if (event.actionMasked == MotionEvent.ACTION_UP) {
            val dx = event.x - touchStartX
            val dy = event.y - touchStartY
            if (!wasPinching && !NativePhotoGestureMath.isZoomed(position) &&
                abs(dx) > swipeThreshold && abs(dx) > abs(dy) * 1.25f) {
                // Sign matches the existing carousel: swipe left advances.
                onSwipe?.invoke(if (dx < 0f) 1 else -1)
            }
        }
        if (event.actionMasked == MotionEvent.ACTION_CANCEL) wasPinching = false
        return true
    }

    override fun onDetachedFromWindow() {
        show(null)
        onTapChrome = null
        onSwipe = null
        onZoomChanged = null
        super.onDetachedFromWindow()
    }
}
