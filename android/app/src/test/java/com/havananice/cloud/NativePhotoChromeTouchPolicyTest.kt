package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativePhotoChromeTouchPolicyTest {
    @Test fun originalTopAndBottomWebviewControlsReceiveClicks() {
        val height = 1000
        assertTrue(NativePhotoChromeTouchPolicy.shouldPassToWeb(0f,height,0.09,0.12))
        assertTrue(NativePhotoChromeTouchPolicy.shouldPassToWeb(89f,height,0.09,0.12))
        assertFalse(NativePhotoChromeTouchPolicy.shouldPassToWeb(90f,height,0.09,0.12))
        assertFalse(NativePhotoChromeTouchPolicy.shouldPassToWeb(879f,height,0.09,0.12))
        assertTrue(NativePhotoChromeTouchPolicy.shouldPassToWeb(880f,height,0.09,0.12))
    }

    @Test fun everySuspiciousOrUnknownGeometryFallsBackToOriginalWebview() {
        assertTrue(NativePhotoChromeTouchPolicy.shouldPassToWeb(400f,0,0.1,0.1))
        assertTrue(NativePhotoChromeTouchPolicy.shouldPassToWeb(Float.NaN,1000,0.1,0.1))
        assertTrue(NativePhotoChromeTouchPolicy.shouldPassToWeb(400f,1000,0.75,0.1))
        assertTrue(NativePhotoChromeTouchPolicy.shouldPassToWeb(400f,1000,Double.NaN,0.1))
        assertTrue(NativePhotoChromeTouchPolicy.shouldPassToWeb(400f,1000,0.35,0.35))
    }
}
