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
    private val root = File(filesDir, "hn_native_original_copies_v1")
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
    private data class Receipt(val name: String, val sha: String, val bytes: Long, val expires: Long, val binding: String,
                               val body:Body,val primaryMime:String?,val primaryBytes:Long?,val primarySha:String?) {
        fun matches(media:NativeOriginalMedia):Boolean = body.validFor(media) &&
            (if (body.compressed) primaryMime==media.mime && primaryBytes==media.bytes && primarySha==media.sourceSha
            else primaryMime==null && primaryBytes==null && primarySha==null)
    }
    data class Saved(val id: String, val name: String, val bytes: Long, val expires: Long)
    data class Playback(val media: NativeOriginalMedia, val file: File, val expires: Long, val binding: String, val epoch: Long, val bodyBytes:Long)
    private fun kindName(kind: NativeOfflineFiles.Kind): String {
        require(kind != NativeOfflineFiles.Kind.PHOTO)
        return kind.extension
    }
    private fun directory(kind: NativeOfflineFiles.Kind) = File(root, kindName(kind))
    private fun resolve(kind: NativeOfflineFiles.Kind, name: String): File? {
        if (!name.matches(Regex("[a-f0-9-]{36}\\." + kindName(kind)))) return null
        val dir = directory(kind)
        val file = File(dir, name)
        return file.takeIf { !java.nio.file.Files.isSymbolicLink(it.toPath()) &&
            it.canonicalFile.parentFile == dir.canonicalFile }
    }
    private fun policy(db: SQLiteDatabase, kind: NativeOfflineFiles.Kind): Pair<Long, Int> =
        db.query("original_policy", arrayOf("max_bytes","retention_hours"), "kind=?",
            arrayOf(kindName(kind)), null, null, null).use {
            check(it.moveToFirst())
            val bytes = it.getLong(0); val hours = it.getInt(1)
            check(NativeOriginalPolicy.validQuota(bytes) && NativeOriginalPolicy.validHours(hours))
            bytes to hours
        }
    private fun used(kind: NativeOfflineFiles.Kind): Long? {
        val dir = directory(kind)
        if (!dir.exists()) return 0L
        return dir.listFiles()?.filter { it.isFile }?.sumOf { it.length() }
    }
    private fun pruneLeases(db: SQLiteDatabase, now: Long) {
        active?.let { if (now >= it.lease.deadline) it.cancelled = true }
        db.delete("original_leases", "deadline<=?", arrayOf(now.toString()))
    }
    private fun live(db: SQLiteDatabase, lease: Lease): Boolean =
        db.query("original_leases", arrayOf("id"), "id=? AND ticket=? AND kind=? AND bytes=? AND deadline=?",
            arrayOf(lease.media.storageId(), lease.ticket, kindName(lease.media.kind),
                lease.body.bytes.toString(), lease.deadline.toString()), null, null, null).use { it.moveToFirst() }
    private fun reserved(db: SQLiteDatabase, kind: NativeOfflineFiles.Kind? = null): Long {
        val result = db.rawQuery("SELECT COALESCE(SUM(bytes),0) FROM original_leases" +
            if (kind == null) "" else " WHERE kind=?", kind?.let { arrayOf(kindName(it)) }).use {
            check(it.moveToFirst()); it.getLong(0)
        }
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
        Usage(quota, checkNotNull(used(kind)), reserved(db, kind), hours)
    }
    fun configure(kind: NativeOfflineFiles.Kind, quota: Long, hours: Int) = synchronized(owner) {
        require(NativeOriginalPolicy.validQuota(quota) && NativeOriginalPolicy.validHours(hours))
        val db = owner.writableDatabase
        val prior = policy(db, kind)
        db.beginTransaction()
        try {
            check(db.update("original_policy", ContentValues().apply {
                put("max_bytes", quota); put("retention_hours", hours)
            }, "kind=?", arrayOf(kindName(kind))) == 1)
            if (quota < prior.first) {
                active?.takeIf { it.lease.media.kind == kind }?.cancelled = true
                db.delete("original_leases", "kind=?", arrayOf(kindName(kind)))
            }
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }
    private fun receipt(db: SQLiteDatabase, media: NativeOriginalMedia): Receipt? =
        db.query("original_copies", arrayOf("file_name","sha256","bytes","expires_at","session_binding","mime","source_sha256",
                "primary_mime","primary_bytes","primary_sha256"),
            "id=? AND kind=? AND account_id=? AND media_key=? AND remote_id=? AND revision=?",
            arrayOf(media.storageId(), kindName(media.kind), media.accountId, media.mediaKey,
                media.remoteId, media.revision), null, null, null).use {
            if (it.moveToFirst()) Receipt(it.getString(0),it.getString(1),it.getLong(2),it.getLong(3),it.getString(4),
                Body(it.getString(5),it.getLong(2),if(it.isNull(6)) null else it.getString(6),!it.isNull(7)),
                if(it.isNull(7)) null else it.getString(7),if(it.isNull(8)) null else it.getLong(8),
                if(it.isNull(9)) null else it.getString(9)) else null
        }
    /** Remove receipts first; expired/failed-to-delete bytes are never playable.
     * Only exact known private filenames are deleted, not Drive or Media3. */
    private fun pruneCopies(db: SQLiteDatabase, now: Long) {
        val expired = db.query("original_copies", arrayOf("id","kind","file_name"),
            "expires_at<=?", arrayOf(now.toString()), null, null, null, "64").use { cursor ->
            buildList { while (cursor.moveToNext()) add(Triple(cursor.getString(0),cursor.getString(1),cursor.getString(2))) }
        }
        for ((id, kind, name) in expired) {
            if (db.delete("original_copies","id=? AND expires_at<=?",arrayOf(id,now.toString())) == 1) {
                val type = if (kind == "video") NativeOfflineFiles.Kind.VIDEO else NativeOfflineFiles.Kind.AUDIO
                runCatching { resolve(type,name)?.delete() }
            }
        }
    }
    fun pruneExpired() = synchronized(owner) {
        val now = System.currentTimeMillis()
        val db = owner.writableDatabase
        pruneLeases(db, now)
        pruneCopies(db, now)
        // A streaming writer may own a temp or a just-renamed body without a
        // receipt. Never sweep while it is active, even if its lease expired.
        if (active == null) reclaimOriginalOrphans(db,now)
    }

    private fun reclaimOriginalOrphans(db: SQLiteDatabase, now: Long) {
        val referenced = db.query("original_copies",arrayOf("file_name"),null,null,null,null,null).use {
            buildSet { while (it.moveToNext()) add(it.getString(0)) }
        }
        var removed = 0
        for (kind in listOf(NativeOfflineFiles.Kind.VIDEO,NativeOfflineFiles.Kind.AUDIO)) {
            val dir = directory(kind)
            for (file in dir.listFiles().orEmpty()) {
                if (removed >= 32) return
                if (!NativeOriginalPolicy.reclaimable(file.name,kind,referenced,file.lastModified(),now)) continue
                if (!file.isFile || java.nio.file.Files.isSymbolicLink(file.toPath()) ||
                    file.canonicalFile.parentFile != dir.canonicalFile) continue
                if (file.delete()) removed++
            }
        }
    }

    /** Snapshot only committed receipts; a later download with a new body
     * must survive an older catalog response. No digest scan under the lock. */
    data class ReconcileRow(val id: String, val key: String, val kind: NativeOfflineFiles.Kind,
                            val fileName: String, val binding: String, val verifiedAt: Long)
    fun reconcileRows(binding: String): List<ReconcileRow> = synchronized(owner) {
        if (!NativeOfflineFiles.validDigest(binding)) return@synchronized emptyList()
        val db = owner.writableDatabase
        db.query("original_copies",arrayOf("id","media_key","kind","file_name","session_binding","verified_at"),
            "session_binding=? AND expires_at>?",arrayOf(binding,System.currentTimeMillis().toString()),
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
    }

    fun revokeSnapshot(rows: List<ReconcileRow>) = synchronized(owner) {
        val db = owner.writableDatabase
        for (row in rows) {
            if (db.delete("original_copies","id=? AND session_binding=? AND file_name=? AND verified_at=?",
                    arrayOf(row.id,row.binding,row.fileName,row.verifiedAt.toString())) == 1) {
                playbackEpoch++
                runCatching { resolve(row.kind,row.fileName)?.delete() }
            }
        }
    }
    private fun fits(db: SQLiteDatabase, media: NativeOriginalMedia, credit: Long,body:Body=Body.original(media)): Boolean {
        if (!body.validFor(media)) return false
        val dir = directory(media.kind)
        if (!dir.isDirectory && !dir.mkdirs()) return false
        val own = reserved(db, media.kind)
        val all = reserved(db)
        if (credit > own || own > all) return false
        val (quota, _) = policy(db, media.kind)
        return NativeOriginalPolicy.fits(used(media.kind) ?: return false, own - credit,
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
        val file = resolve(media.kind,saved.name) ?: return false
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
                resolve(media.kind,saved.name)?.let {
                    NativeOfflineFiles.verify(it,saved.bytes,saved.sha,saved.bytes)
                } == true
        } == true
        return synchronized(owner) {
        val db = owner.writableDatabase
        if (generation != generation(db) || receipt(db,media) != observed) return@synchronized null
        if (healthy && observed?.binding == binding) return@synchronized null
        pruneLeases(db,System.currentTimeMillis())
        val existing = db.query("original_leases",arrayOf("ticket","deadline"),
            "id=? AND kind=? AND bytes=?",
            arrayOf(media.storageId(),kindName(media.kind),body.bytes.toString()),
            null,null,null).use {
            if (it.moveToFirst()) Lease(media,it.getString(0),it.getLong(1),body) else null
        }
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
        val values = ContentValues().apply {
            put("id", media.storageId()); put("ticket", lease.ticket)
            put("kind", kindName(media.kind)); put("bytes", body.bytes); put("deadline", lease.deadline)
        }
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
            val verified = NativeOfflineFiles.writeVerified(directory(media.kind), source, body.bytes,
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
                val values = ContentValues().apply {
                    put("id", media.storageId()); put("kind", kindName(media.kind))
                    put("account_id", media.accountId); put("media_key", media.mediaKey)
                    put("remote_id", media.remoteId); put("revision", media.revision)
                    put("mime", body.mime); put("bytes", body.bytes)
                    put("source_sha256", body.sha); put("sha256", verified.sha)
                    if (body.compressed) {
                        put("primary_mime",media.mime); put("primary_bytes",media.bytes)
                        put("primary_sha256",media.sourceSha)
                    }
                    put("file_name", verified.file.name); put("verified_at", now)
                    // Compressed library copies persist until clear or catalog revocation.
                    // Retention of temporary original/audio downloads remains unchanged.
                    put("expires_at", if(body.compressed) 253402300799999L else NativeOriginalPolicy.expiresAt(now, hours))
                    put("session_binding",binding); put("display_name",media.displayName)
                }
                // If commit outcome is uncertain, retain a quota-counted file.
                retain = true
                db.beginTransaction()
                try {
                    check(db.insertWithOnConflict("original_copies", null, values, SQLiteDatabase.CONFLICT_REPLACE) != -1L)
                    check(db.delete("original_leases","id=? AND ticket=?",
                        arrayOf(media.storageId(),lease.ticket)) == 1)
                    db.setTransactionSuccessful()
                } finally { db.endTransaction() }
                prior?.let { resolve(media.kind,it.name)?.delete() }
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
        val file = resolve(media.kind,saved.name)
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
        val file = resolve(media.kind,saved.name) ?: return false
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
        db.query("original_copies",arrayOf("id","display_name","bytes","expires_at","file_name"),
            "kind=? AND session_binding=? AND expires_at>?",arrayOf(kindName(kind),binding,now.toString()),
            null,null,"verified_at DESC","200").use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    val bytes = cursor.getLong(2)
                    val file = resolve(kind,cursor.getString(4))
                    if (file?.isFile == true && file.length() == bytes)
                        add(Saved(cursor.getString(0),cursor.getString(1),bytes,cursor.getLong(3)))
                }
            }
        }
    }

    /** A private path is resolved only from a receipt, never from web input.
     * Hash large files outside the monitor, then recheck the exact receipt. */
    fun playback(id: String, binding: String): Playback? {
        if (!NativeOfflineFiles.validDigest(id) || !NativeOfflineFiles.validDigest(binding)) return null
        val candidate = synchronized(owner) {
            val db = owner.writableDatabase
            val now = System.currentTimeMillis()
            pruneCopies(db,now)
            db.query("original_copies",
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
                val file = resolve(kind,it.getString(9)) ?: return null
                Playback(media,file,it.getLong(10),binding,playbackEpoch,it.getLong(7))
            }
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

    private fun generation(db: SQLiteDatabase): String =
        db.query("original_guard",arrayOf("generation"),"id=1",null,null,null,null).use {
            check(it.moveToFirst()); it.getString(0)
        }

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
        var ok = true
        for (kind in listOf(NativeOfflineFiles.Kind.VIDEO,NativeOfflineFiles.Kind.AUDIO)) {
            val dir = directory(kind)
            val files = dir.listFiles() ?: if (!dir.exists()) continue else { ok = false; continue }
            for (file in files) {
                val valid = resolve(kind,file.name) ?: continue
                if (!valid.delete()) ok = false
            }
        }
        ok
    }
    companion object {
        // Additive metadata only; photo tables and existing receipts unchanged.
        fun migrateCompressed(db: SQLiteDatabase) {
            db.execSQL("ALTER TABLE original_copies ADD COLUMN primary_mime TEXT")
            db.execSQL("ALTER TABLE original_copies ADD COLUMN primary_bytes INTEGER")
            db.execSQL("ALTER TABLE original_copies ADD COLUMN primary_sha256 TEXT")
        }
        fun migratePlayback(db: SQLiteDatabase) {
            db.execSQL("ALTER TABLE original_copies ADD COLUMN session_binding TEXT NOT NULL DEFAULT ''")
            db.execSQL("ALTER TABLE original_copies ADD COLUMN display_name TEXT NOT NULL DEFAULT ''")
            // Unpublished pre-v8 originals have no session proof. Expire them,
            // retaining photo tables and all remote source data.
            db.execSQL("UPDATE original_copies SET expires_at=0 WHERE session_binding=''")
            db.execSQL("CREATE INDEX original_session ON original_copies(session_binding,kind,expires_at)")
        }
        fun migrateGuard(db: SQLiteDatabase) {
            db.execSQL("CREATE TABLE original_guard(id INTEGER PRIMARY KEY CHECK(id=1),generation TEXT NOT NULL)")
            db.execSQL("INSERT INTO original_guard(id,generation) VALUES (1,?)", arrayOf(UUID.randomUUID().toString()))
            // v6 was an unpublished candidate: stale leases cannot authorize v7.
            db.delete("original_leases", null, null)
        }
        fun migrate(db: SQLiteDatabase) {
            db.execSQL("ALTER TABLE original_copies ADD COLUMN expires_at INTEGER NOT NULL DEFAULT 0")
            db.execSQL("""
                CREATE TABLE original_policy(
                    kind TEXT PRIMARY KEY CHECK(kind IN ('video','audio')),
                    max_bytes INTEGER NOT NULL CHECK(max_bytes IN (536870912,2147483648,5368709120)),
                    retention_hours INTEGER NOT NULL CHECK(retention_hours IN (24,48,72))
                )
            """.trimIndent())
            db.execSQL("INSERT INTO original_policy VALUES ('video',2147483648,48),('audio',2147483648,48)")
            db.execSQL("""
                CREATE TABLE original_leases(
                    id TEXT PRIMARY KEY NOT NULL,
                    ticket TEXT NOT NULL UNIQUE,
                    kind TEXT NOT NULL CHECK(kind IN ('video','audio')),
                    bytes INTEGER NOT NULL CHECK(bytes>0),
                    deadline INTEGER NOT NULL
                )
            """.trimIndent())
            db.execSQL("CREATE INDEX original_expiry ON original_copies(expires_at)")
        }
    }
}
