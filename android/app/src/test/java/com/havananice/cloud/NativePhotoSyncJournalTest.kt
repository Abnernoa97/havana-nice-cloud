package com.havananice.cloud

import org.junit.Assert.assertEquals
import org.junit.Test

class NativePhotoSyncJournalTest {
    private val revision = "\"hn-catalog-abc\""
    private val sha = "a".repeat(64)
    private val catalog = NativePhotoStore.PhotoCatalog(revision, sha, 1)
    private val run = NativePhotoSyncJournal.Run("run-id", revision, sha, "owner:1", "running")

    @Test fun runningBelongsToExactPageAndCatalog() {
        assertEquals("running", run.status(catalog, "owner:1"))
        assertEquals("interrupted", run.status(catalog, "owner:2"))
        assertEquals("superseded", run.status(catalog.copy(sha = "b".repeat(64)), "owner:1"))
        assertEquals("superseded", run.status(null, "owner:1"))
        assertEquals("paused", run.copy(state = "paused").status(catalog, "owner:2"))
    }
}
