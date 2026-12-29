package com.havananice.cloud

import org.junit.Assert.assertEquals
import org.junit.Test

class NativeOfflinePreferencesTest {
    @Test fun releasePreservesConsentAndQuotaButRevocationDoesNot() {
        val state = NativeOfflinePreferences.State(true, true, 5L * 1024 * 1024 * 1024, "2026-12-29T10:00:00Z")
        assertEquals(state.copy(lastSyncedAt = null), state.afterClear(true))
        assertEquals(NativeOfflinePreferences.State(false, false, NativePhotoFiles.DEFAULT_QUOTA_BYTES, null),
            state.afterClear(false))
    }
    @Test(expected = IllegalArgumentException::class)
    fun rejectsUnsupportedQuota() {
        NativeOfflinePreferences.State(true, true, 1, null)
    }
}
