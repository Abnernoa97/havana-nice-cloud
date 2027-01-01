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
    SQLiteOpenHelper(context.applicationContext, DB_NAME, null, 11) {
    private val root = File(context.applicationContext.filesDir, "hn_native_photo_copies_v1")
    private val appContext = context.applicationContext
    val originals = NativeOriginalInventory(this, context.applicationContext.filesDir)
    private val queries = NativePhotoQueries()

    data class PhotoCatalog(val etag: String, val sha: String, val parts: Int)
    data class VerifiedPhoto(val accountId: String, val key: String, val revision: String,
        val kind: String, val bytes: Long, val sha256: String)
    data class VerifiedPhotoPage(val rows: List<VerifiedPhoto>, val after: String, val done: Boolean)

    private data class InventoryCandidate(val id:String,val identity:NativePhotoIdentity,
        val receipt:NativePhotoQueries.Receipt) {
        fun verified()=VerifiedPhoto(identity.accountId,identity.mediaKey,identity.revision,
            identity.kind,receipt.bytes,receipt.sha)
    }
    private data class InventorySlice(val rows:List<InventoryCandidate>,val after:String,val done:Boolean)
    private val inventoryColumns=arrayOf("id","account_id","media_key","revision","kind","file_name","mime","bytes","sha256")
    private fun inventoryCandidate(cursor:android.database.Cursor)=InventoryCandidate(cursor.getString(0),
        NativePhotoIdentity(cursor.getString(1),cursor.getString(2),cursor.getString(3),cursor.getString(4)),
        NativePhotoQueries.Receipt(cursor.getString(5),cursor.getString(6),cursor.getLong(7),cursor.getString(8)))

    /** Page by stable receipt ID. Snapshot and recheck exact rows under the
     * store monitor; hash physical bodies outside it. A writer or clear
     * between those phases cannot publish a stale or replaced receipt. */
    fun verifiedPhotoPage(after: String, limit: Int): VerifiedPhotoPage {
        require(limit in 1..32 && (after.isEmpty() || NativeOfflineFiles.validDigest(after)))
        val snapshot=synchronized(this){
            val rows=mutableListOf<InventoryCandidate>()
            var last=after
            var hasMore=false
            readableDatabase.query("photo_copies",inventoryColumns,
                if(after.isEmpty()) null else "id>?",if(after.isEmpty()) null else arrayOf(after),
                null,null,"id ASC",(limit+1).toString()).use{cursor->
                while(cursor.moveToNext()){
                    if(rows.size==limit){hasMore=true;break}
                    val row=inventoryCandidate(cursor)
                    rows.add(row);last=row.id
                }
            }
            InventorySlice(rows,last,!hasMore)
        }
        // The physical verification may take many disk reads. Do not block
        // the visible thumbnail bridge or the writer throughout this page.
        val verified=snapshot.rows.filter{runCatching{verifiedFile(it.receipt)!=null}.getOrDefault(false)}
        if(verified.isEmpty())return VerifiedPhotoPage(emptyList(),snapshot.after,snapshot.done)
        val exact=synchronized(this){
            val ids=verified.map{it.id}.toTypedArray()
            val current=HashMap<String,InventoryCandidate>()
            readableDatabase.query("photo_copies",inventoryColumns,
                "id IN ("+ids.joinToString(","){"?"}+")",ids,null,null,null).use{cursor->
                while(cursor.moveToNext()){val row=inventoryCandidate(cursor);current[row.id]=row}
            }
            verified.filter{current[it.id]==it}.map{it.verified()}
        }
        return VerifiedPhotoPage(exact,snapshot.after,snapshot.done)
    }

    @Synchronized
    fun photoCatalog(): PhotoCatalog? = readableDatabase.query(
        "photo_catalog", arrayOf("etag", "sha256", "parts"), "id=1", null,
        null, null, null
    ).use { cursor ->
        if (!cursor.moveToFirst()) null else PhotoCatalog(
            cursor.getString(0), cursor.getString(1), cursor.getInt(2)
        )
    }

    @Synchronized
    fun photoCatalogPart(part: Int): ByteArray? {
        val catalog = photoCatalog() ?: return null
        if (part !in 0 until catalog.parts) return null
        return readableDatabase.query("photo_catalog_parts", arrayOf("payload"),
            "part=?", arrayOf(part.toString()), null, null, null).use { cursor ->
            if (cursor.moveToFirst()) cursor.getBlob(0) else null
        }
    }

    /** Up to eight contiguous parts of one exact committed revision.
     * No network, second catalog or mutation. Hold the store monitor only
     * during the bounded SQLite projection. */
    @Synchronized
    fun photoCatalogBatch(expected:PhotoCatalog,start:Int,count:Int):ByteArray? {
        if(photoCatalog()!=expected||count !in 1..8||start<0||start>=expected.parts||count>expected.parts-start)return null
        val result=java.io.ByteArrayOutputStream(count*65536)
        var next=start
        readableDatabase.query("photo_catalog_parts",arrayOf("part","payload"),
            "part>=? AND part<?",arrayOf(start.toString(),(start+count).toString()),
            null,null,"part ASC").use{cursor->
            while(cursor.moveToNext()){
                if(cursor.getInt(0)!=next++)return null
                val bytes=cursor.getBlob(1)
                if(bytes.size !in 1..65536)return null
                result.write(bytes)
            }
        }
        if(next!=start+count||photoCatalog()!=expected)return null
        return result.toByteArray()
    }

    /** A failed transaction retains the previous complete catalog and its parts. */
    @Synchronized
    fun savePhotoCatalog(parts: List<ByteArray>, etag: String, sha: String): Boolean {
        if (parts.isEmpty() || parts.size > 512 || parts.any { it.isEmpty() || it.size > 65536 } ||
            etag.length > 256 || !etag.startsWith("\"hn-catalog-") ||
            !NativeOfflineFiles.validDigest(sha)) return false
        val digest = java.security.MessageDigest.getInstance("SHA-256")
        parts.forEach { digest.update(it) }
        val actual = digest.digest().joinToString("") { "%02x".format(it) }
        if (actual != sha) return false
        return runCatching {
            val db = writableDatabase
            db.beginTransaction()
            try {
                db.delete("photo_catalog_parts", null, null)
                parts.forEachIndexed { index, part ->
                    val values = ContentValues().apply { put("part", index); put("payload", part) }
                    db.insertOrThrow("photo_catalog_parts", null, values)
                }
                val values = ContentValues().apply {
                    put("id", 1); put("etag", etag); put("sha256", sha)
                    put("parts", parts.size); put("saved_at", System.currentTimeMillis())
                }
                db.insertWithOnConflict("photo_catalog", null, values,
                    SQLiteDatabase.CONFLICT_REPLACE).also { check(it != -1L) }
                db.setTransactionSuccessful()
            } finally { db.endTransaction() }
            true
        }.getOrDefault(false)
    }

    override fun onOpen(db: SQLiteDatabase) {
        super.onOpen(db)
        NativeOriginalSchema.retainVerifiedCopies(db,System.currentTimeMillis(),NativePhotoQueueFeature.ENABLED)
    }

    override fun onCreate(db: SQLiteDatabase) = NativePhotoSchema.onCreate(db)

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) =
        NativePhotoSchema.onUpgrade(db, oldVersion, newVersion)

    private fun photoQuota(db: SQLiteDatabase): Long = queries.photoQuota(db)
    @Synchronized fun configuredPhotoQuota():Long = photoQuota(readableDatabase)

    data class PhotoUsage(val quota: Long, val used: Long, val reserved: Long, val available: Long?)

    private val physicalBudget=NativePhotoPhysicalBudget { NativePhotoFiles.physicalBytes(root) }
    private fun physicalBytes(): Long? = physicalBudget.used()
    @Synchronized fun beginPhotoAdmissionBatch(){physicalBudget.begin()}
    @Synchronized fun endPhotoAdmissionBatch(){physicalBudget.end()}

    private fun reservedBytes(): Long = queries.reservedBytes(readableDatabase)

    @Synchronized
    fun photoReservedForOriginals(): Long {
        pruneExpiredRepairs(writableDatabase)
        return reservedBytes()
    }

    @Synchronized
    fun photoUsage(): PhotoUsage {
        val db = writableDatabase
        pruneExpiredRepairs(db)
        // Diagnostics always reconcile actual physical files, not the batched estimate.
        physicalBudget.invalidate()
        return PhotoUsage(photoQuota(db), checkNotNull(physicalBytes()), reservedBytes(), runCatching { android.os.StatFs(appContext.filesDir.absolutePath).availableBytes }.getOrNull())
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

    private fun repairsEnabled(db: SQLiteDatabase): Boolean = queries.repairsEnabled(db)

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

    private fun receipt(identity: NativePhotoIdentity): NativePhotoQueries.Receipt? =
        queries.receipt(readableDatabase, identity)

    private fun verifiedFile(saved: NativePhotoQueries.Receipt): File? =
        NativePhotoFiles.verifiedFile(root, saved.fileName, saved.mime, saved.bytes, saved.sha)

    /** Missing or damaged native copy is a miss, never a reason to clear WebView. */
    @Synchronized
    fun openVerified(identity: NativePhotoIdentity): InputStream? = runCatching {
        val saved = receipt(identity) ?: return null
        verifiedFile(saved)?.inputStream()
    }.getOrNull()

    @Synchronized
    fun openChunkRead(identity: NativePhotoIdentity): Triple<String, Long, InputStream>? {
        val saved = receipt(identity) ?: return null
        if (saved.bytes !in 1..NativePhotoFiles.MAX_IMAGE_BYTES) return null
        return Triple(saved.mime, saved.bytes, runCatching { verifiedFile(saved)?.inputStream() }.getOrNull() ?: return null)
    }

    /** Small verified reads and negative lookups do not open a streaming
     * session. A large candidate is handed off without hashing it twice. */
    data class SmallPhotoRead(val state:String,val mime:String?=null,val data:ByteArray?=null)
    fun readSmallPhoto(identity:NativePhotoIdentity):SmallPhotoRead {
        require(identity.valid())
        val saved=synchronized(this){receipt(identity)}?:return SmallPhotoRead("miss")
        if(!NativePhotoFiles.validMetadata(saved.mime,saved.bytes,saved.sha))return SmallPhotoRead("miss")
        if(saved.bytes>131072L)return SmallPhotoRead("stream")
        // Verify the exact returned bytes without monopolizing the monitor
        // used by synchronization and other visible tiles.
        val bytes=NativePhotoFiles.readVerifiedSmall(root,saved.fileName,saved.mime,saved.bytes,saved.sha)
        return synchronized(this){
            // A replaced or explicitly cleared receipt cannot escape as a hit.
            if(receipt(identity)!=saved)SmallPhotoRead("fallback")
            else if(bytes==null)SmallPhotoRead("miss")
            else SmallPhotoRead("hit",saved.mime,bytes)
        }
    }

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
                       source: InputStream, repair: Repair? = null, stillAuthorized: (() -> Boolean)? = null,
                       onCapacityDenied: () -> Unit = {}): Boolean =
        importVerifiedBody(identity,mime,bytes,sha,source,repair,stillAuthorized,onCapacityDenied,null)

    /** Internal queue-only upgrade. The previous exact small body remains
     * readable until the independently verified display receipt commits.
     * Caller must hold the existing authenticated run/catalog lease. */
    @Synchronized
    fun upgradeVerifiedPreview(plan:NativePhotoPendingPlan.Plan,catalog:PhotoCatalog,
                               identity:NativePhotoIdentity,source:InputStream,
                               stillAuthorized:()->Boolean,onCapacityDenied:()->Unit={}):Boolean {
        if(plan.catalogSha!=catalog.sha||photoCatalog()!=catalog||!stillAuthorized())return false
        val row=plan.rows[identity.mediaKey]?:return false
        val upgrade=NativePhotoSourcePolicy.previewUpgrade(row,identity)?:return false
        return importVerifiedBody(identity,"image/jpeg",upgrade.to.bytes,upgrade.to.sha,source,null,
            { stillAuthorized() && photoCatalog()==catalog },onCapacityDenied,upgrade)
    }

    private fun importVerifiedBody(identity:NativePhotoIdentity,mime:String,bytes:Long,sha:String,
                                   source:InputStream,repair:Repair?,stillAuthorized:(()->Boolean)?,
                                   onCapacityDenied:()->Unit,upgrade:NativePhotoSourcePolicy.PreviewUpgrade?):Boolean {
        if (stillAuthorized?.invoke() == false) return false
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
        val reservation = if(upgrade!=null)null else repair ?: matchingRepair(identity, bytes)
        if(upgrade!=null) {
            // No repair reservation is credited or consumed for upgrades.
            // Compare-and-swap under the same monitor, not a receipt-only test.
            if(identity.kind!="preview"||repair!=null||prior==null||prior.mime!="image/jpeg"||
                prior.sha!=upgrade.from.sha||prior.bytes!=upgrade.from.bytes||
                sha!=upgrade.to.sha||bytes!=upgrade.to.bytes||verifiedFile(prior)==null)return false
        } else if (prior != null) {
            if (verifiedFile(prior) != null) {
                val matches = prior.sha == sha && prior.bytes == bytes && prior.mime == mime
                if (matches && reservation != null) discardRepair(reservation)
                return matches
            }
        }
        if (!canFit(bytes, reservation)) {
            onCapacityDenied()
            return false
        }
        val file = NativePhotoFiles.writeVerified(root, source, bytes, sha)
        if (file == null) {
            // A failed write may leave an unremovable temporary body.
            physicalBudget.invalidate()
            return false
        }
        // The physical body exists before the SQLite receipt. Count it even
        // if the later transaction is uncertain, preserving the quota.
        if(file.length()==bytes)physicalBudget.added(bytes) else physicalBudget.invalidate()
        if (stillAuthorized?.invoke() == false) {
            // Only this newly created uncommitted body, never the prior copy.
            physicalBudget.invalidate()
            file.delete()
            return false
        }
        val values = NativePhotoRecordValues.receipt(identity, mime, bytes, sha, file)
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
                check(stillAuthorized?.invoke() != false)
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
        } catch (_: Exception) {
            // Uncertain SQLite result: retain verified file, quota-counted.
            return false
        }
        // Confirm that the committed receipt resolves to the exact new durable file
        // before acknowledging the import or retiring any previous body.
        val committed = receipt(identity) ?: return false
        if (committed.fileName != file.name || committed.bytes != bytes ||
            committed.sha != sha || committed.mime != mime || verifiedFile(committed) == null) return false
        prior?.let {
            if (it.fileName != file.name) {
                // Retiring a replaced receipt may remove an unknown length.
                physicalBudget.invalidate()
                NativePhotoFiles.resolve(root, it.fileName)?.delete()
            }
        }
        return true
    }

    @Synchronized
    fun readPilot(identity: NativePhotoIdentity, expectedBytes: Long): Pair<String, ByteArray>? {
        val saved = receipt(identity) ?: return null
        if (saved.bytes !in 1L..NativePhotoFiles.MAX_BRIDGE_BYTES ||
            (expectedBytes > 0 && saved.bytes != expectedBytes)) return null
        return runCatching { verifiedFile(saved)?.inputStream() }.getOrNull()?.use { stream -> saved.mime to stream.readBytes() }
            ?.takeIf { it.second.size.toLong() == saved.bytes }
    }

    /** Called only after a READY/STORED transfer outcome. The transfer has
     * already physically verified or committed this exact identity. Do not
     * re-hash the body or scan the directory merely to report its byte count. */
    @Synchronized
    fun confirmedTransferBytes(identity: NativePhotoIdentity): Long? =
        receipt(identity)?.takeIf { NativePhotoFiles.validMetadata(it.mime,it.bytes,it.sha) }?.bytes

    /** Same physical capacity gate for imports and network repair preflight. */
    @Synchronized
    fun canFit(bytes: Long, repair: Repair? = null, stagingBytes: Long = 0): Boolean {
        if (bytes !in 1L..NativePhotoFiles.MAX_IMAGE_BYTES || stagingBytes !in 0..bytes) return false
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
            return NativePhotoFiles.fitsCapacity(used, freeAfterOriginalReservations, outstanding, bytes, quota, stagingBytes)
        }
        if (fits()) return true
        // Only under storage pressure. A failed inventory read authorizes no deletion.
        physicalBudget.invalidate()
        runCatching {
            val referenced = queries.referencedFiles(readableDatabase)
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
        return queries.matchingRepair(db, identity, bytes)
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
        val values = NativePhotoRecordValues.repair(identity, bytes)
        if (db.insertWithOnConflict("photo_repairs", null, values, SQLiteDatabase.CONFLICT_IGNORE) == -1L) return 0
        return if (count == 0L) 2 else 1
    }

    @Synchronized
    fun pendingRepairs(): List<Repair> {
        val db = writableDatabase
        pruneExpiredRepairs(db)
        if (!repairsEnabled(db)) return emptyList()
        return queries.pendingRepairs(db)
    }

    @Synchronized
    fun hasRepair(job: Repair): Boolean {
        val db = writableDatabase
        pruneExpiredRepairs(db)
        return queries.hasRepair(db, job)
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
        writableDatabase.delete("photo_catalog", null, null)
        writableDatabase.delete("photo_catalog_parts", null, null)
        physicalBudget.invalidate()
        val bodiesCleared = NativePhotoFiles.clearPrivateBodies(root)
        return NativePhotoChunkTransfer.clearStaging(appContext) && bodiesCleared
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
