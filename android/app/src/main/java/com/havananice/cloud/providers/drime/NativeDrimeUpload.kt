package com.havananice.cloud

import android.content.Context
import kotlinx.coroutines.CancellationException
import okhttp3.OkHttpClient
import org.json.JSONObject

/** Native implementation of the already verified PWA journal protocol.
 * The sole UploadWorker owns scheduling and persists each acknowledged state.
 * A selected provider never silently falls back to a different storage.
 */
internal class NativeDrimeUpload(private val context: Context, private val client: OkHttpClient) {
    private val direct = NativeDrimeDirectUpload(context)
    private fun pending(): Nothing = throw java.io.IOException("Drime: subida pendiente de confirmación. Se reanudará automáticamente.")

    fun upload(original: QueueItem, cookie: String, persist: (QueueItem) -> Unit,
               progress: () -> Unit, stopped: () -> Boolean, capacityRecovery: Boolean = false,
               beforeFinish: () -> Unit = {}): QueueItem? {
        if (original.drimeDirectV2) return direct.upload(original, cookie, persist, progress, stopped, beforeFinish)
        val api = NativeDrimeApi(client, cookie)
        if (original.storageProvider == "auto") {
            // A new job enters only Direct V2. A legacy session is a separate
            // recovery path; an ambiguous local identity must never fall back.
            if (original.uploadedBytes != 0L || original.finalChunkUncertain ||
                !original.sessionUrl.isNullOrBlank() || !original.nativeUploadKey.isNullOrBlank() ||
                !original.accountId.isNullOrBlank() || !original.remoteId.isNullOrBlank() ||
                !original.drimeSha256.isNullOrBlank()) pending()
            if (!NativeDrimeDirectUpload.eligible(original)) return null
            if (api.directAdmission(original, capacityRecovery))
                return direct.upload(original, cookie, persist, progress, stopped, beforeFinish)
            return null
        }
        if (original.storageProvider != "drime") return null
        // Legacy recovery ONLY. Preserve its original hash and server journal.
        val source = NativeDrimeSource(context, original, stopped)
        val hash = original.drimeSha256 ?: pending()
        var item = original.copy(storageProvider = "drime", drimeSha256 = hash)
        // Persist the intent BEFORE the first potentially ambiguous remote operation.
        persist(item)
        val id = item.id
        val count = NativeDrimePolicy.parts(item.size)
        val key = JSONObject().put("id", id)
        fun active() { if (stopped()) throw CancellationException("Subida interrumpida.") }
        fun journal(reply: JSONObject): JSONObject {
            val j = reply.optJSONObject("journal") ?: pending()
            if (j.optString("id") != id || j.optInt("chunkSize") != NativeDrimePolicy.PART_BYTES ||
                j.optInt("nextPart") !in 1..(count + 1)) pending()
            return j
        }
        fun record(j: JSONObject) {
            val next = j.optInt("nextPart")
            val bytes = if (NativeDrimePolicy.allBytesAcknowledged(j.optString("stage"))) item.size
                else minOf(item.size, (next - 1L) * NativeDrimePolicy.PART_BYTES)
            if (bytes < item.uploadedBytes) pending()
            item = item.copy(uploadedBytes = bytes, error = null)
            persist(item)
            progress()
        }
        active()
        val begin = api.post("begin", JSONObject().put("id", id).put("name", item.name)
            .put("size", item.size).put("mime", item.mimeType).put("sha256", hash)
            .put("folderKey", item.folderKey ?: JSONObject.NULL).put("eventName", item.folderName), true)
        // A missing legacy journal is not permission to select another provider.
        var j = journal(begin)
        record(j)
        if (j.optString("stage") in setOf("small", "parts")) {
            NativeDrimePartPreparation { n ->
                val bytes = source.part(n)
                Pair(bytes, NativeDrimeSource.checksum(bytes))
            }.use { preparation ->
                for (n in j.optInt("nextPart")..count) {
                    active()
                    val (bytes, partHash) = preparation.take(n)
                    if (n < count) preparation.prefetch(n + 1)
                    // On an ambiguous write, read the journal. Never resend blindly.
                    val result = try { api.part(id, n, partHash, bytes) }
                    catch (e: UploadLoginRequired) { throw e }
                    catch (e: Exception) { active(); api.post("status", key) }
                    j = journal(result)
                    if (j.optInt("nextPart") != n + 1 && !(n == count &&
                            NativeDrimePolicy.allBytesAcknowledged(j.optString("stage")))) pending()
                    record(j)
                }
            }
        }
        if (j.optString("stage") != "catalogued") {
            active()
            if (j.optString("stage") !in setOf("parts", "bytes_complete", "registering", "remote_saved", "verified")) pending()
            if (j.optString("stage") == "parts" && j.optInt("nextPart") != count + 1) pending()
            val finish = JSONObject().put("id", id)
            NativeDrimeThumbnail.create(context, item)?.let { finish.put("thumbnail", it) }
            j = journal(try { api.post("finish", finish) }
                catch (e: UploadLoginRequired) { throw e }
                catch (e: Exception) { active(); api.post("status", key) })
        }
        if (j.optString("stage") != "catalogued") pending()
        val receipt = j.optJSONObject("item") ?: pending()
        val remoteId = receipt.optString("remoteId")
        if (!NativeDrimePolicy.validReceipt(receipt.optString("key"), receipt.optString("storageProvider"),
                receipt.optString("accountId"), id, receipt.optLong("size", -1), item.size,
                receipt.optString("sha256Checksum"), hash, remoteId)) pending()
        item = item.copy(uploadedBytes = item.size, remoteId = remoteId, accountId = "drime:primary",
            accountEmail = "Drime Cloud", remoteName = item.name, remoteSize = item.size,
            remoteMimeType = item.mimeType, error = null)
        persist(item)
        progress()
        return item
    }
}
