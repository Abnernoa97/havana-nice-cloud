package com.havananice.cloud

import org.junit.Assert.*
import org.junit.Test

class NativeOriginalMediaTest {
    private fun item(kind: NativeOfflineFiles.Kind = NativeOfflineFiles.Kind.VIDEO,
                     account: String = "a", key: String = "k", remote: String = "r",
                     revision: String = "2026-11-30T08:00:00Z",
                     name: String = "original.mp4", mime: String = "video/mp4",
                     bytes: Long = 1024L, sha: String? = null, trashed: Boolean = false) =
        NativeOriginalMedia.fromCatalog(kind, account, key, remote, revision, name,
            mime, bytes, sha, trashed)

    @Test fun originalsBindAccountKindRemoteRevisionSizeAndDigest() {
        val base = item()!!
        assertNotEquals(base.storageId(), item(account = "b")!!.storageId())
        assertNotEquals(base.storageId(), item(key = "k2")!!.storageId())
        assertNotEquals(base.storageId(), item(remote = "r2")!!.storageId())
        assertNotEquals(base.storageId(), item(revision = "2026-11-29")!!.storageId())
        assertNotEquals(base.storageId(), item(bytes = 1025)!!.storageId())
        assertNotEquals(base.storageId(), item(sha = "a".repeat(64))!!.storageId())
        assertNull(base.sourceSha)
        assertEquals("a".repeat(64), item(sha = "A".repeat(64))!!.sourceSha)
        assertNull(item(sha = "invalid"))
        assertNull(item(trashed = true))
        assertNull(item(revision = ""))
        assertNull(item(remote = ""))
        assertNull(item(kind = NativeOfflineFiles.Kind.PHOTO))
        assertNull(item(mime = "image/jpeg"))
        assertNull(item(bytes = 0))
    }

    @Test fun audioReusesCanonicalMp3M4aAdmission() {
        val kind = NativeOfflineFiles.Kind.AUDIO
        assertEquals("audio/mpeg", item(kind, name = "track.mp3", mime = "audio/mp3")!!.mime)
        assertEquals("audio/mp4", item(kind, name = "track.m4a", mime = "audio/x-m4a")!!.mime)
        assertNull(item(kind, name = "track.mp3", mime = "audio/mp4"))
        assertNull(item(kind, name = "track.wav", mime = "audio/wav"))
        assertNull(item(kind, name = "track.mp3", mime = "audio/mpeg", bytes = 3_000_000_001L))
    }
    @Test fun standaloneVideoIdentityMatchesCanonicalAndNeverUsesPhotoFallback() {
        fun video(account:String?="a",remote:String?="r",modified:String?="2026-11-30T08:00:00Z",
                  uploaded:String?=null,mime:String?="video/mp4",bytes:Long?=1024,
                  sha:String?=null,trashed:Boolean=false)=NativeOriginalMedia.fromOfflineVideoCatalog(
            account,"k",remote,modified,uploaded,"original.mp4",mime,bytes,sha,trashed)
        val canonical=item()!!
        assertEquals(canonical.storageId(),video()!!.storageId())
        assertEquals(canonical.storageId(),video(modified="",uploaded=canonical.revision)!!.storageId())
        assertNotEquals(canonical.storageId(),video(account="b")!!.storageId())
        assertNotEquals(canonical.storageId(),video(remote="changed")!!.storageId())
        assertNotEquals(canonical.storageId(),video(bytes=2048)!!.storageId())
        assertNotEquals(canonical.storageId(),video(sha="a".repeat(64))!!.storageId())
        assertNull(video(modified=null,uploaded=null))
        assertNull(video(modified="null",uploaded=" "))
        assertNull(video(mime="audio/mp4"))
        assertNull(video(mime="image/jpeg"))
        assertNull(video(bytes=null))
        assertNull(video(sha="broken"))
        assertNull(video(trashed=true))
    }
}
