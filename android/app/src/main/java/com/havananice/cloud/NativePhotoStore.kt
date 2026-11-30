package com.havananice.cloud

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import java.io.File
import java.io.InputStream

/**
 * Single inventory owner for future native offline photo copies.
 * Access through the origin-scoped pilot message owner only.
 * Caller must establish existing catalog/opt-in authorization.
 * Never reads or deletes WebView Cache Storage, IDB, or Media3.
 */
internal class NativePhotoStore private constructor(context: Context) :
    SQLiteOpenHelper(context.applicationContext, "hn_native_photo_inventory_v1.db", null, 1) {
    private val root = File(context.applicationContext.filesDir, "hn_native_photo_copies_v1")

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE photo_copies (
                id TEXT PRIMARY KEY NOT NULL,
                account_id TEXT NOT NULL,
                media_key TEXT NOT NULL,
                revision TEXT NOT NULL,
                kind TEXT NOT NULL CHECK(kind IN ('thumbnail','preview')),
                mime TEXT NOT NULL,
                bytes INTEGER NOT NULL CHECK(bytes > 0),
                sha256 TEXT NOT NULL,
                file_name TEXT NOT NULL UNIQUE,
                verified_at INTEGER NOT NULL
            )
        """.trimIndent())
        db.execSQL("CREATE INDEX photo_identity ON photo_copies(account_id,media_key,kind)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        error("Missing native photo inventory migration $oldVersion -> $newVersion")
    }

    private data class Receipt(val fileName: String, val mime: String, val bytes: Long, val sha: String)

    private fun receipt(identity: NativePhotoIdentity): Receipt? {
        if (!identity.valid()) return null
        return readableDatabase.query("photo_copies",
            arrayOf("file_name", "mime", "bytes", "sha256"),
            "id=? AND account_id=? AND media_key=? AND revision=? AND kind=?",
            arrayOf(identity.storageId(), identity.accountId, identity.mediaKey, identity.revision, identity.kind),
            null, null, null).use { cursor ->
            if (!cursor.moveToFirst()) null else Receipt(cursor.getString(0), cursor.getString(1),
                cursor.getLong(2), cursor.getString(3))
        }
    }

    /** Missing or damaged native copy is a miss, never a reason to clear WebView. */
    @Synchronized
    fun openVerified(identity: NativePhotoIdentity): InputStream? = runCatching {
        val saved = receipt(identity) ?: return null
        if (!NativePhotoFiles.validMetadata(saved.mime, saved.bytes, saved.sha)) return null
        val file = NativePhotoFiles.resolve(root, saved.fileName) ?: return null
        if (!NativePhotoFiles.verify(file, saved.bytes, saved.sha)) return null
        file.inputStream()
    }.getOrNull()

    /** Source remains owned by caller. Exact source digest and byte count required.
     * Count all physical pilot files, including orphaned crash remnants.
     */
    @Synchronized
    fun importVerified(identity: NativePhotoIdentity, mime: String, bytes: Long, sha: String,
                       source: InputStream): Boolean {
        if (!identity.valid() || !NativePhotoFiles.validMetadata(mime, bytes, sha)) return false
        val prior = runCatching { receipt(identity) }.getOrElse { return false }
        if (prior != null) {
            val old = NativePhotoFiles.resolve(root, prior.fileName)
            if (old != null && NativePhotoFiles.verify(old, prior.bytes, prior.sha)) {
                return prior.sha == sha && prior.bytes == bytes && prior.mime == mime
            }
        }
        if (!root.isDirectory && !root.mkdirs()) return false
        val used = root.listFiles()?.filter { it.isFile }?.sumOf { it.length() } ?: return false
        if (used > NativePhotoFiles.PILOT_BYTES - bytes ||
            root.usableSpace < bytes + NativePhotoFiles.FREE_RESERVE_BYTES) return false
        val file = NativePhotoFiles.writeVerified(root, source, bytes, sha) ?: return false
        val values = ContentValues().apply {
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
        try {
            writableDatabase.insertWithOnConflict("photo_copies", null, values,
                SQLiteDatabase.CONFLICT_REPLACE).also { check(it != -1L) }
        } catch (_: Exception) {
            // Uncertain SQLite result: retain verified file, quota-counted.
            return false
        }
        prior?.let { NativePhotoFiles.resolve(root, it.fileName)?.delete() }
        return true
    }

    @Synchronized
    fun readPilot(identity: NativePhotoIdentity, expectedBytes: Long): Pair<String, ByteArray>? {
        val saved = receipt(identity) ?: return null
        if (saved.bytes != expectedBytes || expectedBytes !in 1L..(1024L * 1024)) return null
        return openVerified(identity)?.use { stream -> saved.mime to stream.readBytes() }
            ?.takeIf { it.second.size.toLong() == expectedBytes }
    }

    /** Only explicit local-copy clear, opt-out or logout may call this. */
    @Synchronized
    fun clearPilot(): Boolean {
        // Remove authorization receipts before physical files. Never touch any
        // directory other than the dedicated private pilot.
        writableDatabase.delete("photo_copies", null, null)
        val files = root.listFiles() ?: return !root.exists()
        var success = true
        for (file in files) {
            if (!file.isFile || file.canonicalFile.parentFile != root.canonicalFile || !file.delete()) success = false
        }
        return success
    }

    companion object {
        @Volatile private var instance: NativePhotoStore? = null
        fun get(context: Context): NativePhotoStore = instance ?: synchronized(this) {
            instance ?: NativePhotoStore(context.applicationContext).also { instance = it }
        }
    }
}
