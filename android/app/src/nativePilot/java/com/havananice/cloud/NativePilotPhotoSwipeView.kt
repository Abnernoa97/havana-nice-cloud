package com.havananice.cloud

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.animation.PathInterpolator
import kotlin.math.abs
import kotlin.math.min

/**
 * Pilot-only Android Canvas photo strip. Bitmap objects MUST already have
 * passed the existing authenticated, session-scoped preview cache checks.
 *
 * Preserves native pinch, zoom, pan and double-tap while implementing the
 * continuous horizontal drag. NO WebView, network, filesystem, or PWA edits.
 *
 * Still not mounted in MainActivity. A separate pilot-only host must first
 * enforce NativePilotSwipeWindowPolicy and Chrome/modal touch ownership.
 */
internal class NativePilotPhotoSwipeView(context: Context) : View(context) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
    private val physics = NativePilotSwipePhysics

    private var previous: Bitmap? = null
    private var current: Bitmap? = null
    private var next: Bitmap? = null
    // The DOM establishes whether a neighboring slide actually exists;
    // the bitmap may become available only after we show the current frame.
    private var expectedPrevious = false
    private var expectedNext = false
    // Freeze decoded-neighbor ownership for each touch gesture. A late
    // cache callback must not switch from WebView fallback to Canvas halfway.
    private var gesturePreviousDecoded = false
    private var gestureNextDecoded = false
    private var offsetX = 0f
    private var downX = 0f
    private var downY = 0f
    private var lastX = 0f
    private var lastY = 0f
    private var dragging = false
    private var cancelledByMultitouch = false
    private var chromeGesture = false
    private var topFraction = 0.0
    private var bottomFraction = 0.0
    private var tracker: VelocityTracker? = null
    private var animator: ValueAnimator? = null
    private var position = NativePhotoGestureMath.Position(1f, 0f, 0f)

    /** The pilot host, never the bitmap view, owns selection and session. */
    var onMoveCommitted: ((NativePilotSwipePhysics.Destination) -> Unit)? = null
    /** Delegate existing toolbar touches to the untouched WebView. */
    var onChromeTouch: ((MotionEvent) -> Boolean)? = null
    /** Toggle the original WebView photo controls on a single tap. */
    var onPhotoTap: (() -> Unit)? = null
    var onZoomChanged: ((Float) -> Unit)? = null

    private fun photoExtent(): NativePhotoGestureMath.Extent {
        val photo = current
        return if (photo == null) NativePhotoGestureMath.Extent(0f, 0f)
        else NativePhotoGestureMath.Extent(photo.width.toFloat(), photo.height.toFloat())
    }

    private fun viewport() = NativePhotoGestureMath.Extent(width.toFloat(), height.toFloat())

    private val scaleDetector = ScaleGestureDetector(context,
        object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScale(detector: ScaleGestureDetector): Boolean {
                if (current == null) return false
                cancelledByMultitouch = true
                offsetX = 0f
                val before = position
                position = NativePhotoGestureMath.scaleAt(
                    before, detector.scaleFactor, detector.focusX, detector.focusY,
                    photoExtent(), viewport(),
                )
                if (position.zoom != before.zoom) onZoomChanged?.invoke(position.zoom)
                invalidate()
                return true
            }
        },
    )

    private val taps = GestureDetector(context,
        object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(event: MotionEvent): Boolean = current != null

            override fun onSingleTapConfirmed(event: MotionEvent): Boolean {
                if (current == null || dragging || cancelledByMultitouch) return false
                onPhotoTap?.invoke()
                return true
            }

            override fun onDoubleTap(event: MotionEvent): Boolean {
                if (current == null) return false
                // Zooming has precedence over swiping. Tap again to return
                // to the natural, centered photo with no page navigation.
                position = if (NativePhotoGestureMath.isZoomed(position)) {
                    NativePhotoGestureMath.Position(1f, 0f, 0f)
                } else {
                    NativePhotoGestureMath.scaleAt(
                        position, 2.5f, event.x, event.y,
                        photoExtent(), viewport(),
                    )
                }
                offsetX = 0f
                animator?.cancel()
                animator = null
                onZoomChanged?.invoke(position.zoom)
                invalidate()
                return true
            }
        },
    )

    /** Bound to real React toolbar dimensions; never a guessed dp inset. */
    fun setChromeFractions(top: Double, bottom: Double) {
        if (!top.isFinite() || !bottom.isFinite() ||
            top < 0.0 || bottom < 0.0 ||
            top > 0.35 || bottom > 0.35 || top + bottom >= 0.7) return
        topFraction = top
        bottomFraction = bottom
        invalidate()
    }

    fun bindFrames(before: Bitmap?, displayed: Bitmap?, after: Bitmap?) {
        animator?.cancel()
        animator = null
        previous = before
        current = displayed
        next = after
        dragging = false
        gesturePreviousDecoded = false
        gestureNextDecoded = false
        cancelledByMultitouch = false
        chromeGesture = false
        offsetX = 0f
        position = NativePhotoGestureMath.Position(1f, 0f, 0f)
        tracker?.recycle()
        tracker = null
        onZoomChanged?.invoke(1f)
        invalidate()
    }

    /**
     * Record only DOM-verified neighbors. An absent neighbor is a real edge;
     * a present but not decoded neighbor may use the old React carousel.
     */
    fun setExpectedNeighbors(before: Boolean, after: Boolean) {
        expectedPrevious = before
        expectedNext = after
    }

    /** Add authorized neighbors without resetting a moving/zoomed frame. */
    fun updateNeighborFrames(before: Bitmap?, after: Bitmap?) {
        previous = before
        next = after
        invalidate()
    }

    fun clearPrivateFrames() {
        expectedPrevious = false
        expectedNext = false
        bindFrames(null, null, null)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (width <= 0 || height <= 0 || current == null) return
        val top = (height * topFraction).toInt().coerceIn(0, height)
        val bottom = (height * bottomFraction).toInt().coerceIn(0, height)
        canvas.save()
        canvas.clipRect(0, top, width, (height - bottom).coerceAtLeast(top))
        // Current and already-decoded neighbors are composed in one Canvas
        // frame on EVERY MOVE; zoomed pictures stay on their own page.
        if (!NativePhotoGestureMath.isZoomed(position)) {
            drawFitted(canvas,
                if (!dragging || gesturePreviousDecoded) previous else null,
                offsetX - width, false)
            drawFitted(canvas,
                if (!dragging || gestureNextDecoded) next else null,
                offsetX + width, false)
        }
        drawFitted(canvas, current, offsetX, true)
        canvas.restore()
    }

    private fun drawFitted(
        canvas: Canvas, bitmap: Bitmap?, translateX: Float, isCurrent: Boolean,
    ) {
        if (bitmap == null || bitmap.width <= 0 || bitmap.height <= 0) return
        val fitted = min(width.toFloat() / bitmap.width, height.toFloat() / bitmap.height)
        val transform = if (isCurrent) position
        else NativePhotoGestureMath.Position(1f, 0f, 0f)
        canvas.save()
        canvas.clipRect(0f, 0f, width.toFloat(), height.toFloat())
        canvas.translate(
            translateX + width / 2f + transform.x,
            height / 2f + transform.y,
        )
        canvas.scale(fitted * transform.zoom, fitted * transform.zoom)
        canvas.drawBitmap(bitmap, -bitmap.width / 2f, -bitmap.height / 2f, paint)
        canvas.restore()
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (current == null) return false
        if (event.actionMasked == MotionEvent.ACTION_DOWN) {
            chromeGesture = NativePhotoChromeTouchPolicy.shouldPassToWeb(
                event.y, height, topFraction, bottomFraction,
            )
        }
        if (chromeGesture) {
            if (event.actionMasked == MotionEvent.ACTION_DOWN) {
                // Back, Details, Download and Delete always take precedence
                // over a settling photo swipe. Cancel the animator before
                // forwarding the COMPLETE chrome gesture to the WebView, so
                // its delayed completion cannot navigate after React closes
                // the original viewer.
                animator?.cancel()
                animator = null
                offsetX = 0f
                dragging = false
                invalidate()
            }
            val forwarded = onChromeTouch?.invoke(event) ?: false
            val ownedByWeb = chromeGesture
            if (event.actionMasked == MotionEvent.ACTION_UP ||
                event.actionMasked == MotionEvent.ACTION_CANCEL) chromeGesture = false
            // Mirror the frozen legacy overlay: if WebView declines DOWN,
            // Android must still deliver the rest of this chrome gesture.
            return forwarded || ownedByWeb
        }

        scaleDetector.onTouchEvent(event)
        taps.onTouchEvent(event)

        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                animator?.cancel()
                animator = null
                downX = event.x
                downY = event.y
                lastX = event.x
                lastY = event.y
                dragging = false
                gesturePreviousDecoded = previous != null
                gestureNextDecoded = next != null
                cancelledByMultitouch = false
                tracker?.recycle()
                tracker = VelocityTracker.obtain()
                tracker?.addMovement(event)
                return true
            }
            MotionEvent.ACTION_POINTER_DOWN -> {
                cancelledByMultitouch = true
                offsetX = 0f
                invalidate()
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                if (event.pointerCount != 1 || scaleDetector.isInProgress) {
                    cancelledByMultitouch = true
                    offsetX = 0f
                    invalidate()
                    return true
                }
                val dx = event.x - downX
                val dy = event.y - downY
                if (NativePhotoGestureMath.isZoomed(position)) {
                    // Zoomed photo pans within existing bitmap bounds and
                    // must NEVER accidentally trigger a page change.
                    position = NativePhotoGestureMath.constrain(
                        position.zoom,
                        position.x + event.x - lastX,
                        position.y + event.y - lastY,
                        photoExtent(), viewport(),
                    )
                    invalidate()
                } else if (!cancelledByMultitouch) {
                    if (!dragging && abs(dx) >= touchSlop &&
                        abs(dx) > abs(dy) * 1.25f) dragging = true
                    if (dragging) {
                        tracker?.addMovement(event)
                        offsetX = physics.dragOffset(
                            dx, width.toFloat(),
                            gesturePreviousDecoded, gestureNextDecoded,
                        )
                        invalidate()
                    }
                }
                lastX = event.x
                lastY = event.y
                return true
            }
            MotionEvent.ACTION_UP -> {
                if (cancelledByMultitouch || NativePhotoGestureMath.isZoomed(position)) {
                    resetGesture()
                    return true
                }
                tracker?.addMovement(event)
                tracker?.computeCurrentVelocity(1000)
                val velocity = tracker?.xVelocity ?: 0f
                // A cached neighbor animates through the native strip.
                // A valid DOM neighbor without a cached bitmap must NOT trap
                // swipes. Snap out to the original React carousel on release,
                // instead of dragging an empty native page into view.
                val nativeDestination = if (dragging) physics.destination(
                    offsetX, velocity, width.toFloat(),
                    gesturePreviousDecoded, gestureNextDecoded,
                ) else NativePilotSwipePhysics.Destination.CURRENT
                val fallbackDestination = if (dragging &&
                    nativeDestination == NativePilotSwipePhysics.Destination.CURRENT) {
                    physics.missingNeighborFallback(
                        event.x - downX, velocity, width.toFloat(),
                        expectedPrevious, expectedNext,
                        gesturePreviousDecoded, gestureNextDecoded,
                    )
                } else NativePilotSwipePhysics.Destination.CURRENT
                if (fallbackDestination != NativePilotSwipePhysics.Destination.CURRENT) {
                    // The host restores the old viewer synchronously before
                    // JS scrollTo; never attempt to animate an absent bitmap.
                    onMoveCommitted?.invoke(fallbackDestination)
                } else settle(nativeDestination)
                tracker?.recycle()
                tracker = null
                return true
            }
            MotionEvent.ACTION_CANCEL -> {
                resetGesture()
                return true
            }
        }
        return true
    }

    private fun resetGesture() {
        tracker?.recycle()
        tracker = null
        cancelledByMultitouch = false
        dragging = false
        settle(NativePilotSwipePhysics.Destination.CURRENT)
    }

    private fun settle(destination: NativePilotSwipePhysics.Destination) {
        animator?.cancel()
        val start = offsetX
        val end = physics.targetOffset(destination, width.toFloat())
        if (abs(start - end) < 0.5f) {
            offsetX = end
            invalidate()
            if (destination != NativePilotSwipePhysics.Destination.CURRENT) {
                onMoveCommitted?.invoke(destination)
            }
            return
        }
        animator = ValueAnimator.ofFloat(start, end).apply {
            duration = physics.settleDurationMs(start, end, width.toFloat())
            interpolator = PathInterpolator(0.22f, 0.78f, 0.22f, 1f)
            addUpdateListener {
                offsetX = it.animatedValue as Float
                invalidate()
            }
            addListener(object : AnimatorListenerAdapter() {
                private var wasCancelled = false
                override fun onAnimationCancel(animation: Animator) {
                    wasCancelled = true
                }
                override fun onAnimationEnd(animation: Animator) {
                    if (wasCancelled) return
                    if (destination != NativePilotSwipePhysics.Destination.CURRENT) {
                        onMoveCommitted?.invoke(destination)
                    }
                }
            })
            start()
        }
    }

    override fun onDetachedFromWindow() {
        animator?.cancel()
        animator = null
        clearPrivateFrames()
        onMoveCommitted = null
        onChromeTouch = null
        onPhotoTap = null
        onZoomChanged = null
        super.onDetachedFromWindow()
    }
}
