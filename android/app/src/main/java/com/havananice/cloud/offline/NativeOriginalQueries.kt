package com.havananice.cloud

import android.database.sqlite.SQLiteDatabase
import com.havananice.cloud.NativeOriginalInventory.Body

/** Read-only projections; caller retains the existing database and owner monitor. */
internal class NativeOriginalQueries(private val originalPaths: NativeOriginalFilePaths) {
    data class Receipt(val name: String, val sha: String, val bytes: Long, val expires: Long, val binding: String,
                               val body:Body,val primaryMime:String?,val primaryBytes:Long?,val primarySha:String?) {
        fun matches(media:NativeOriginalMedia):Boolean = body.validFor(media) &&
            (if (body.compressed) primaryMime==media.mime && primaryBytes==media.bytes && primarySha==media.sourceSha
            else primaryMime==null && primaryBytes==null && primarySha==null)
    }

    fun policy(db: SQLiteDatabase, kind: NativeOfflineFiles.Kind): Pair<Long, Int> =
        db.query("original_policy", arrayOf("max_bytes","retention_hours"), "kind=?",
            arrayOf(originalPaths.kindName(kind)), null, null, null).use {
            check(it.moveToFirst())
            val bytes = it.getLong(0); val hours = it.getInt(1)
            check(NativeOriginalPolicy.validQuota(bytes) && NativeOriginalPolicy.validHours(hours))
            bytes to hours
        }

    fun receipt(db: SQLiteDatabase, media: NativeOriginalMedia): Receipt? =
        db.query("original_copies", arrayOf("file_name","sha256","bytes","expires_at","session_binding","mime","source_sha256",
                "primary_mime","primary_bytes","primary_sha256"),
            "id=? AND kind=? AND account_id=? AND media_key=? AND remote_id=? AND revision=?",
            arrayOf(media.storageId(), originalPaths.kindName(media.kind), media.accountId, media.mediaKey,
                media.remoteId, media.revision), null, null, null).use {
            if (it.moveToFirst()) Receipt(it.getString(0),it.getString(1),it.getLong(2),it.getLong(3),it.getString(4),
                Body(it.getString(5),it.getLong(2),if(it.isNull(6)) null else it.getString(6),!it.isNull(7)),
                if(it.isNull(7)) null else it.getString(7),if(it.isNull(8)) null else it.getLong(8),
                if(it.isNull(9)) null else it.getString(9)) else null
        }
}
