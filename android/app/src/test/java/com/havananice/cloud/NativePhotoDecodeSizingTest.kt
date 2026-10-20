package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativePhotoDecodeSizingTest {
    @Test fun smallPhotosAreNotNeedlesslyDownsampled() {
        assertEquals(1, NativePhotoDecodeSizing.sampleSize(1200, 900))
        assertEquals(1, NativePhotoDecodeSizing.sampleSize(0, 0))
    }

    @Test fun largeHeicOrJpegPreviewsStayWithinMemoryBudget() {
        for ((w,h) in listOf(8000 to 6000, 6000 to 8000, 4032 to 3024,
            12000 to 3000, 3000 to 12000, 1000 to 10000)) {
            val sample = NativePhotoDecodeSizing.sampleSize(w,h)
            assertTrue(sample >= 1)
            assertEquals(0, sample and (sample - 1))
            val sw=(w.toLong()+sample-1)/sample
            val sh=(h.toLong()+sample-1)/sample
            assertTrue(sw <= 2560)
            assertTrue(sh <= 2560)
            assertTrue(sw*sh <= 6_000_000L)
        }
    }
}
