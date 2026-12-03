package com.havananice.cloud

import android.content.ContentValues
import java.io.File

/** Record construction only. No database writes or independent state. */
internal object NativePhotoRecordValues {
    fun receipt(identity: NativePhotoIdentity, mime: String, bytes: Long, sha: String, file: File): ContentValues =
        ContentValues().apply {
            put("id", identity.storageId())
            put("account_id", identity.accountId)
            put("media_key", identity.mediaKey)
            put("revision", identity.revision)
            put("kind", identity.kind)
            put("mime", mime)
            put("bytes", bytes)
            put("sha256", sha)
            put("file_name", file.name)
            put("verified_at", System.currentTimeMillis())
        }

    fun repair(identity: NativePhotoIdentity, bytes: Long): ContentValues =
        ContentValues().apply {
            put("id", identity.storageId())
            put("ticket", java.util.UUID.randomUUID().toString())
            put("account_id", identity.accountId)
            put("media_key", identity.mediaKey)
            put("revision", identity.revision)
            put("kind", identity.kind)
            put("bytes", bytes)
            put("created_at", System.currentTimeMillis())
        }
}
