package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** Synthetic bytes and temporary files only; never uses real app cache. */
class NativeGalleryThumbCacheTest {
    @get:Rule val folder = TemporaryFolder()
    private val keyA = "a".repeat(64)
    private val keyB = "b".repeat(64)

    @Test fun sameSessionMayReuseThumbnailUntilAbsoluteTtl() {
        var time = 1_000_000L
        val cache = NativeGalleryThumbCache(
            folder.newFolder("private-one"), now = { time }, ttlMs = 45_000L,
        )
        val image = byteArrayOf(1, 2, 3, 4, 5)
        cache.setSession("cookie-sha-a")
        cache.write(keyA, image, "cookie-sha-a")
        assertArrayEquals(image, cache.read(keyA, "cookie-sha-a"))
        time += 44_999L
        assertArrayEquals(image, cache.read(keyA, "cookie-sha-a"))
        time += 2L
        assertNull("Repeated reads must NOT indefinitely renew stale content", cache.read(keyA, "cookie-sha-a"))
    }

    @Test fun defaultFiveMinuteRetentionServesReopenedAlbumsWithoutNewNetwork() {
        var time = 1_000_000L
        val cache = NativeGalleryThumbCache(
            folder.newFolder("private-warm"), now = { time },
        )
        cache.setSession("same-session")
        cache.write(keyA, byteArrayOf(1, 2, 3), "same-session")
        time += 299_999L
        assertArrayEquals(byteArrayOf(1, 2, 3), cache.read(keyA, "same-session"))
        time += 2L
        assertNull("Expiring the cache must not retain stale thumbnails forever",
            cache.read(keyA, "same-session"))
    }

    @Test fun sessionChangeErasesOnlyItsOwnNativeCacheAndRejectsInFlightWrites() {
        val root = folder.newFolder("private-two")
        val adjacent = folder.newFile("unrelated-private-data")
        adjacent.writeText("untouched")
        val cache = NativeGalleryThumbCache(root)
        cache.setSession("cookie-sha-a")
        cache.write(keyA, byteArrayOf(1, 2), "cookie-sha-a")
        assertNotNull(cache.read(keyA, "cookie-sha-a"))
        cache.setSession("cookie-sha-b")
        assertNull(cache.read(keyA, "cookie-sha-b"))
        cache.write(keyA, byteArrayOf(3, 4), "cookie-sha-a")
        assertNull("Async old-session result must not return", cache.read(keyA, "cookie-sha-b"))
        assertEquals("untouched", adjacent.readText())
    }

    @Test fun evictionAndNoPathTraversal() {
        var time = 1_000_000L
        val cache = NativeGalleryThumbCache(
            folder.newFolder("private-three"), maxBytes = 6, now = { time },
        )
        cache.setSession("only-one")
        cache.write(keyA, byteArrayOf(1, 2, 3, 4), "only-one")
        time += 10L
        cache.write(keyB, byteArrayOf(4, 3, 2, 1), "only-one")
        assertNull("Oldest thumbnail evicted at 6 bytes", cache.read(keyA, "only-one"))
        assertNotNull(cache.read(keyB, "only-one"))
        assertThrows(IllegalArgumentException::class.java) {
            cache.read("../../sensitive-file", "only-one")
        }
    }

    @Test fun explicitLogoutPurgesOnlyPilotImagesAndRejectsOldDownloads() {
        val root = folder.newFolder("only-native-pilot-images")
        val unrelated = folder.newFile("offline-catalog-do-not-touch")
        unrelated.writeText("private offline library must remain")
        val cache = NativeGalleryThumbCache(root)
        cache.setSession("session-before-logout")
        cache.write(keyA, byteArrayOf(1, 2, 3), "session-before-logout")
        assertNotNull(cache.read(keyA, "session-before-logout"))
        cache.clearOwnEntriesOnLogout()
        assertNull(cache.read(keyA, "session-before-logout"))
        assertTrue(root.listFiles().orEmpty().none { it.name.endsWith(".thumb") })
        cache.write(keyB, byteArrayOf(8, 9), "session-before-logout")
        assertFalse(root.resolve("$keyB.thumb").exists())
        assertEquals("private offline library must remain", unrelated.readText())
        cache.setSession("session-after-login")
        cache.write(keyA, byteArrayOf(4, 5), "session-after-login")
        assertArrayEquals(byteArrayOf(4, 5), cache.read(keyA, "session-after-login"))
    }

    @Test fun neverStoresOriginalSizedMedia() {
        val cache = NativeGalleryThumbCache(folder.newFolder("private-four"))
        cache.setSession("only-one")
        cache.write(
            keyA,
            ByteArray(NativeGalleryThumbCache.MAX_THUMBNAIL_BYTES + 1),
            "only-one",
        )
        assertNull(cache.read(keyA, "only-one"))
    }
}
