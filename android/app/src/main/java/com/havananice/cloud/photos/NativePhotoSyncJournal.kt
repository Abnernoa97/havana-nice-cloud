package com.havananice.cloud

import android.content.Context
import org.json.JSONObject
import java.util.UUID

/** Durable run ledger. Pending copies are catalog identities minus verified
 * native receipts; never persist a cursor that could skip an uncommitted file.
 * All calls are serialized by NativePhotoMessages. No downloads are scheduled.
 */
internal object NativePhotoSyncJournal {
    data class Run(val id: String, val etag: String, val sha: String, val owner: String, val state: String) {
        init {
            require(id.isNotBlank() && owner.isNotBlank())
            require(etag.startsWith("\"hn-catalog-") && etag.length <= 256)
            require(NativeOfflineFiles.validDigest(sha))
            require(state in setOf("running", "paused", "partial", "complete", "superseded"))
        }
        fun status(catalog: NativePhotoStore.PhotoCatalog?, currentOwner: String): String =
            if (catalog == null || catalog.etag != etag || catalog.sha != sha) "superseded"
            else if (state == "running" && owner != currentOwner) "interrupted" else state
        fun json() = JSONObject().put("runId", id).put("etag", etag).put("sha", sha)
            .put("owner", owner).put("state", state)
    }
    private fun prefs(context: Context) = context.getSharedPreferences("hn_native_photo_sync_run_v1", Context.MODE_PRIVATE)
    fun read(context: Context): Run? = prefs(context).getString("run", null)?.let {
        val value = JSONObject(it)
        Run(value.getString("runId"), value.getString("etag"), value.getString("sha"),
            value.getString("owner"), value.getString("state"))
    }
    private fun commit(context: Context, run: Run): Run {
        check(prefs(context).edit().putString("run", run.json().toString()).commit())
        return run
    }
    fun start(context: Context, catalog: NativePhotoStore.PhotoCatalog, owner: String): Pair<Run, Boolean> {
        // A corrupt journal is not proof of completed media. A fresh explicit
        // run may safely rebuild the ledger from catalog and receipts.
        val previous = runCatching { read(context) }.getOrNull()
        val resumed = previous != null && previous.etag == catalog.etag && previous.sha == catalog.sha &&
            previous.state in setOf("running", "paused", "partial")
        // An explicit new start supersedes a lost ACK or interrupted run.
        // The existing foreground coordinator still serializes actual downloads.
        return commit(context, Run(UUID.randomUUID().toString(), catalog.etag, catalog.sha, owner, "running")) to resumed
    }
    fun finish(context: Context, id: String, owner: String, state: String, catalog: NativePhotoStore.PhotoCatalog?): Run {
        require(state in setOf("paused", "partial", "complete", "superseded"))
        val prior = checkNotNull(read(context))
        check(prior.id == id && prior.owner == owner && prior.state == "running")
        val finalState = if (catalog == null || catalog.etag != prior.etag || catalog.sha != prior.sha) "superseded" else state
        return commit(context, prior.copy(state = finalState))
    }
    fun clear(context: Context) {
        check(prefs(context).edit().remove("run").commit())
        NativePhotoQualityRetry.clear(context)
    }
}
