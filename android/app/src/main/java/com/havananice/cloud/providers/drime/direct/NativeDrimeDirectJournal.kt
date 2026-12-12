package com.havananice.cloud

import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

// Inactive direct-v2 candidate. The v1 queue and journals are never read or changed here.
internal enum class DirectPartPhase { INTENT, PROVISIONAL, CONFIRMED }
internal data class DirectPartRecord(val part: Int, val phase: DirectPartPhase, val receipt: NativeDrimeDirectProvisional? = null)
internal class NativeDrimeDirectJournal(
    private val directory: File,
    val id: String,
    val geometry: NativeDrimeDirectGeometry,
    private val sourceHash: String,
) {
    init {
        require(UUID.fromString(id).toString() == id)
        require(Regex("[a-f0-9]{64}").matches(sourceHash))
    }
    private val target = File(directory, "direct-v2-$id.bin")
    private val records = sortedMapOf<Int, DirectPartRecord>()
    // Only the validated, durable ledger may advance this in-memory total.
    private var confirmedTotal = 0L
    init { if (target.exists()) load() }

    private fun valid(r: DirectPartRecord) {
        require(r.part in 1..geometry.count)
        val p = r.receipt
        if (p?.attempt != null) require(UUID.fromString(p.attempt).toString() == p.attempt)
        if (r.phase == DirectPartPhase.INTENT) require(p == null)
        else require(p != null && p.part == r.part && p.size == geometry.length(r.part) &&
            Regex("[a-f0-9]{64}").matches(p.sha256) && Regex("\"[^\"\\r\\n]{1,128}\"").matches(p.etag))
    }
    private fun load() = NativeDrimeUploadTiming.measure("journalLoad") {
        var loadedConfirmed = 0L
        DataInputStream(target.inputStream().buffered()).use { input ->
            val format = input.readUTF()
            require(format == "HNC-DRIME-DIRECT-2" || format == "HNC-DRIME-DIRECT-3")
            require(input.readUTF() == id && input.readLong() == geometry.size &&
                input.readLong() == geometry.partBytes && input.readUTF() == sourceHash)
            val count = input.readInt()
            require(count in 0..geometry.count)
            repeat(count) {
                val n = input.readInt()
                val phase = DirectPartPhase.valueOf(input.readUTF())
                val receipt = if (phase == DirectPartPhase.INTENT) null else
                    NativeDrimeDirectProvisional(n, input.readLong(), input.readUTF(), input.readUTF(),
                        if (format == "HNC-DRIME-DIRECT-3") input.readUTF().ifEmpty { null } else null)
                val record = DirectPartRecord(n, phase, receipt)
                valid(record)
                require(records.put(n, record) == null)
                if (phase == DirectPartPhase.CONFIRMED) loadedConfirmed += geometry.length(n)
            }
            require(input.read() == -1)
        }
        confirmedTotal = loadedConfirmed
    }
    // Single-owner journal; atomic replacement and sync file content before rename.
    // No credential, signed URL, or media bytes are serialized. The caller must
    // provide the app-private directory and ensure one owner per upload ID.
    private fun save(next: Map<Int, DirectPartRecord>) = NativeDrimeUploadTiming.measure("journalSave") {
        if (!directory.isDirectory && !directory.mkdirs()) throw IOException("Drime: no se pudo guardar el progreso.")
        val temp = File.createTempFile("direct-v2-", ".pending", directory)
        var nextConfirmed = 0L
        try {
            FileOutputStream(temp).use { file ->
                val out = DataOutputStream(file.buffered())
                out.writeUTF("HNC-DRIME-DIRECT-3"); out.writeUTF(id)
                out.writeLong(geometry.size); out.writeLong(geometry.partBytes); out.writeUTF(sourceHash)
                out.writeInt(next.size)
                next.toSortedMap().values.forEach { r ->
                    valid(r); out.writeInt(r.part); out.writeUTF(r.phase.name)
                    if (r.phase == DirectPartPhase.CONFIRMED) nextConfirmed += geometry.length(r.part)
                    r.receipt?.let { p -> out.writeLong(p.size); out.writeUTF(p.etag); out.writeUTF(p.sha256); out.writeUTF(p.attempt ?: "") }
                }
                out.flush(); file.fd.sync()
            }
            Files.move(temp.toPath(), target.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        } finally { temp.delete() }
        records.clear(); records.putAll(next)
        confirmedTotal = nextConfirmed
    }
    // Cross-instance/process lock; never delete a lock path while another
    // owner may hold it. Reload after acquiring to avoid stale snapshots.
    internal fun <T> exclusive(block: () -> T): T {
        if (!directory.isDirectory && !directory.mkdirs() && !directory.isDirectory)
            throw IOException("Drime: no se pudo proteger la sesión.")
        java.io.RandomAccessFile(File(directory, "direct-v2-$id.lock"), "rw").use { file ->
            val lock = try { file.channel.tryLock() }
            catch (_: java.nio.channels.OverlappingFileLockException) { null }
            if (lock == null) throw IOException("Drime: otra transferencia usa esta sesión.")
            lock.use {
                synchronized(this) { records.clear(); confirmedTotal = 0L; if (target.exists()) load() }
                return block()
            }
        }
    }
    @Synchronized fun releaseUnissued(parts: Set<Int>) {
        require(parts.isNotEmpty() && parts.all { records[it]?.phase == DirectPartPhase.INTENT })
        save(records.filterKeys { it !in parts })
    }
    @Synchronized fun snapshot(): List<DirectPartRecord> = records.values.toList()
    @Synchronized fun unstarted(): List<Int> = (1..geometry.count).filter { !records.containsKey(it) }
    // Same ascending order as unstarted().take(2), without materializing the remainder.
    @Synchronized fun nextUnstartedWindow(): List<Int> {
        val result = ArrayList<Int>(2)
        for (part in 1..geometry.count) {
            if (!records.containsKey(part)) result.add(part)
            if (result.size == 2) break
        }
        return result
    }
    @Synchronized fun confirmedBytes(): Long = confirmedTotal
    @Synchronized fun begin(part: Int) = beginWindow(listOf(part))
    // All intents are durable before issuing any grant. A two-part window
    // needs one atomic replacement/fsync, not two.
    @Synchronized fun beginWindow(parts: List<Int>) {
        require(parts.isNotEmpty() && parts.size <= 2 && parts.toSet().size == parts.size)
        require(parts.all { it in 1..geometry.count && !records.containsKey(it) })
        save(records + parts.associateWith { DirectPartRecord(it, DirectPartPhase.INTENT) })
    }
    // Local expected SHA-256 is calculated from the source slice. It is not
    // remote hash evidence; the final complete object must still be verified.
    @Synchronized fun recoverConfirmed(receipt: NativeDrimeDirectProvisional) {
        val current = records[receipt.part]
        require(current?.phase == DirectPartPhase.INTENT)
        val r = DirectPartRecord(receipt.part, DirectPartPhase.CONFIRMED, receipt)
        valid(r); save(records + (r.part to r))
    }
    @Synchronized fun provisional(receipt: NativeDrimeDirectProvisional) {
        require(records[receipt.part]?.phase == DirectPartPhase.INTENT)
        val r = DirectPartRecord(receipt.part, DirectPartPhase.PROVISIONAL, receipt)
        valid(r); save(records + (r.part to r))
    }
    // Only consume a trusted server reconciliation response (not a PUT response).
    // The server API must independently establish remote ETag, size and session.
    @Synchronized fun confirm(serverReceipt: NativeDrimeDirectProvisional) = confirmWindow(listOf(serverReceipt))
    @Synchronized fun confirmWindow(receipts: List<NativeDrimeDirectProvisional>) {
        require(receipts.isNotEmpty() && receipts.size <= 2 && receipts.map { it.part }.toSet().size == receipts.size)
        require(receipts.all { r ->
            val current = records[r.part]
            current?.phase == DirectPartPhase.PROVISIONAL && current.receipt == r
        })
        save(records + receipts.associate { r -> r.part to DirectPartRecord(r.part, DirectPartPhase.CONFIRMED, r) })
    }
}

// Synchronous bounded window; caller supplies already validated grants, exact
// source slices, and trusted server reconciliation. Never retries ambiguous sends.
internal class NativeDrimeDirectWindow(private val journal: NativeDrimeDirectJournal) {
    fun transfer(parts: List<Int>, issue: (List<Int>) -> List<NativeDrimeDirectGrant>,
                 send: (NativeDrimeDirectGrant) -> NativeDrimeDirectProvisional,
                 reconcile: (List<NativeDrimeDirectProvisional>) -> List<NativeDrimeDirectProvisional>) {
        require(parts.isNotEmpty() && parts.size <= 2 && parts.toSet().size == parts.size)
        require(journal.unstarted().containsAll(parts))
        parts.forEach { journal.begin(it) }
        val grants = issue(parts)
        require(grants.map { it.part }.toSet() == parts.toSet() && grants.size == parts.size &&
            grants.all { it.length == journal.geometry.length(it.part) && it.offset == journal.geometry.offset(it.part) })
        val pool = Executors.newFixedThreadPool(parts.size)
        val receipts = try {
            val futures = grants.map { grant ->
                pool.submit(Callable {
                    try {
                        val r = send(grant)
                        require(r.part == grant.part && r.size == grant.length)
                        journal.provisional(r); r
                    } catch (_: Exception) { null } // INTENT remains; reconcile before any replay.
                })
            }
            futures.mapNotNull { f -> f.get() }
        } finally {
            pool.shutdownNow()
            pool.awaitTermination(180, TimeUnit.SECONDS)
        }
        if (receipts.isEmpty()) return
        val confirmed = reconcile(receipts)
        require(confirmed.map { it.part }.toSet().size == confirmed.size && receipts.containsAll(confirmed))
        confirmed.forEach { journal.confirm(it) }
    }
}
