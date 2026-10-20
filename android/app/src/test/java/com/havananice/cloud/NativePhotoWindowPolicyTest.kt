package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativePhotoWindowPolicyTest {
    private fun photo(key: String, account: String = "a") =
        NativePhotoWindowPolicy.Item(key, account, "v1", "image/jpeg")
    private fun video(key: String) =
        NativePhotoWindowPolicy.Item(key, "a", "v1", "video/mp4")

    @Test fun keepsOnlyTheCurrentPhotoAndAtMostOneNeighborPerSide() {
        val items = List(10_000) { photo("photo-$it") }
        val plan = NativePhotoWindowPolicy.plan(items, 5_000, "a")
        assertEquals("photo-5000", plan.active?.key)
        assertEquals(listOf("photo-4999", "photo-5001"),
            plan.adjacent.map { it.key })
        assertEquals(3, plan.all.size)
    }

    @Test fun neverPreparesVideosOrUnverifiedPhotos() {
        val items = listOf(photo("a"), video("v"), photo("c"), photo("d"))
        val active = NativePhotoWindowPolicy.plan(items, 2, "a")
        assertEquals(listOf("c", "d"), active.all.map { it.key })
        assertNull(NativePhotoWindowPolicy.plan(items, 1, "a").active)
        assertTrue(NativePhotoWindowPolicy.plan(items, 1, "a").adjacent.isEmpty())
    }

    @Test fun disallowsCrossAccountTrashedOrUnversionedNeighbors() {
        val invalid = photo("outside", "other")
        val trashed = photo("trash").copy(isTrashed = true)
        val unversioned = photo("without-v").copy(version = "")
        val a = NativePhotoWindowPolicy.plan(
            listOf(invalid, photo("active"), trashed), 1, "a")
        assertEquals(listOf("active"), a.all.map { it.key })
        assertEquals(1, NativePhotoWindowPolicy.plan(
            listOf(photo("a"), unversioned), 0, "a").all.size)
    }

    @Test fun rejectsUnauthenticatedInvalidIndexAndDuplicateNeighborKeys() {
        val items = listOf(photo("same"), photo("same"), photo("same"))
        val result = NativePhotoWindowPolicy.plan(items, 1, "a")
        assertEquals(1, result.all.size)
        assertNull(NativePhotoWindowPolicy.plan(items, 1, "").active)
        assertNull(NativePhotoWindowPolicy.plan(items, -1, "a").active)
        assertNull(NativePhotoWindowPolicy.plan(items, 99, "a").active)
    }

    @Test fun doesNotMutateCallerSequenceOrReorderPhotos() {
        val items = mutableListOf(photo("first"), photo("middle"), photo("last"))
        val snapshot = items.toList()
        val result = NativePhotoWindowPolicy.plan(items, 1, "a")
        assertEquals(snapshot, items)
        assertEquals(listOf("middle", "first", "last"), result.all.map { it.key })
    }
}
