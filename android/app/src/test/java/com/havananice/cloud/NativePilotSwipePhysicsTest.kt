package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativePilotSwipePhysicsTest {
    private val model = NativePilotSwipePhysics

    @Test fun followsFingerOnEveryMoveWithoutWaitingForRelease() {
        assertEquals(-28f, model.dragOffset(-28f, 400f, true, true), 0.01f)
        assertEquals(-135f, model.dragOffset(-135f, 400f, true, true), 0.01f)
        assertEquals(84f, model.dragOffset(84f, 400f, true, true), 0.01f)
        assertEquals(-400f, model.dragOffset(-900f, 400f, true, true), 0.01f)
    }

    @Test fun preventsSwipeIntoMissingOrUnverifiedNeighbors() {
        assertEquals(-16f, model.dragOffset(-100f, 400f, true, false), 0.01f)
        assertEquals(16f, model.dragOffset(100f, 400f, false, true), 0.01f)
        assertEquals(NativePilotSwipePhysics.Destination.CURRENT,
            model.destination(-200f, -1600f, 400f, true, false))
        assertEquals(NativePilotSwipePhysics.Destination.CURRENT,
            model.destination(200f, 1600f, 400f, false, true))
    }

    @Test fun shortReleaseReturnsToCurrentPhoto() {
        assertEquals(NativePilotSwipePhysics.Destination.CURRENT,
            model.destination(-40f, -200f, 400f, true, true))
        assertEquals(NativePilotSwipePhysics.Destination.CURRENT,
            model.destination(35f, 250f, 400f, true, true))
    }

    @Test fun dragAndVelocityChooseCorrectNeighbor() {
        assertEquals(NativePilotSwipePhysics.Destination.NEXT,
            model.destination(-102f, -80f, 400f, true, true))
        assertEquals(NativePilotSwipePhysics.Destination.PREVIOUS,
            model.destination(102f, 80f, 400f, true, true))
        assertEquals(NativePilotSwipePhysics.Destination.NEXT,
            model.destination(-28f, -1000f, 400f, true, true))
        assertEquals(NativePilotSwipePhysics.Destination.PREVIOUS,
            model.destination(28f, 1100f, 400f, true, true))
        assertEquals(NativePilotSwipePhysics.Destination.CURRENT,
            model.destination(-28f, 1100f, 400f, true, true))
    }

    @Test fun uncachedButExistingNeighborFallsBackToOriginalReactWithoutBlankCanvas() {
        // Slow long drag and fast fling both navigate an EXISTING neighbor
        // even before its optional private-cache bitmap is decoded.
        assertEquals(NativePilotSwipePhysics.Destination.NEXT,
            model.missingNeighborFallback(
                -112f, -180f, 400f,
                false, true, false, false,
            ))
        assertEquals(NativePilotSwipePhysics.Destination.PREVIOUS,
            model.missingNeighborFallback(
                28f, 1100f, 400f,
                true, false, false, false,
            ))
        // Native Canvas already owns a loaded neighbor: never double-navigate.
        assertEquals(NativePilotSwipePhysics.Destination.CURRENT,
            model.missingNeighborFallback(
                -112f, -180f, 400f,
                false, true, false, true,
            ))
        // A true end of the gallery must NOT invent a neighboring slide.
        assertEquals(NativePilotSwipePhysics.Destination.CURRENT,
            model.missingNeighborFallback(
                -180f, -2000f, 400f,
                false, false, false, false,
            ))
        // Small, contradictory, or invalid gestures must not change photos.
        assertEquals(NativePilotSwipePhysics.Destination.CURRENT,
            model.missingNeighborFallback(
                -12f, -150f, 400f,
                false, true, false, false,
            ))
        assertEquals(NativePilotSwipePhysics.Destination.CURRENT,
            model.missingNeighborFallback(
                -30f, 1200f, 400f,
                false, true, false, false,
            ))
        assertEquals(NativePilotSwipePhysics.Destination.CURRENT,
            model.missingNeighborFallback(
                -120f, -1500f, Float.NaN,
                false, true, false, false,
            ))
    }

    @Test fun invalidDimensionsOrNaNAlwaysFailClosed() {
        assertEquals(0f, model.dragOffset(Float.NaN, 300f, true, true), 0f)
        assertEquals(0f, model.dragOffset(120f, 0f, true, true), 0f)
        assertEquals(NativePilotSwipePhysics.Destination.CURRENT,
            model.destination(-99f, -1300f, Float.NaN, true, true))
        assertEquals(0f, model.targetOffset(NativePilotSwipePhysics.Destination.NEXT, Float.NaN), 0f)
    }

    @Test fun settlementIsBoundedAndDirectionMatchesReactCarousel() {
        assertEquals(-400f, model.targetOffset(NativePilotSwipePhysics.Destination.NEXT, 400f), 0.01f)
        assertEquals(400f, model.targetOffset(NativePilotSwipePhysics.Destination.PREVIOUS, 400f), 0.01f)
        assertEquals(0f, model.targetOffset(NativePilotSwipePhysics.Destination.CURRENT, 400f), 0.01f)
        assertTrue(model.settleDurationMs(-200f, -400f, 400f) in 120L..250L)
        assertTrue(model.settleDurationMs(0f, 0f, 400f) in 120L..250L)
    }
}
