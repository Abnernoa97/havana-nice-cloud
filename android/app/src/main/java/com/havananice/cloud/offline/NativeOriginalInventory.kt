package com.havananice.cloud

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import java.io.File
import java.io.InputStream
import java.util.UUID

/** Original-file responsibilities within the SAME SQLite owner and monitor.
 * No network, WebView, public paths or new database. All entry points require
 * a trusted native caller; a lease is capacity, not authentication.
 */
internal class NativeOriginalInventory(private val owner: NativePhotoStore, filesDir: File) {
    private val originalPaths = NativeOriginalFilePaths(filesDir)
    private val cleanup = NativeOriginalCleanup(originalPaths)
    private val queries = NativeOriginalQueries(originalPaths)
    private val recordValues = NativeOriginalRecordValues(originalPaths)
    private data class Active(val lease: Lease) { @Volatile var cancelled = false }
    private var active: Active? = null
    @Volatile var playbackEpoch = 0L
        private set
    /** One slot per primary identity; physical body may be smaller. */
    data class Body(val mime:String,val bytes:Long,val sha:String?,val compressed:Boolean) {
        companion object {
            fun original(media:NativeOriginalMedia)=Body(media.mime,media.bytes,media.sourceSha,false)
            fun compressed(copy:NativeCompressedVideo)=Body("video/webm",copy.bytes,copy.sha256,true)
        }
        fun validFor(media:NativeOriginalMedia):Boolean =
            if (!compressed) this == original(media)
            else media.kind==NativeOfflineFiles.Kind.VIDEO && mime=="video/webm" &&
                bytes>4 && bytes<media.bytes && sha!=null && NativeOfflineFiles.validDigest(sha)
    }
    data class Lease(val media: NativeOriginalMedia, val ticket: String, val deadline: Long,
                     val body:Body=Body.original(media))
    data class Usage(val quota: Long, val used: Long, val reserved: Long, val hours: Int)
    data class Saved(val id: String, val name: String, val bytes: Long, val expires: Long)
    data class Playback(val media: NativeOriginalMedia, val file: File, val expires: Long, val binding: String, val epoch: Long, val bodyBytes:Long)
    private fun policy(db: SQLiteDatabase, kind: NativeOfflineFiles.Kind) = queries.policy(db, kind)
    private fun pruneLeases(db: SQLiteDatabase, now: Long) {
        active?.let { if (now >= it.lease.deadline) it.cancelled = true }
        db.delete("original_leases", "deadline<=?", arrayOf(now.toString()))
    }
    private fun live(db: SQLiteDatabase, lease: Lease): Boolean = queries.live(db, lease)
    private fun reserved(db: SQLiteDatabase, kind: NativeOfflineFiles.Kind? = null): Long {
        val result = queries.reservedBytes(db, kind)
        // A revoked in-flight writer remains capacity-counted until its IO ends.
        val a = active?.lease
        return result + if (a != null && (kind == null || a.media.kind == kind) && !live(db, a))
            a.body.bytes else 0L
    }
    fun allReservations(): Long = synchronized(owner) {
        val db = owner.writableDatabase
        pruneLeases(db, System.currentTimeMillis())
        reserved(db)
    }
    fun usage(kind: NativeOfflineFiles.Kind): Usage = synchronized(owner) {
        val db = owner.writableDatabase
        pruneLeases(db, System.currentTimeMillis())
        val (quota, hours) = policy(db, kind)
        Usage(quota, checkNotNull(originalPaths.used(kind)), reserved(db, kind), hours)
    }
    fun configure(kind: NativeOfflineFiles.Kind, quota: Long, hours: Int) = synchronized(owner) {
        require(NativeOriginalPolicy.validQuota(quota) && NativeOriginalPolicy.validHours(hours))
        val db = owner.writableDatabase
        val prior = policy(db, kind)
        db.beginTransaction()
        try {
            check(db.update("original_policy", ContentValues().apply {
                put("max_bytes", quota); put("retention_hours", hours)
            }, "kind=?", arrayOf(originalPaths.kindName(kind))) == 1)
            if (quota < prior.first) {
                active?.takeIf { it.lease.media.kind == kind }?.cancelled = true
                db.delete("original_leases", "kind=?", arrayOf(originalPaths.kindName(kind)))
            }
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }
    private fun receipt(db: SQLiteDatabase, media: NativeOriginalMedia) = queries.receipt(db, media)
    private fun pruneCopies(db: SQLiteDatabase, now: Long) = cleanup.pruneCopies(db, now)

    fun pruneExpired() = synchronized(owner) {
        val now = System.currentTimeMillis()
        val db = owner.writableDatabase
        pruneLeases(db, now)
        pruneCopies(db, now)
        // A streaming writer may own a temp or a just-renamed body without a
        // receipt. Never sweep while it is active, even if its lease expired.
        if (active == null) reclaimOriginalOrphans(db,now)
    }

    private fun reclaimOriginalOrphans(db: SQLiteDatabase, now: Long) = cleanup.reclaimOriginalOrphans(db, now)

    /** Snapshot only committed receipts; a later download with a new body
     * must survive an older catalog response. No digest scan under the lock. */
    data class ReconcileRow(val id: String, val key: String, val kind: NativeOfflineFiles.Kind,
                            val fileName: String, val binding: String, val verifiedAt: Long)
    fun reconcileRows(binding: String): List<ReconcileRow> = synchronized(owner) {
        if (!NativeOfflineFiles.validDigest(binding)) return@synchronized emptyList()
        val db = owner.writableDatabase
        queries.reconcileRows(db, binding, System.currentTimeMillis())
    }

    fun revokeSnapshot(rows: List<ReconcileRow>) = synchronized(owner) {
        val db = owner.writableDatabase
        for (row in rows) {
            if (db.delete("original_copies","id=? AND session_binding=? AND file_name=? AND verified_at=?",
                    arrayOf(row.id,row.binding,row.fileName,row.verifiedAt.toString())) == 1) {
                playbackEpoch++
                runCatching { originalPaths.resolve(row.kind,row.fileName)?.delete() }
            }
        }
    }
    private fun fits(db: SQLiteDatabase, media: NativeOriginalMedia, credit: Long,body:Body=Body.original(media)): Boolean {
        if (!body.validFor(media)) return false
        val dir = originalPaths.directory(media.kind)
        if (!dir.isDirectory && !dir.mkdirs()) return false
        val own = reserved(db, media.kind)
        val all = reserved(db)
        if (credit > own || own > all) return false
        val (quota, _) = policy(db, media.kind)
        return NativeOriginalPolicy.fits(originalPaths.used(media.kind) ?: return false, own - credit,
            body.bytes, quota, dir.usableSpace, all - own + owner.photoReservedForOriginals())
    }
    /** Verify a saved body outside the owner monitor, then recheck receipt. */
    fun hasVerifiedCopy(media: NativeOriginalMedia, binding: String): Boolean {
        val saved = synchronized(owner) {
            val db = owner.writableDatabase
            pruneCopies(db,System.currentTimeMillis())
            receipt(db,media)
        } ?: return false
        if (saved.binding != binding || saved.expires <= System.currentTimeMillis() || !saved.matches(media)) return false
        val file = originalPaths.resolve(media.kind,saved.name) ?: return false
        if (!NativeOfflineFiles.verify(file,saved.bytes,saved.sha,saved.bytes)) return false
        return synchronized(owner) {
            saved.expires > System.currentTimeMillis() && receipt(owner.readableDatabase,media) == saved
        }
    }

    /** Recover only the exact selection after process death, never an arbitrary lease. */
    fun reserveOrRecover(media: NativeOriginalMedia, generation: String, binding: String,
                         body:Body=Body.original(media)): Lease? {
        if (!body.validFor(media)) return null
        val observed = synchronized(owner) {
            val db = owner.writableDatabase
            if (generation != generation(db)) return null
            receipt(db,media)
        }
        val healthy = observed?.let { saved ->
            saved.expires > System.currentTimeMillis() && saved.matches(media) &&
                originalPaths.resolve(media.kind,saved.name)?.let {
                    NativeOfflineFiles.verify(it,saved.bytes,saved.sha,saved.bytes)
                } == true
        } == true
        return synchronized(owner) {
            val db = owner.writableDatabase
            if (generation != generation(db) || receipt(db,media) != observed) return@synchronized null
            if (healthy && observed?.binding == binding) return@synchronized null
            pruneLeases(db,System.currentTimeMillis())
            val existing = queries.existingLease(db, media, body)
            existing ?: reserve(media,body)
        }
    }

    /** Called only under the exact-receipt admission gate above.
     * Keep the old receipt and body until an atomic verified replacement. */
    private fun reserve(media: NativeOriginalMedia,body:Body): Lease? = synchronized(owner) {
        val db = owner.writableDatabase
        val now = System.currentTimeMillis()
        pruneLeases(db, now); pruneCopies(db, now)
        if (android.database.DatabaseUtils.queryNumEntries(db, "original_leases") >= 8L ||
            !fits(db, media, 0,body)) return@synchronized null
        val lease = Lease(media, UUID.randomUUID().toString(), now + NativeOriginalPolicy.LEASE_MS,body)
        val values = recordValues.lease(lease)
        if (db.insertWithOnConflict("original_leases", null, values, SQLiteDatabase.CONFLICT_IGNORE) == -1L)
            null else lease
    }
    fun cancel(lease: Lease) = synchronized(owner) {
        active?.takeIf { it.lease == lease }?.cancelled = true
        owner.writableDatabase.delete("original_leases", "id=? AND ticket=?",
            arrayOf(lease.media.storageId(), lease.ticket))
        Unit
    }
    /** Long streaming and network revalidation happen OUTSIDE the shared
     * monitor. Only admission/receipt commit are serialized with photo IO.
     * Caller must authenticate source and use fresh authorization after IO. */
    fun writeReserved(lease: Lease, source: InputStream, binding: String,
                      shouldContinue: () -> Boolean, revalidate: () -> Boolean): Boolean {
        if (!NativeOfflineFiles.validDigest(binding)) return false
        val media = lease.media
        val body = lease.body
        if (!body.validFor(media)) return false
        val a = synchronized(owner) {
            val db = owner.writableDatabase
            pruneLeases(db, System.currentTimeMillis())
            if (active != null || !live(db, lease) || !fits(db, media, body.bytes,body)) return false
            Active(lease).also { active = it }
        }
        fun valid() = !a.cancelled && System.currentTimeMillis() < lease.deadline && shouldContinue()
        var copy: NativeOfflineFiles.VerifiedCopy? = null
        var retain = false
        try {
            if (!valid()) return false
            val verified = NativeOfflineFiles.writeVerified(originalPaths.directory(media.kind), source, body.bytes,
                body.sha, body.bytes, media.kind, ::valid) ?: return false
            copy = verified
            if (!valid() || !revalidate()) return false
            return synchronized(owner) {
                val db = owner.writableDatabase
                if (!valid() || !live(db, lease)) return@synchronized false
                val prior = receipt(db, media)
                if (prior != null && prior.body == body && prior.sha != verified.sha) return@synchronized false
                val now = System.currentTimeMillis()
                val (_, hours) = policy(db, media.kind)
                val values = recordValues.receipt(media, body, verified, now, hours, binding)
                // If commit outcome is uncertain, retain a quota-counted file.
                retain = true
                db.beginTransaction()
                try {
                    check(db.insertWithOnConflict("original_copies", null, values, SQLiteDatabase.CONFLICT_REPLACE) != -1L)
                    check(db.delete("original_leases","id=? AND ticket=?",
                        arrayOf(media.storageId(),lease.ticket)) == 1)
                    db.setTransactionSuccessful()
                } finally { db.endTransaction() }
                prior?.let { originalPaths.resolve(media.kind,it.name)?.delete() }
                true
            }
        } catch (_: Exception) { return false }
        finally {
            synchronized(owner) {
                if (!retain) copy?.file?.delete()
                if (active === a) active = null
                owner.writableDatabase.delete("original_leases", "id=? AND ticket=?",
                    arrayOf(media.storageId(), lease.ticket))
            }
        }
    }
    /** Exact catalog identity, never filename matching. Playback separately
     * verifies full integrity and authorization. */
    fun inspect(media: NativeOriginalMedia, binding: String): String = synchronized(owner) {
        if (!NativeOfflineFiles.validDigest(binding)) return@synchronized "unknown"
        val saved = receipt(owner.readableDatabase,media) ?: return@synchronized "missing"
        if (saved.expires <= System.currentTimeMillis() || !saved.matches(media))
            return@synchronized "missing"
        val file = originalPaths.resolve(media.kind,saved.name)
        if (file?.isFile != true || file.length() != saved.bytes) return@synchronized "missing"
        if (saved.binding == binding) "saved" else "recoverable"
    }

    /** Explicit selection of an authenticated source can restore an intact
     * prior-session body after full digest and catalog verification. */
    fun recoverAuthorizedCopy(media: NativeOriginalMedia, generation: String, binding: String,
                              revalidate: () -> Boolean): Boolean {
        if (!NativeOfflineFiles.validDigest(binding)) return false
        val saved = synchronized(owner) {
            val db = owner.readableDatabase
            if (generation != generation(db)) return false
            receipt(db,media)
        } ?: return false
        if (saved.binding == binding || saved.expires <= System.currentTimeMillis() ||
            !saved.matches(media) || (saved.body.sha != null && saved.sha != saved.body.sha)) return false
        val file = originalPaths.resolve(media.kind,saved.name) ?: return false
        if (!NativeOfflineFiles.verify(file,saved.bytes,saved.sha,saved.bytes) || !revalidate()) return false
        return synchronized(owner) {
            val db = owner.writableDatabase
            if (generation != generation(db) || receipt(db,media) != saved ||
                saved.expires <= System.currentTimeMillis()) return@synchronized false
            val changed = db.update("original_copies", ContentValues().apply {
                put("session_binding",binding)
            }, "id=? AND session_binding=? AND file_name=? AND expires_at=?",
                arrayOf(media.storageId(),saved.binding,saved.name,saved.expires.toString())) == 1
            if (changed) playbackEpoch++
            changed
        }
    }

    /** List only current-session receipts. A listed receipt is not yet a
     * verified playback grant; full integrity and authorization are checked on open. */
    fun saved(kind: NativeOfflineFiles.Kind, binding: String): List<Saved> = synchronized(owner) {
        if (!NativeOfflineFiles.validDigest(binding)) return@synchronized emptyList()
        val db = owner.writableDatabase
        val now = System.currentTimeMillis()
        pruneCopies(db,now)
        queries.saved(db, kind, binding, now)
    }

    /** A private path is resolved only from a receipt, never from web input.
     * Hash large files outside the monitor, then recheck the exact receipt. */
    fun playback(id: String, binding: String): Playback? {
        if (!NativeOfflineFiles.validDigest(id) || !NativeOfflineFiles.validDigest(binding)) return null
        val candidate = synchronized(owner) {
            val db = owner.writableDatabase
            val now = System.currentTimeMillis()
            pruneCopies(db,now)
            queries.playbackCandidate(db, id, binding, now, playbackEpoch) ?: return null
        }
        if (!hasVerifiedCopy(candidate.media,binding)) {
            // Make an unreadable compressed copy eligible for repair next sync.
            // Never invalidate a replacement committed during verification.
            if(candidate.media.kind==NativeOfflineFiles.Kind.VIDEO) synchronized(owner) {
                val db=owner.writableDatabase
                val saved=receipt(db,candidate.media)
                if(saved!=null && saved.body.compressed && saved.name==candidate.file.name &&
                    saved.binding==binding && saved.expires==candidate.expires &&
                    saved.bytes==candidate.bodyBytes && playbackEpoch==candidate.epoch) {
                    if(db.update("original_copies",ContentValues().apply { put("expires_at",0L) },
                        "id=? AND file_name=? AND session_binding=? AND expires_at=?",
                        arrayOf(id,saved.name,binding,saved.expires.toString()))==1) playbackEpoch++
                }
            }
            return null
        }
        return synchronized(owner) {
            val saved = receipt(owner.readableDatabase,candidate.media)
            candidate.takeIf { saved != null && saved.name == candidate.file.name && saved.binding == binding &&
                saved.expires == candidate.expires && saved.bytes==candidate.bodyBytes && playbackEpoch == candidate.epoch &&
                candidate.expires > System.currentTimeMillis() }
        }
    }

    /** Standalone read-only admission. The catalog-proven media identity and
     * original receipt MUST agree. Never prune, repair or revoke any record
     * here, including a corrupt or expired copy. Keep the old bridge behavior
     * separate. Hash outside the shared inventory monitor. */
    data class OfflinePlayback(val copy:Playback,val receipt:NativeOriginalQueries.Receipt)

    fun offlinePlayback(media:NativeOriginalMedia,binding:String,current:()->Boolean):OfflinePlayback? {
        if(media.kind!=NativeOfflineFiles.Kind.VIDEO||!NativeOfflineFiles.validDigest(binding)||!current())return null
        val snapshot=synchronized(owner) {
            val db=owner.readableDatabase
            val saved=receipt(db,media)?:return null
            if(saved.binding!=binding||saved.expires<=System.currentTimeMillis()||!saved.matches(media))return null
            val copy=queries.playbackCandidate(db,media.storageId(),binding,System.currentTimeMillis(),playbackEpoch)?:return null
            if(copy.media.storageId()!=media.storageId()||copy.file.name!=saved.name||
                copy.expires!=saved.expires||copy.bodyBytes!=saved.bytes)return null
            OfflinePlayback(copy,saved)
        }
        // File verification calls the guard for every chunk; bound expensive
        // proof checks to 100ms, with an unconditional check before release.
        var lastCheck=android.os.SystemClock.elapsedRealtime()
        var permitted=true
        fun guard():Boolean {
            val now=android.os.SystemClock.elapsedRealtime()
            if(permitted&&now-lastCheck>=100L){
                permitted=current()&&playbackEpoch==snapshot.copy.epoch
                lastCheck=now
            }
            return permitted
        }
        val saved=snapshot.receipt
        if(!NativeOfflineFiles.verify(snapshot.copy.file,saved.bytes,saved.sha,saved.bytes,::guard))return null
        if(!permitted||!current()||!offlinePlaybackCurrent(snapshot)||!current())return null
        return snapshot
    }

    /** Live check of exact committed receipt + physical path/size. No digest
     * re-scan in the player's periodic authorization check. */
    fun offlinePlaybackCurrent(snapshot:OfflinePlayback):Boolean=synchronized(owner) {
        val copy=snapshot.copy
        val saved=snapshot.receipt
        copy.media.kind==NativeOfflineFiles.Kind.VIDEO&&copy.expires>System.currentTimeMillis()&&
            copy.binding==saved.binding&&copy.expires==saved.expires&&copy.bodyBytes==saved.bytes&&
            playbackEpoch==copy.epoch&&receipt(owner.readableDatabase,copy.media)==saved&&
            originalPaths.resolve(copy.media.kind,saved.name)==copy.file&&
            copy.file.isFile&&copy.file.length()==saved.bytes
    }

    private fun generation(db: SQLiteDatabase): String = queries.generation(db)

    fun generation(): String = synchronized(owner) { generation(owner.readableDatabase) }

    private fun invalidatePending(db: SQLiteDatabase) {
        active?.cancelled = true
        check(db.update("original_guard",ContentValues().apply {
            put("generation",UUID.randomUUID().toString())
        },"id=1",null) == 1)
        db.delete("original_leases", null, null)
    }

    /** Cancel transfers without deleting saved originals. Durable generation
     * prevents even a queued pre-reservation worker from resurrecting a job. */
    fun cancelPending() = synchronized(owner) {
        val db = owner.writableDatabase
        db.beginTransaction()
        try {
            invalidatePending(db)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    /** Revoke only original copies. Caller must invoke this on confirmed logout;
     * any active writer is invalidated before its receipt can be committed. */
    fun revokeAll(): Boolean = synchronized(owner) {
        playbackEpoch++
        val db = owner.writableDatabase
        db.beginTransaction()
        try {
            invalidatePending(db)
            db.delete("original_copies", null, null)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
        cleanup.deleteRevokedBodies()
    }
}
