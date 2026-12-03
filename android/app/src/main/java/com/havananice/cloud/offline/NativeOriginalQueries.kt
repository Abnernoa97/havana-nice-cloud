package com.havananice.cloud

import android.database.sqlite.SQLiteDatabase
import com.havananice.cloud.NativeOriginalInventory.Body
import com.havananice.cloud.NativeOriginalInventory.Lease
import com.havananice.cloud.NativeOriginalInventory.ReconcileRow
import com.havananice.cloud.NativeOriginalInventory.Saved
import com.havananice.cloud.NativeOriginalInventory.Playback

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

    fun live(db: SQLiteDatabase, lease: Lease): Boolean =
        db.query("original_leases", arrayOf("id"), "id=? AND ticket=? AND kind=? AND bytes=? AND deadline=?",
            arrayOf(lease.media.storageId(), lease.ticket, originalPaths.kindName(lease.media.kind),
                lease.body.bytes.toString(), lease.deadline.toString()), null, null, null).use { it.moveToFirst() }

    fun reservedBytes(db: SQLiteDatabase, kind: NativeOfflineFiles.Kind?): Long =
        db.rawQuery("SELECT COALESCE(SUM(bytes),0) FROM original_leases" +
            if (kind == null) "" else " WHERE kind=?", kind?.let { arrayOf(originalPaths.kindName(it)) }).use {
            check(it.moveToFirst()); it.getLong(0)
        }

    fun reconcileRows(db: SQLiteDatabase, binding: String, now: Long): List<ReconcileRow> =
        db.query("original_copies",arrayOf("id","media_key","kind","file_name","session_binding","verified_at"),
            "session_binding=? AND expires_at>?",arrayOf(binding,now.toString()),
            null,null,null).use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    val kind = when (cursor.getString(2)) {
                        "audio" -> NativeOfflineFiles.Kind.AUDIO
                        "video" -> NativeOfflineFiles.Kind.VIDEO
                        else -> continue
                    }
                    add(ReconcileRow(cursor.getString(0),cursor.getString(1),kind,
                        cursor.getString(3),cursor.getString(4),cursor.getLong(5)))
                }
            }
        }

    fun saved(db: SQLiteDatabase, kind: NativeOfflineFiles.Kind, binding: String, now: Long): List<Saved> =
        db.query("original_copies",arrayOf("id","display_name","bytes","expires_at","file_name"),
            "kind=? AND session_binding=? AND expires_at>?",arrayOf(originalPaths.kindName(kind),binding,now.toString()),
            null,null,"verified_at DESC","200").use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    val bytes = cursor.getLong(2)
                    val file = originalPaths.resolve(kind,cursor.getString(4))
                    if (file?.isFile == true && file.length() == bytes)
                        add(Saved(cursor.getString(0),cursor.getString(1),bytes,cursor.getLong(3)))
                }
            }
        }

    fun playbackCandidate(db: SQLiteDatabase, id: String, binding: String, now: Long, playbackEpoch: Long): Playback? {
        return db.query("original_copies",
            arrayOf("kind","account_id","media_key","remote_id","revision","display_name","mime","bytes","source_sha256","file_name","expires_at","primary_mime","primary_bytes","primary_sha256"),
            "id=? AND session_binding=? AND expires_at>?",arrayOf(id,binding,now.toString()),
            null,null,null).use {
            if (!it.moveToFirst()) return null
            val kind = when (it.getString(0)) {
                "video" -> NativeOfflineFiles.Kind.VIDEO
                "audio" -> NativeOfflineFiles.Kind.AUDIO
                else -> return null
            }
            val compressed = !it.isNull(11)
            val media = NativeOriginalMedia.fromCatalog(kind,it.getString(1),it.getString(2),
                it.getString(3),it.getString(4),it.getString(5),
                if(compressed) it.getString(11) else it.getString(6),
                if(compressed) it.getLong(12) else it.getLong(7),
                if(compressed) { if(it.isNull(13)) null else it.getString(13) }
                else if (it.isNull(8)) null else it.getString(8),false) ?: return null
            if (media.storageId() != id) return null
            val file = originalPaths.resolve(kind,it.getString(9)) ?: return null
            Playback(media,file,it.getLong(10),binding,playbackEpoch,it.getLong(7))
        }
    }

    fun generation(db: SQLiteDatabase): String =
        db.query("original_guard",arrayOf("generation"),"id=1",null,null,null,null).use {
            check(it.moveToFirst()); it.getString(0)
        }

    fun existingLease(db: SQLiteDatabase, media: NativeOriginalMedia, body: Body): Lease? =
        db.query("original_leases",arrayOf("ticket","deadline"),
            "id=? AND kind=? AND bytes=?",
            arrayOf(media.storageId(),originalPaths.kindName(media.kind),body.bytes.toString()),
            null,null,null).use {
            if (it.moveToFirst()) Lease(media,it.getString(0),it.getLong(1),body) else null
        }
}
