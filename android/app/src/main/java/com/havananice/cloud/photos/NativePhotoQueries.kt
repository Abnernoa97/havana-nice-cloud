package com.havananice.cloud

import android.database.sqlite.SQLiteDatabase
import com.havananice.cloud.NativePhotoStore.Repair

/** Read-only projections. The store owns the database, monitor and authorization. */
internal class NativePhotoQueries {
    fun photoQuota(db: SQLiteDatabase): Long =
        db.query("photo_repair_policy", arrayOf("max_photo_bytes"), "id=1", null,
            null, null, null).use {
            check(it.moveToFirst())
            it.getLong(0).also { bytes -> check(NativePhotoFiles.validQuota(bytes)) }
        }

    fun reservedBytes(db: SQLiteDatabase): Long = db.rawQuery(
        "SELECT COALESCE(SUM(bytes),0) FROM photo_repairs", null).use {
        check(it.moveToFirst()); it.getLong(0)
    }

    fun repairsEnabled(db: SQLiteDatabase): Boolean =
        db.query("photo_repair_policy", arrayOf("enabled"), "id=1", null,
            null, null, null).use { it.moveToFirst() && it.getInt(0) == 1 }

    data class Receipt(val fileName: String, val mime: String, val bytes: Long, val sha: String)

    fun receipt(db: SQLiteDatabase, identity: NativePhotoIdentity): Receipt? {
        if (!identity.valid()) return null
        return db.query("photo_copies",
            arrayOf("file_name", "mime", "bytes", "sha256"),
            "id=? AND account_id=? AND media_key=? AND revision=? AND kind=?",
            arrayOf(identity.storageId(), identity.accountId, identity.mediaKey, identity.revision, identity.kind),
            null, null, null).use { cursor ->
            if (!cursor.moveToFirst()) null else Receipt(cursor.getString(0), cursor.getString(1),
                cursor.getLong(2), cursor.getString(3))
        }
    }

    fun referencedFiles(db: SQLiteDatabase): Set<String> =
        db.query("photo_copies", arrayOf("file_name"),
            null, null, null, null, null).use { cursor ->
            buildSet { while (cursor.moveToNext()) add(cursor.getString(0)) }
        }

    fun matchingRepair(db: SQLiteDatabase, identity: NativePhotoIdentity, bytes: Long): Repair? =
        db.query("photo_repairs", arrayOf("ticket", "attempts"),
            "id=? AND account_id=? AND media_key=? AND revision=? AND kind=? AND bytes=?",
            arrayOf(identity.storageId(), identity.accountId, identity.mediaKey,
                identity.revision, identity.kind, bytes.toString()), null, null, null).use {
            if (it.moveToFirst()) Repair(identity, bytes, it.getString(0), it.getInt(1)) else null
        }

    fun pendingRepairs(db: SQLiteDatabase): List<Repair> =
        db.query("photo_repairs",
        arrayOf("account_id","media_key","revision","kind","bytes","ticket","attempts"),
        null,null,null,null,"created_at ASC","8").use { cursor ->
        buildList {
            while (cursor.moveToNext()) add(Repair(
                NativePhotoIdentity(cursor.getString(0),cursor.getString(1),cursor.getString(2),cursor.getString(3)),
                cursor.getLong(4),cursor.getString(5),cursor.getInt(6)))
        }
        }

    fun hasRepair(db: SQLiteDatabase, job: Repair): Boolean =
        db.query("photo_repairs", arrayOf("id"),
            "id=? AND ticket=?", arrayOf(job.identity.storageId(),job.ticket), null,null,null).use { it.moveToFirst() }
}
