package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativePilotSwipeWindowPolicyTest {
    private val origin = "https://cloud.example.com"
    private val a = "$origin/api/media/alpha/preview?v=1"
    private val b = "$origin/api/media/bravo/preview?v=2"
    private val c = "$origin/api/media/charlie/preview?v=3"

    private fun window(
        selected: String? = b,
        previous: String? = a,
        next: String? = c,
        viewerVisible: Boolean = true,
        modalVisible: Boolean = false,
        height: Double = 800.0,
        top: Double = 64.0,
        bottom: Double = 80.0,
    ) = NativePilotSwipeWindowPolicy.validate(
        origin, selected, previous, next,
        height, top, bottom, viewerVisible, modalVisible,
    )

    @Test fun exactSameOriginVersionedPreviewsOnly() {
        val valid = window()
        assertNotNull(valid)
        assertEquals(b, valid!!.selected)
        assertEquals(a, valid.previous)
        assertEquals(c, valid.next)
        assertEquals(0.08, valid.topFraction, 0.0001)

        assertNull(window(selected = "$origin/api/media/bravo/content?v=2"))
        assertNull(window(selected = "$origin/api/media/bravo/thumbnail?v=2"))
        assertNull(window(selected = "$origin/api/media/bravo/preview"))
        assertNull(window(selected = "http://cloud.example.com/api/media/bravo/preview?v=2"))
        assertNull(window(selected = "https://evil.example.com/api/media/bravo/preview?v=2"))
        assertNull(window(selected = "https://cloud.example.com:444/api/media/bravo/preview?v=2"))
        assertNull(window(selected = "https://person@cloud.example.com/api/media/bravo/preview?v=2"))
        assertNull(window(selected = "$b#fragment"))
        assertNull(window(selected = "$b&v=extra"))
    }

    @Test fun neighborsFailClosedWithoutLosingSafeCurrentFrame() {
        val safe = window(
            previous = "https://evil.example.com/api/media/alpha/preview?v=1",
            next = "$origin/api/media/charlie/content?v=3",
        )
        assertNotNull(safe)
        assertNull(safe!!.previous)
        assertNull(safe.next)
        val duplicates = window(previous = b, next = b)
        assertNull(duplicates!!.previous)
        assertNull(duplicates.next)
    }

    @Test fun controlsAndModalsAlwaysTakePriority() {
        assertNull(window(viewerVisible = false))
        assertNull(window(modalVisible = true))
        assertNull(window(height = Double.NaN))
        assertNull(window(height = 100.0))
        assertNull(window(top = 350.0))
        assertNull(window(bottom = 300.0))
        assertNull(window(top = Double.POSITIVE_INFINITY))
    }

    @Test fun staleDecodeCallbacksCannotEnterNewViewerOrSession() {
        val gate = NativePilotSwipeWindowLease()
        val first = gate.begin(window())
        assertTrue(gate.accepts(first, a))
        assertTrue(gate.accepts(first, b))
        assertFalse(gate.accepts(first, "https://cloud.example.com/api/media/other/preview?v=4"))
        assertNull(gate.neighbor(first, NativePilotSwipePhysics.Destination.NEXT, setOf(b)))
        assertEquals(c, gate.neighbor(
            first, NativePilotSwipePhysics.Destination.NEXT, setOf(b, c),
        ))
        val later = gate.begin(window(selected = a, previous = null, next = b))
        assertFalse(gate.accepts(first, b))
        assertNull(gate.neighbor(first, NativePilotSwipePhysics.Destination.NEXT, setOf(a, b)))
        assertTrue(gate.accepts(later, a))
        gate.invalidate()
        assertFalse(gate.accepts(later, a))
        assertNull(gate.neighbor(later, NativePilotSwipePhysics.Destination.NEXT, setOf(a, b)))
    }
}
