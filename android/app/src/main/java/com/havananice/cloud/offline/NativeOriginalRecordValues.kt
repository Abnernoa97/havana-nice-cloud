package com.havananice.cloud

import android.content.ContentValues
import com.havananice.cloud.NativeOriginalInventory.Body
import com.havananice.cloud.NativeOriginalInventory.Lease

/** Values only; all database writes and transaction ownership stay in NativeOriginalInventory. */
internal class NativeOriginalRecordValues(private val originalPaths: NativeOriginalFilePaths) {
    fun lease(lease: Lease): ContentValues {
        val media = lease.media
        val body = lease.body
        return ContentValues().apply {
            put("id", media.storageId()); put("ticket", lease.ticket)
            put("kind", originalPaths.kindName(media.kind)); put("bytes", body.bytes); put("deadline", lease.deadline)
        }
    }

    fun receipt(media: NativeOriginalMedia, body: Body, verified: NativeOfflineFiles.VerifiedCopy,
                now: Long, hours: Int, binding: String): ContentValues =
        ContentValues().apply {
            put("id", media.storageId()); put("kind", originalPaths.kindName(media.kind))
            put("account_id", media.accountId); put("media_key", media.mediaKey)
            put("remote_id", media.remoteId); put("revision", media.revision)
            put("mime", body.mime); put("bytes", body.bytes)
            put("source_sha256", body.sha); put("sha256", verified.sha)
            if (body.compressed) {
                put("primary_mime",media.mime); put("primary_bytes",media.bytes)
                put("primary_sha256",media.sourceSha)
            }
            put("file_name", verified.file.name); put("verified_at", now)
            // Smart Offline receipts never expire by age; leases still do.
            // Keep the historical policy for builds with the native flag off.
            put("expires_at", NativeOriginalPolicy.receiptExpiry(now,hours,body.compressed,NativePhotoQueueFeature.ENABLED))
            put("session_binding",binding); put("display_name",media.displayName)
        }
}
