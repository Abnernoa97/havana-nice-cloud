package com.havananice.cloud

import android.content.Context
import android.net.Uri
import java.io.File
import java.io.FileInputStream
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

// Candidate control boundary. A real authenticated Worker adapter must
// supply exact session identity and independent remote reconciliation.
// This interface has no production implementation or enabled admission.
internal class DirectReadRetry(message: String) : IOException(message)
internal data class DirectRemotePart(val part: Int, val size: Long, val etag: String, val sha256: String?)
internal data class DirectRenewablePart(val part: Int, val attempt: String, val notBefore: Long, val remaining: Int)
internal data class DirectRemoteSnapshot(val id: String, val sourceHash: String, val size: Long,
    val partBytes: Long, val held: List<Int>, val confirmed: List<DirectRemotePart>, val stage: String = "parts",
    val released: List<Int> = emptyList(), val renewable: List<DirectRenewablePart> = emptyList())
internal data class DirectFinalReceipt(val id: String, val size: Long, val sha256: String,
    val remoteId: String, val privateEntry: Boolean, val exactObject: Boolean, val verified: Boolean,
    val catalogued: Boolean)
internal interface NativeDrimeDirectControl {
    fun reconcile(receipts: List<NativeDrimeDirectProvisional>): DirectRemoteSnapshot
    fun reconcile(receipts: List<NativeDrimeDirectProvisional>, intents: List<Int>): DirectRemoteSnapshot = reconcile(receipts)
    fun issue(parts: List<Int>): List<NativeDrimeDirectGrant>
    fun renew(part: Int, expectedHash: String): NativeDrimeDirectGrant = throw IOException("Drime: recuperación pendiente de autorización.")
    fun finish(): DirectFinalReceipt
}

// Source slices use existing SAF permission; descriptor owns the stream.
// No new file, local media copy, or full-block allocation.
internal class NativeDrimeDirectSource(private val context: Context, private val uri: Uri) {
    fun open(offset: Long): InputStream {
        val descriptor = context.contentResolver.openFileDescriptor(uri, "r")
            ?: throw UploadSourceUnavailable("Archivo no disponible.")
        val stream = android.os.ParcelFileDescriptor.AutoCloseInputStream(descriptor)
        try {
            stream.channel.position(offset)
            return stream
        } catch (e: Exception) {
            stream.close()
            throw UploadSourceUnavailable("No se pudo leer el archivo original.", e)
        }
    }
}
internal fun directSliceHash(open: () -> InputStream, length: Long, stopped: () -> Boolean): String {
    require(length > 0)
    val hash = MessageDigest.getInstance("SHA-256")
    val buffer = ByteArray(256 * 1024)
    var left = length
    open().use { input ->
        while (left > 0) {
            if (stopped() || Thread.currentThread().isInterrupted) throw IOException("Drime: transferencia interrumpida.")
            val n = input.read(buffer, 0, minOf(left, buffer.size.toLong()).toInt())
            if (n <= 0) throw IOException("Drime: archivo incompleto.")
            hash.update(buffer, 0, n); left -= n.toLong()
        }
    }
    return hash.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
}

// Composes the native transport, durable receipts and trusted control plane.
// One exclusive owner per upload. No legacy queue migration, silent fallback,
// grant refresh, or retry of an ambiguous PUT.
internal class NativeDrimeDirectEngine(
    private val journal: NativeDrimeDirectJournal,
    private val sourceHash: String,
    private val control: NativeDrimeDirectControl,
    private val openAt: (Long) -> InputStream,
    private val send: (NativeDrimeDirectGrant, NativeDrimeDirectBody) -> NativeDrimeDirectProvisional,
    private val stopped: () -> Boolean = { false },
    private val progress: (Long) -> Unit = {},
    private val clock: () -> Long = System::currentTimeMillis,
    private val liveProgress: (Long) -> Unit = {},
    private val retryWait: (Long) -> Unit = { Thread.sleep(it) },
    private val freshEmptySession: Boolean = false,
    private val beforeFinish: () -> Unit = {},
) {
    private val g = journal.geometry
    private fun active() {
        if (stopped() || Thread.currentThread().isInterrupted) throw IOException("Drime: transferencia interrumpida.")
    }
    private fun pending(): Nothing = throw IOException("Drime: recuperación pendiente de confirmación remota.")
    private var renewable = emptyList<DirectRenewablePart>()
    private fun applySnapshot(s: DirectRemoteSnapshot): Set<Int> {
        require(s.id == journal.id && s.sourceHash == sourceHash && s.size == g.size && s.partBytes == g.partBytes)
        if (s.stage != "parts") pending()
        val confirmed = s.confirmed.associateBy { it.part }
        require(confirmed.size == s.confirmed.size && s.held.toSet().size == s.held.size)
        require(s.held.all { it in 1..g.count && it !in confirmed })
        require(s.released.toSet().size == s.released.size && s.released.all { it in 1..g.count && it !in confirmed && it !in s.held })
        require(s.confirmed.all { it.part in 1..g.count && it.size == g.length(it.part) &&
            Regex("\"[^\"\\r\\n]{1,128}\"").matches(it.etag) &&
            (it.sha256 == null || Regex("[a-f0-9]{64}").matches(it.sha256)) })
        val local = journal.snapshot().associateBy { it.part }
        // Validate the whole snapshot before advancing any local record.
        require(local.values.filter { it.phase == DirectPartPhase.CONFIRMED }.all {
            val r = confirmed[it.part]
            r != null && r.size == it.receipt?.size && r.etag == it.receipt?.etag &&
                (r.sha256 == null || r.sha256 == it.receipt?.sha256)
        })
        require(s.confirmed.all { r ->
            val prior = local[r.part]?.receipt
            prior == null || (r.etag == prior.etag && r.size == prior.size &&
                (r.sha256 == null || r.sha256 == prior.sha256))
        })
        // Do not adopt unknown server claims if the local intent was lost or
        // the wrong journal is supplied. Server-side recovery is required.
        require((confirmed.keys + s.held + s.released).all { it in local })
        require(s.released.all { local[it]?.phase == DirectPartPhase.INTENT })
        val confirmedProvisional = mutableListOf<NativeDrimeDirectProvisional>()
        for (r in s.confirmed) {
            active()
            when (local[r.part]?.phase) {
                DirectPartPhase.INTENT -> {
                    val expected = directSliceHash({ openAt(g.offset(r.part)) }, r.size, stopped)
                    require(r.sha256 == null || r.sha256 == expected)
                    journal.recoverConfirmed(NativeDrimeDirectProvisional(r.part, r.size, r.etag, expected))
                }
                DirectPartPhase.PROVISIONAL -> confirmedProvisional.add(local.getValue(r.part).receipt!!)
                DirectPartPhase.CONFIRMED -> Unit
                null -> pending()
            }
        }
        require(s.renewable.map { it.part }.toSet().size == s.renewable.size && s.renewable.all {
            it.part in s.held && it.remaining in 1..2 && it.notBefore > 0 &&
                runCatching { java.util.UUID.fromString(it.attempt).toString() == it.attempt }.getOrDefault(false)
        })
        if (confirmedProvisional.isNotEmpty()) journal.confirmWindow(confirmedProvisional)
        renewable = s.renewable
        if (s.released.isNotEmpty()) journal.releaseUnissued(s.released.toSet())
        progress(journal.confirmedBytes())
        return s.held.toSet()
    }
    private fun reconcile(): Set<Int> {
        active()
        val localSnapshot = journal.snapshot()
        val provisional = localSnapshot.filter { it.phase == DirectPartPhase.PROVISIONAL }.mapNotNull { it.receipt }
        require(provisional.size <= 2)
        val intents = localSnapshot.filter { it.phase == DirectPartPhase.INTENT }.map { it.part }
        require(intents.size + provisional.size <= 2)
        // Like Drive's offset probe, retry only a transient reconciliation
        // query; never replay issue, renew, PUT or completion.
        var retries = 0
        while (true) {
            active()
            try {
                return applySnapshot(control.reconcile(provisional, intents))
            } catch (e: DirectReadRetry) {
                if (retries >= 2) throw e
                retries++
                active()
                retryWait(1000L * retries)
            }
        }
    }
    fun run(): DirectFinalReceipt = journal.exclusive { runOwned() }
    private fun runOwned(): DirectFinalReceipt {
        // All local bytes confirmed: the server may already have consumed
        // the session. Replay only idempotent finish, never re-upload.
        if (journal.confirmedBytes() == g.size) return finishVerified()
        active()
        // A fresh begin acknowledgement is useful only within this first
        // execution, while holding the journal lock and with no local intent.
        // Lost replies, restored journals and older servers always reconcile.
        var held = if (freshEmptySession && journal.snapshot().isEmpty()) emptySet<Int>() else reconcile()
        // One bounded executor per owned run. Threads are created lazily;
        // each window still joins all PUTs before remote reconciliation.
        val pool = Executors.newFixedThreadPool(2)
        try {
            while (journal.confirmedBytes() < g.size) {
                active()
                val local = journal.snapshot().associateBy { it.part }
                val retry = renewable.firstOrNull { it.notBefore <= clock() && local[it.part]?.phase == DirectPartPhase.INTENT }
                var expectedHash: String? = null
                val parts: List<Int>
                val grants: List<NativeDrimeDirectGrant>
                if (held.isNotEmpty()) {
                    if (retry == null) {
                        val later = renewable.filter { local[it.part]?.phase == DirectPartPhase.INTENT }
                            .minOfOrNull { it.notBefore }
                        if (later != null && later > clock())
                            throw IOException("Drime: recuperación pendiente; esperando confirmar el bloque interrumpido. Se reanudará automáticamente.")
                        throw IOException("Drime: recuperación pendiente; verificando los bloques remotos. Se reanudará automáticamente.")
                    }
                    parts = listOf(retry.part)
                    expectedHash = directSliceHash({ openAt(g.offset(retry.part)) }, g.length(retry.part), stopped)
                    grants = listOf(control.renew(retry.part, expectedHash))
                    require(grants.single().attempt != null && grants.single().attempt != retry.attempt)
                } else {
                    if (local.values.any { it.phase != DirectPartPhase.CONFIRMED }) pending()
                    parts = journal.nextUnstartedWindow()
                    if (parts.isEmpty()) pending()
                    journal.beginWindow(parts)
                    grants = control.issue(parts)
                }
                require(grants.size == parts.size && grants.map { it.part }.toSet() == parts.toSet() &&
                    grants.all { it.offset == g.offset(it.part) && it.length == g.length(it.part) })
                val confirmedBefore = journal.confirmedBytes()
                val live = mutableMapOf<Int, Long>()
                val liveLock = Any()
                var lastLiveAt = 0L
                val work = grants.map { grant -> pool.submit(Callable {
                    try {
                        active()
                        val body = NativeDrimeDirectBody(grant.length, { openAt(grant.offset) }, stopped) { bytes ->
                            synchronized(liveLock) {
                                live[grant.part] = bytes.coerceIn(0L, grant.length)
                                val now = System.nanoTime() / 1_000_000L
                                if (now - lastLiveAt >= 500L || bytes == grant.length) {
                                    lastLiveAt = now
                                    liveProgress((confirmedBefore + live.values.sum()).coerceAtMost(g.size))
                                }
                            }
                        }
                        val r = send(grant, body)
                        require(r.part == grant.part && r.size == grant.length && r.sha256 == body.checksum())
                        require(expectedHash == null || r.sha256 == expectedHash)
                        journal.provisional(r.copy(attempt = grant.attempt))
                    } catch (_: Exception) { /* Durable INTENT remains; no retry. */ }
                }) }
                work.forEach { it.get() }
                held = reconcile()
            }
        } finally {
            pool.shutdownNow()
            // Even if the owner is interrupted during cleanup, keep the
            // existing bounded wait before releasing the journal owner.
            val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(180)
            var interrupted = false
            try {
                while (!pool.isTerminated) {
                    val remaining = deadline - System.nanoTime()
                    if (remaining <= 0L) pending()
                    try {
                        if (!pool.awaitTermination(remaining, TimeUnit.NANOSECONDS)) pending()
                    } catch (_: InterruptedException) {
                        interrupted = true
                    }
                }
            } finally {
                if (interrupted) Thread.currentThread().interrupt()
            }
        }
        require(held.isEmpty())
        return finishVerified()
    }
    private fun finishWithListRetry(): DirectFinalReceipt {
        // Only the explicit pre-completion list response is eligible.
        var retries = 0
        while (true) {
            active()
            try {
                return control.finish()
            } catch (e: DirectReadRetry) {
                if (retries >= 2) throw e
                retries++
                active()
                retryWait(1000L * retries)
            }
        }
    }
    private fun finishVerified(): DirectFinalReceipt {
        active()
        require(journal.confirmedBytes() == g.size && journal.snapshot().size == g.count)
        progress(g.size)
        // All PUT tasks have joined, all bytes are durably confirmed.
        beforeFinish()
        active()
        val receipt = finishWithListRetry()
        require(receipt.id == journal.id && receipt.size == g.size && receipt.sha256 == sourceHash &&
            receipt.privateEntry && receipt.exactObject && receipt.verified && receipt.catalogued &&
            receipt.remoteId.matches(Regex("[1-9][0-9]{0,18}")))
        return receipt
    }
}

// Prepared composition point for the future explicitly gated UploadWorker
// adapter. No direct call from the current queue: production control endpoints
// do not exist yet. The journal lives under private no-backup storage.
internal fun newNativeDrimeDirectEngine(context: Context, item: QueueItem, geometry: NativeDrimeDirectGeometry,
    sourceHash: String, control: NativeDrimeDirectControl, stopped: () -> Boolean, progress: (Long) -> Unit,
    liveProgress: (Long) -> Unit = {}, freshEmptySession: Boolean = false,
    beforeFinish: () -> Unit = {}): NativeDrimeDirectEngine {
    require(item.category == "gallery" && item.size == geometry.size && item.sessionUrl.isNullOrBlank() &&
        item.accountId.isNullOrBlank() && item.remoteId.isNullOrBlank())
    val source = NativeDrimeDirectSource(context, Uri.parse(item.uri))
    val journal = NativeDrimeDirectJournal(File(context.noBackupFilesDir, "drime-direct-v2"), item.id, geometry, sourceHash)
    val transport = NativeDrimeDirectTransport()
    return NativeDrimeDirectEngine(journal, sourceHash, control, source::open,
        { grant, body -> transport.put(grant, body) }, stopped, progress, liveProgress = liveProgress,
        freshEmptySession = freshEmptySession, beforeFinish = beforeFinish)
}
