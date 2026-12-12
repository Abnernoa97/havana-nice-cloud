package com.havananice.cloud

import android.content.Context
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.security.SecureRandom
import java.util.UUID

// Secret is not a queue field, never appears in UI/JSON, and is not backed up.
// Creation happens BEFORE persisting the direct intent and before network IO.
internal class DirectUploadProof(private val directory: File, private val id: String) {
    init { require(UUID.fromString(id).toString() == id) }
    private val target = File(directory, "owner-$id")
    fun readOrCreate(allowCreate: Boolean): String {
        if (!target.exists()) {
            if (!allowCreate) throw IOException("Drime: recuperación pendiente; identificación local no disponible.")
            if (!directory.isDirectory && !directory.mkdirs() && !directory.isDirectory)
                throw IOException("Drime: no se pudo guardar la identificación.")
            // Atomic exclusive creation. A truncated record after a crash
            // fails closed and is never overwritten with a different owner.
            if (target.createNewFile()) {
                val secret = ByteArray(32).also { SecureRandom().nextBytes(it) }
                    .joinToString("") { "%02x".format(it.toInt() and 255) }
                FileOutputStream(target).use { out -> out.write(secret.toByteArray(Charsets.US_ASCII)); out.fd.sync() }
            }
        }
        if (!target.isFile || target.length() != 64L)
            throw IOException("Drime: recuperación pendiente; identificación local incompleta.")
        return target.readText(Charsets.US_ASCII).also {
            if (!Regex("[a-f0-9]{64}").matches(it))
                throw IOException("Drime: recuperación pendiente; identificación local inválida.")
        }
    }
}

/** Direct-v2 uses the existing scheduling owner and queue. No migration of v1
 * or Drive sessions, no alternate destination once the intent is durable.
 */
internal class NativeDrimeDirectUpload(private val context: Context) {
    fun upload(original: QueueItem, cookie: String, persist: (QueueItem) -> Unit,
               progress: () -> Unit, stopped: () -> Boolean, beforeFinish: () -> Unit = {}): QueueItem =
        NativeDrimeUploadTiming.measure("original", original.size) {
            uploadMeasured(original, cookie, persist, progress, stopped, beforeFinish)
        }

    private fun uploadMeasured(original: QueueItem, cookie: String, persist: (QueueItem) -> Unit,
               progress: () -> Unit, stopped: () -> Boolean, beforeFinish: () -> Unit): QueueItem {
        val first = !original.drimeDirectV2
        if (first) require(eligible(original))
        else require(original.storageProvider == "drime")
        val partBytes = if (first) preferredPartBytes(original.size) else original.drimeDirectPartBytes
        val g = NativeDrimeDirectGeometry(original.size, partBytes)
        val proof = DirectUploadProof(File(context.noBackupFilesDir, "drime-direct-owners"), original.id)
            .readOrCreate(first)
        val hash = if (first) NativeDrimeUploadTiming.measure("hash", original.size) {
            NativeDrimeSource(context, original, stopped).checksum()
        }
            else original.drimeSha256 ?: throw IOException("Drime: recuperación pendiente; firma del archivo no disponible.")
        var item = original.copy(storageProvider = "drime", drimeDirectV2 = true, drimeSha256 = hash, drimeDirectPartBytes = partBytes)
        // Durable queue ownership BEFORE the very first request that could
        // create a provider session. Even a lost reply must remain direct-v2.
        persist(item); progress()
        val api = NativeDrimeDirectApi(cookie, proof, item.id, hash, g)
        val receipt = if (!item.remoteId.isNullOrBlank()) {
            // Queue receipt persisted, but markDone may have been interrupted.
            // Read the same final receipt, never start a new transfer.
            beforeFinish()
            if (stopped()) throw IOException("Drime: transferencia interrumpida.")
            api.finish().also { r ->
                require(r.id == item.id && r.size == item.size && r.sha256 == hash &&
                    r.remoteId == item.remoteId && r.privateEntry && r.exactObject && r.verified && r.catalogued)
            }
        } else {
            if (stopped()) throw IOException("Drime: transferencia interrumpida.")
            val freshEmptySession = api.begin(item) && first
            newNativeDrimeDirectEngine(context, item, g, hash, api, stopped, progress = { bytes ->
                if (bytes < item.uploadedBytes || bytes > item.size)
                    throw IOException("Drime: recuperación pendiente; progreso remoto no confirmado.")
                if (bytes != item.uploadedBytes) {
                    item = item.copy(uploadedBytes = bytes, error = null)
                    persist(item); progress()
                }
            }, liveProgress = { bytes ->
                UploadStore.reportInFlight(original.id, bytes)
                progress()
            }, freshEmptySession = freshEmptySession, beforeFinish = beforeFinish).run()
        }
        item = item.copy(uploadedBytes = item.size, remoteId = receipt.remoteId, accountId = "drime:primary",
            accountEmail = "Drime Cloud", remoteName = item.name, remoteSize = item.size,
            remoteMimeType = item.mimeType, error = null)
        persist(item); progress()
        return item
    }
    companion object {
        // Choose once at admission; never recompute geometry on resume.
        // Existing provider contract accepts 64 MiB at and above 64 MiB.
        // Keep small files on 5 MiB; never resize a previously pinned session.
        // Candidate threshold based on measured control-plane amplification.
        fun preferredPartBytes(size: Long): Long = if (size >= 64L*1024*1024) 64L*1024*1024 else NativeDrimePolicy.PART_BYTES.toLong()
        const val MAX_NEW_BYTES = 10_000_000_000L
        const val VERIFIED_PILOT_BYTES = MAX_NEW_BYTES
        // The 10 GB ceiling passed the live provider and independent digest.
        // Existing sessions are never resized.
        fun eligible(item: QueueItem): Boolean = item.storageProvider == "auto" &&
            !item.drimeDirectV2 && item.drimeSha256.isNullOrBlank() && item.uploadedBytes == 0L &&
            !item.finalChunkUncertain && item.sessionUrl.isNullOrBlank() && item.nativeUploadKey.isNullOrBlank() &&
            item.accountId.isNullOrBlank() && item.remoteId.isNullOrBlank() &&
            item.size in 1L..minOf(MAX_NEW_BYTES, VERIFIED_PILOT_BYTES) &&
            NativeDrimePolicy.eligible(item.category, item.name, item.size, item.mimeType, item.folderKey, item.folderName)
    }
}


/** Process-only diagnostics. Fixed stages, bounded samples, no IDs, names,
 * signed URLs, credentials, disk writes or extra network requests.
 * A returned PUT means ETag and body digest accepted locally, not catalogued.
 * Control returned means a parsed response, not semantic success. */
internal class DrimeUploadTiming(private val nanoTime: () -> Long = System::nanoTime) {
    private data class Bucket(var count: Long = 0, var elapsedMs: Long = 0,
        var returnedBytes: Long = 0, val recent: ArrayDeque<Long> = ArrayDeque(),
        var elapsedUs: Long = 0, val recentUs: ArrayDeque<Long> = ArrayDeque())
    private val buckets = mutableMapOf<String, Bucket>()
    private val stages = setOf("original", "hash", "begin", "reconcile", "issue", "renew", "finish", "put",
        "queueRead", "queueDecode", "queueSelect", "queueStatus", "queueEncode", "queueCommit", "queueApply",
        "journalLoad", "journalSave", "pipelineFirstData", "pipelineFirstTail",
        "pipelineSecondData", "pipelineSecondTail", "pipelinePriorWait", "pipelineDispatchGap",
        "pipelineFirstNoHandoff", "pipelineSecondNoHandoff", "pipelineRollingData", "pipelineRollingTail", "pipelineRollingNoHandoff",
        "sidecarBusy", "sidecarRecover", "sidecarHash", "sidecarAttach", "sidecarEncode", "sidecarRpc")
    fun <T> measure(stage: String, bytes: Long = 0, block: () -> T): T {
        val start = nanoTime()
        var returned = false
        try {
            return block().also { returned = true }
        } finally {
            // Diagnostics cannot change the upload result.
            runCatching { record(stage, returned, if (returned) bytes else 0, (nanoTime() - start) / 1_000) }
        }
    }
    // For callback boundaries that cannot be expressed as a synchronous block.
    fun elapsed(stage: String, startNs: Long, returned: Boolean) {
        runCatching { record(stage, returned, 0, (nanoTime() - startNs) / 1_000) }
    }
    @Synchronized
    private fun record(stage: String, returned: Boolean, bytes: Long, us: Long) {
        if (stage !in stages || bytes < 0 || us < 0) return
        val ms = us / 1_000
        val bucket = buckets.getOrPut(stage + if (returned) "/returned" else "/failed") { Bucket() }
        bucket.count++
        bucket.elapsedMs += ms
        bucket.returnedBytes += bytes
        bucket.recent.addLast(ms)
        if (bucket.recent.size > 128) bucket.recent.removeFirst()
        if (stage.startsWith("queue") || stage.startsWith("journal") || stage.startsWith("pipeline") || stage.startsWith("sidecar")) {
            bucket.elapsedUs += us
            bucket.recentUs.addLast(us)
            if (bucket.recentUs.size > 128) bucket.recentUs.removeFirst()
        }
    }
    @Synchronized
    fun report(): String = buildString {
        appendLine("Drime Direct V2 — proceso actual; tiempos acumulados pueden solaparse.")
        appendLine("returned: respuesta recibida; PUT bytes reconocidos localmente; original bytes con recibo final.")
        appendLine("queue: cola compartida Drive/Drime/AUDIO, sin IDs ni contenido; tiempos dentro del monitor; apply no mide escritura a disco.")
        appendLine("journal: lectura validada y reemplazo durable del diario Direct V2; tiempos acumulados, sin datos de archivos.")
        appendLine("pipeline: data hasta primer handoff; tail desde handoff hasta retorno; segundo handoff puede ser Google; priorWait incluido en tail; dispatchGap entre grupos, no incluye finalización; noHandoff no confirma bytes.")
        appendLine("sidecar: hash completo, recuperación, encode y RPC dentro de attach; busy cuenta lock ocupado, no mide tiempo de espera ni tráfico.")
        for ((stage, bucket) in buckets.toSortedMap()) {
            val values = bucket.recent.sorted()
            fun p(q: Double): Long = values[(kotlin.math.ceil(values.size * q).toInt() - 1).coerceAtLeast(0)]
            val micros = bucket.recentUs.sorted()
            fun pu(q: Double): Long = micros[(kotlin.math.ceil(micros.size * q).toInt() - 1).coerceAtLeast(0)]
            if (micros.isNotEmpty()) {
                appendLine("$stage: n=${bucket.count}; totalUs=${bucket.elapsedUs}; recientes=${micros.size}; p50Us=${pu(0.5)}; p95Us=${pu(0.95)}")
            } else {
            appendLine("$stage: n=${bucket.count}; bytes=${bucket.returnedBytes}; totalMs=${bucket.elapsedMs}; recientes=${values.size}; p50Ms=${p(0.5)}; p95Ms=${p(0.95)}")
            }
        }
    }.trimEnd()
}
internal object NativeDrimeUploadTiming {
    private val timing = DrimeUploadTiming()
    fun <T> measure(stage: String, bytes: Long = 0, block: () -> T): T = timing.measure(stage, bytes, block)
    fun elapsed(stage: String, startNs: Long, returned: Boolean = true) = timing.elapsed(stage, startNs, returned)
    fun report(): String = timing.report()
}
