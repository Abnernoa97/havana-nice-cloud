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
    SQLiteOpenHelper(context.applicationContext, DB_NAME, null, 9) {
    private val root = File(context.applicationContext.filesDir, "hn_native_photo_copies_v1")
    val originals = NativeOriginalInventory(this, context.applicationContext.filesDir)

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
        createRepairQueue(db)
        createRepairPolicy(db)
        addPhotoQuota(db)
        createOriginalInventory(db)
        NativeOriginalInventory.migrate(db)
        NativeOriginalInventory.migrateGuard(db)
        NativeOriginalInventory.migratePlayback(db)
        NativeOriginalInventory.migrateCompressed(db)
    }

    private fun createRepairQueue(db: SQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE photo_repairs (
                id TEXT PRIMARY KEY NOT NULL,
                ticket TEXT NOT NULL,
                account_id TEXT NOT NULL,
                media_key TEXT NOT NULL,
                revision TEXT NOT NULL,
                kind TEXT NOT NULL CHECK(kind IN ('thumbnail','preview')),
                bytes INTEGER NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            )
        """.trimIndent())
    }

    private fun createRepairPolicy(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE photo_repair_policy (id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL CHECK(enabled IN (0,1)))")
        // Preserve v2 behavior; new jobs still require an authenticated web opt-in.
        db.execSQL("INSERT INTO photo_repair_policy (id,enabled) VALUES (1,1)")
    }

    private fun addPhotoQuota(db: SQLiteDatabase) {
        db.execSQL("ALTER TABLE photo_repair_policy ADD COLUMN max_photo_bytes INTEGER NOT NULL DEFAULT 134217728 CHECK(max_photo_bytes IN (33554432,67108864,134217728))")
    }

    /** Additive receipt schema for selected originals, in the existing DB.
     * Separate table permits large original sizes without loosening photo rules.
     * No original files are admitted until authorization/reservation is wired. */
    private fun createOriginalInventory(db: SQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE original_copies (
                id TEXT PRIMARY KEY NOT NULL,
                kind TEXT NOT NULL CHECK(kind IN ('video','audio')),
                account_id TEXT NOT NULL,
                media_key TEXT NOT NULL,
                remote_id TEXT NOT NULL,
                revision TEXT NOT NULL,
                mime TEXT NOT NULL,
                bytes INTEGER NOT NULL CHECK(bytes > 0),
                source_sha256 TEXT,
                sha256 TEXT NOT NULL CHECK(length(sha256)=64),
                file_name TEXT NOT NULL UNIQUE,
                verified_at INTEGER NOT NULL,
                CHECK(source_sha256 IS NULL OR source_sha256=sha256),
                CHECK((kind='video' AND mime LIKE 'video/%') OR
                    (kind='audio' AND mime IN ('audio/mpeg','audio/mp4') AND bytes<=3000000000))
            )
        """.trimIndent())
        db.execSQL("CREATE INDEX original_identity ON original_copies(kind,account_id,media_key,revision)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        require(oldVersion in 1..8 && newVersion == 9) {
            "Missing native offline inventory migration $oldVersion -> $newVersion"
        }
        if (oldVersion == 1) createRepairQueue(db)
        if (oldVersion <= 2) createRepairPolicy(db)
        if (oldVersion <= 3) addPhotoQuota(db)
        if (oldVersion <= 4) createOriginalInventory(db)
        if (oldVersion <= 5) NativeOriginalInventory.migrate(db)
        if (oldVersion <= 6) NativeOriginalInventory.migrateGuard(db)
        if (oldVersion <= 7) NativeOriginalInventory.migratePlayback(db)
        NativeOriginalInventory.migrateCompressed(db)
    }

    private fun photoQuota(db: SQLiteDatabase): Long =
        db.query("photo_repair_policy", arrayOf("max_photo_bytes"), "id=1", null,
            null, null, null).use {
            check(it.moveToFirst())
            it.getLong(0).also { bytes -> check(NativePhotoFiles.validQuota(bytes)) }
        }

    data class PhotoUsage(val quota: Long, val used: Long, val reserved: Long)

    // Both the UI snapshot and admission gate count the same physical files,
    // including crash remnants. A failed directory listing is not zero usage.
    private fun physicalBytes(): Long? =
        if (!root.exists()) 0L else root.listFiles()?.filter { it.isFile }?.sumOf { it.length() }

    private fun reservedBytes(): Long = readableDatabase.rawQuery(
        "SELECT COALESCE(SUM(bytes),0) FROM photo_repairs", null).use {
        check(it.moveToFirst()); it.getLong(0)
    }

    @Synchronized
    fun photoReservedForOriginals(): Long {
        pruneExpiredRepairs(writableDatabase)
        return reservedBytes()
    }

    @Synchronized
    fun photoUsage(): PhotoUsage {
        val db = writableDatabase
        pruneExpiredRepairs(db)
        return PhotoUsage(photoQuota(db), checkNotNull(physicalBytes()), reservedBytes())
    }

    /** Shrinking the budget revokes pending reservations, not stored photos.
     * Already verified copies stay readable, even above the new limit.
     */
    @Synchronized
    fun setPhotoQuota(bytes: Long): Long {
        require(NativePhotoFiles.validQuota(bytes))
        val db = writableDatabase
        db.beginTransaction()
        try {
            val prior = photoQuota(db)
            check(db.update("photo_repair_policy",
                ContentValues().apply { put("max_photo_bytes", bytes) }, "id=1", null) == 1)
            if (bytes < prior) db.delete("photo_repairs", null, null)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        return bytes
    }

    private fun repairsEnabled(db: SQLiteDatabase): Boolean =
        db.query("photo_repair_policy", arrayOf("enabled"), "id=1", null,
            null, null, null).use { it.moveToFirst() && it.getInt(0) == 1 }

    /** Persist the native stop barrier before acknowledging the web setting.
     * Disable and invalidate all tickets in one SQLite transaction.
     * No photo receipts or source files are affected.
     */
    @Synchronized
    fun setRepairsEnabled(enabled: Boolean) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            val updated = db.update("photo_repair_policy",
                ContentValues().apply { put("enabled", if (enabled) 1 else 0) },
                "id=1", null)
            check(updated == 1)
            if (!enabled) db.delete("photo_repairs", null, null)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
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

    private fun verifiedFile(saved: Receipt): File? {
        if (!NativePhotoFiles.validMetadata(saved.mime, saved.bytes, saved.sha)) return null
        val file = NativePhotoFiles.resolve(root, saved.fileName) ?: return null
        if (!NativePhotoFiles.verify(file, saved.bytes, saved.sha)) return null
        return file
    }

    /** Missing or damaged native copy is a miss, never a reason to clear WebView. */
    @Synchronized
    fun openVerified(identity: NativePhotoIdentity): InputStream? = runCatching {
        val saved = receipt(identity) ?: return null
        verifiedFile(saved)?.inputStream()
    }.getOrNull()

    /** Both queue admission and worker preflight use the same exact receipt.
     * A conflicting size/invalid historical receipt cannot authorize repair.
     * No receipt is modified or discarded by this read-only check.
     */
    @Synchronized
    fun needsRepair(identity: NativePhotoIdentity, bytes: Long): Boolean {
        if (!identity.valid() || bytes !in 1L..NativePhotoFiles.MAX_BRIDGE_BYTES) return false
        val saved = receipt(identity) ?: return true
        if (saved.bytes != bytes || !NativePhotoFiles.validMetadata(saved.mime, saved.bytes, saved.sha)) return false
        return verifiedFile(saved) == null
    }

    /** Source remains owned by caller. Exact source digest and byte count required.
     * Count all physical pilot files, including orphaned crash remnants.
     */
    @Synchronized
    fun importVerified(identity: NativePhotoIdentity, mime: String, bytes: Long, sha: String,
                       source: InputStream, repair: Repair? = null): Boolean {
        if (!identity.valid() || !NativePhotoFiles.validMetadata(mime, bytes, sha)) return false
        val prior = runCatching { receipt(identity) }.getOrElse { return false }
        if (repair != null) {
            // A background repair cannot silently redefine an already verified
            // revision, even if the previous body is missing or corrupted.
            if (repair.identity != identity || repair.bytes != bytes || !hasRepair(repair)) return false
            if (prior != null && (prior.sha != sha || prior.bytes != bytes || prior.mime != mime)) return false
        }
        // A verified web import can satisfy its own queued repair. Credit
        // only an exact identity/size match, never another job's reservation.
        val reservation = repair ?: matchingRepair(identity, bytes)
        if (prior != null) {
            if (verifiedFile(prior) != null) {
                val matches = prior.sha == sha && prior.bytes == bytes && prior.mime == mime
                if (matches && reservation != null) discardRepair(reservation)
                return matches
            }
        }
        if (!canFit(bytes, reservation)) return false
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
            val db = writableDatabase
            db.beginTransaction()
            try {
                writableDatabase.insertWithOnConflict("photo_copies", null, values,
                    SQLiteDatabase.CONFLICT_REPLACE).also { check(it != -1L) }
                if (reservation != null) {
                    check(db.delete("photo_repairs", "id=? AND ticket=?",
                        arrayOf(identity.storageId(), reservation.ticket)) == 1)
                }
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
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
        if (saved.bytes != expectedBytes || expectedBytes !in 1L..NativePhotoFiles.MAX_BRIDGE_BYTES) return null
        return openVerified(identity)?.use { stream -> saved.mime to stream.readBytes() }
            ?.takeIf { it.second.size.toLong() == expectedBytes }
    }

    /** Same physical capacity gate for imports and network repair preflight. */
    @Synchronized
    fun canFit(bytes: Long, repair: Repair? = null): Boolean {
        if (bytes !in 1L..NativePhotoFiles.MAX_IMAGE_BYTES) return false
        if (!root.isDirectory && !root.mkdirs()) return false
        val db = writableDatabase
        pruneExpiredRepairs(db)
        if (repair != null && (repair.bytes != bytes || !hasRepair(repair))) return false
        val reserved = reservedBytes()
        val outstanding = reserved - (repair?.bytes ?: 0L)
        val quota = photoQuota(db)
        fun fits(): Boolean {
            val used = physicalBytes() ?: return false
            val freeAfterOriginalReservations = root.usableSpace - originals.allReservations()
            return NativePhotoFiles.fitsCapacity(used, freeAfterOriginalReservations, outstanding, bytes, quota)
        }
        if (fits()) return true
        // Only under storage pressure. A failed inventory read authorizes no deletion.
        runCatching {
            val referenced = readableDatabase.query("photo_copies", arrayOf("file_name"),
                null, null, null, null, null).use { cursor ->
                buildSet { while (cursor.moveToNext()) add(cursor.getString(0)) }
            }
            NativePhotoFiles.reclaimOrphans(root, referenced, System.currentTimeMillis())
        }
        return fits()
    }

    data class Repair(val identity: NativePhotoIdentity, val bytes: Long, val ticket: String,
                      val attempts: Int)

    /** Expire only abandoned requests, not verified receipts or physical files.
     * Caller holds the store monitor. A new authorized view can request a fresh
     * ticket; a delayed worker cannot commit using the expired ticket.
     */
    private fun pruneExpiredRepairs(db: SQLiteDatabase, now: Long = System.currentTimeMillis()) {
        db.delete("photo_repairs", "created_at <= ?", arrayOf((now - REPAIR_TICKET_MAX_AGE_MS).toString()))
    }

    private fun matchingRepair(identity: NativePhotoIdentity, bytes: Long): Repair? {
        val db = writableDatabase
        pruneExpiredRepairs(db)
        return db.query("photo_repairs", arrayOf("ticket", "attempts"),
            "id=? AND account_id=? AND media_key=? AND revision=? AND kind=? AND bytes=?",
            arrayOf(identity.storageId(), identity.accountId, identity.mediaKey,
                identity.revision, identity.kind, bytes.toString()), null, null, null).use {
            if (it.moveToFirst()) Repair(identity, bytes, it.getString(0), it.getInt(1)) else null
        }
    }

    /** A persisted request describes a missing, previously authorized receipt.
     * It carries no credential, arbitrary URL or media bytes.
     */
    @Synchronized
    fun queueRepair(identity: NativePhotoIdentity, bytes: Long): Int {
        val db = writableDatabase
        if (!repairsEnabled(db)) return 0
        if (!needsRepair(identity, bytes) || !canFit(bytes)) return 0
        val count = android.database.DatabaseUtils.queryNumEntries(db, "photo_repairs")
        if (count >= 32) return 0
        val values = ContentValues().apply {
            put("id", identity.storageId())
            put("ticket", java.util.UUID.randomUUID().toString())
            put("account_id", identity.accountId)
            put("media_key", identity.mediaKey)
            put("revision", identity.revision)
            put("kind", identity.kind)
            put("bytes", bytes)
            put("created_at", System.currentTimeMillis())
        }
        if (db.insertWithOnConflict("photo_repairs", null, values, SQLiteDatabase.CONFLICT_IGNORE) == -1L) return 0
        return if (count == 0L) 2 else 1
    }

    @Synchronized
    fun pendingRepairs(): List<Repair> {
        val db = writableDatabase
        pruneExpiredRepairs(db)
        if (!repairsEnabled(db)) return emptyList()
        return db.query("photo_repairs",
        arrayOf("account_id","media_key","revision","kind","bytes","ticket","attempts"),
        null,null,null,null,"created_at ASC","8").use { cursor ->
        buildList {
            while (cursor.moveToNext()) add(Repair(
                NativePhotoIdentity(cursor.getString(0),cursor.getString(1),cursor.getString(2),cursor.getString(3)),
                cursor.getLong(4),cursor.getString(5),cursor.getInt(6)))
        }
        }
    }

    @Synchronized
    fun hasRepair(job: Repair): Boolean {
        val db = writableDatabase
        pruneExpiredRepairs(db)
        return db.query("photo_repairs", arrayOf("id"),
            "id=? AND ticket=?", arrayOf(job.identity.storageId(),job.ticket), null,null,null).use { it.moveToFirst() }
    }

    @Synchronized
    fun discardRepair(job: Repair) {
        writableDatabase.delete("photo_repairs","id=? AND ticket=?",arrayOf(job.identity.storageId(),job.ticket))
    }

    @Synchronized
    fun retryRepair(job: Repair) {
        if (job.attempts >= 2) discardRepair(job)
        else writableDatabase.update("photo_repairs", ContentValues().apply { put("attempts",job.attempts+1) },
            "id=? AND ticket=?",arrayOf(job.identity.storageId(),job.ticket))
    }

    @Synchronized
    fun pauseRepairs() {
        writableDatabase.delete("photo_repairs",null,null)
    }

    /** Recheck the durable ticket under the same lock as clear/opt-out.
     * An old worker cannot resurrect data after a queue cancellation.
     */
    @Synchronized
    fun completeRepair(job: Repair, mime: String, data: ByteArray): Boolean {
        if (!repairsEnabled(readableDatabase)) return false
        if (!hasRepair(job) || data.size.toLong() != job.bytes) return false
        return java.io.ByteArrayInputStream(data).use {
            importVerified(job.identity, mime, job.bytes, NativePhotoFiles.sha256(data), it, repair = job)
        }
    }

    /** Only explicit local-copy clear, opt-out or logout may call this. */
    @Synchronized
    fun clearPilot(): Boolean {
        // Remove authorization receipts before physical files. Never touch any
        // directory other than the dedicated private pilot.
        pauseRepairs()
        writableDatabase.delete("photo_copies", null, null)
        val files = root.listFiles() ?: return !root.exists()
        var success = true
        for (file in files) {
            if (!file.isFile || file.canonicalFile.parentFile != root.canonicalFile || !file.delete()) success = false
        }
        return success
    }

    companion object {
        const val DB_NAME = "hn_native_photo_inventory_v1.db"
        private const val REPAIR_TICKET_MAX_AGE_MS = 24L * 60 * 60 * 1000
        @Volatile private var instance: NativePhotoStore? = null
        fun get(context: Context): NativePhotoStore = instance ?: synchronized(this) {
            instance ?: NativePhotoStore(context.applicationContext).also { instance = it }
        }
    }
}
