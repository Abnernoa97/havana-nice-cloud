package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeGalleryPerfCountersTest {
    @Test fun tracksMemoryOnlyDiagnosticsWithoutUserContent() {
        NativeGalleryPerfCounters.reset()
        NativeGalleryPerfCounters.cacheResult(NativeGalleryRoutePolicy.Tier.THUMBNAIL,true)
        NativeGalleryPerfCounters.cacheResult(NativeGalleryRoutePolicy.Tier.THUMBNAIL,false)
        NativeGalleryPerfCounters.cacheResult(NativeGalleryRoutePolicy.Tier.DISPLAY_PREVIEW,false)
        NativeGalleryPerfCounters.firstByte(80)
        NativeGalleryPerfCounters.firstByte(120)
        NativeGalleryPerfCounters.firstByte(-1)
        NativeGalleryPerfCounters.upstreamFailure()
        val report = NativeGalleryPerfCounters.report()
        assertTrue(report.contains("thumbnail cache hit/miss: 1/1"))
        assertTrue(report.contains("preview cache hit/miss: 0/1"))
        assertTrue(report.contains("mean upstream first-byte ms: 100"))
        assertTrue(report.contains("first-byte samples: 2"))
        assertTrue(report.contains("upstream errors: 1"))
        assertFalse(report.contains("https://"))
        assertFalse(report.contains("Cookie:"))
        NativeGalleryPerfCounters.reset()
        assertTrue(NativeGalleryPerfCounters.report().contains("mean upstream first-byte ms: N/A"))
    }
}
