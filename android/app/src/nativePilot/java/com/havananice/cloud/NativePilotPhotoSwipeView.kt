package com.havananice.cloud

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.animation.PathInterpolator
import kotlin.math.abs
import kotlin.math.min

/**
 * An independent Android-rendered image strip for the NATIVE PILOT variant.
 *
 * The user sees each horizontal MOVE immediately in Canvas with current and
 * already-provided neighboring bitmaps. The PWA does not animate these frames.
 *
 * NOT mounted by the frozen MainActivity: integration must be accomplished in
 * pilot-only code after verifying the shell boundary. This component by
 * itself is NOT proof that the app already has continuous native swiping.
 */
internal class NativePilotPhotoSwipeView(context: Context) : View(context) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
    private val physics = NativePilotSwipePhysics

    private var previous: Bitmap? = null
    private var current: Bitmap? = null
    private var next: Bitmap? = null
    private var offsetX = 0f
    private var downX = 0f
    private var downY = 0f
    private var dragging = false
    private var cancelledByMultitouch = false
    private var tracker: VelocityTracker? = null
    private var animator: ValueAnimator? = null

    /** A receiver must update frames using authenticated already-decoded data. */
    var onMoveCommitted: ((NativePilotSwipePhysics.Destination) -> Unit)? = null

    fun bindFrames(before: Bitmap?, displayed: Bitmap?, after: Bitmap?) {
        animator?.cancel()
        animator = null
        previous = before
        current = displayed
        next = after
        dragging = false
        cancelledByMultitouch = false
        offsetX = 0f
        tracker?.recycle()
        tracker = null
        invalidate()
    }

    fun clearPrivateFrames() {
        bindFrames(null, null, null)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (width <= 0 || height <= 0) return
        current ?: return

        // Always draw current AND the authenticated neighboring bitmap in
        // one Canvas pass. No black placeholder, WebView scroll or bitmap
        // fetching occurs during a swipe. The incoming frame is optional.
        drawFitted(canvas, previous, offsetX - width)
        drawFitted(canvas, current, offsetX)
        drawFitted(canvas, next, offsetX + width)
    }

    private fun drawFitted(canvas: Canvas, bitmap: Bitmap?, translateX: Float) {
        if (bitmap == null || bitmap.width <= 0 || bitmap.height <= 0) return
        val fitted = min(width.toFloat() / bitmap.width, height.toFloat() / bitmap.height)
        canvas.save()
        canvas.clipRect(0f, 0f, width.toFloat(), height.toFloat())
        canvas.translate(translateX + width / 2f, height / 2f)
        canvas.scale(fitted, fitted)
        canvas.drawBitmap(bitmap, -bitmap.width / 2f, -bitmap.height / 2f, paint)
        canvas.restore()
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (current == null) return false
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                animator?.cancel()
                animator = null
                downX = event.x
                downY = event.y
                dragging = false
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
                return false
            }
            MotionEvent.ACTION_MOVE -> {
                if (cancelledByMultitouch || event.pointerCount != 1) return false
                val dx = event.x - downX
                val dy = event.y - downY
                if (!dragging &&
                    abs(dx) >= touchSlop &&
                    abs(dx) > abs(dy) * 1.25f) dragging = true
                if (dragging) {
                    tracker?.addMovement(event)
                    offsetX = physics.dragOffset(dx, width.toFloat(), previous != null, next != null)
                    invalidate()
                }
                return true
            }
            MotionEvent.ACTION_UP -> {
                if (cancelledByMultitouch) {
                    resetGesture()
                    return false
                }
                tracker?.addMovement(event)
                tracker?.computeCurrentVelocity(1000)
                val velocity = tracker?.xVelocity ?: 0f
                val destination = if (dragging) physics.destination(
                    offsetX, velocity, width.toFloat(),
                    previous != null, next != null,
                ) else NativePilotSwipePhysics.Destination.CURRENT
                settle(destination)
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
                        // Do not invent a destination or fetch its pixels.
                        // The controller alone may provide the next frame.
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
        super.onDetachedFromWindow()
    }
}
