package com.havananice.cloud

import android.util.Base64
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.util.concurrent.Executors

/** Origin- and main-frame-scoped, asynchronous pilot. No arbitrary file or URL access. */
internal class NativePhotoMessages(private val activity: MainActivity) {
    private var busy = false
    @Volatile private var generation = 0L
    @Volatile private var closed = false
    @Volatile private var blocked = false
    private var clearing = false
    @Volatile private var repairsPaused = false

    fun attach(view: WebView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        WebViewCompat.addWebMessageListener(view, "HavanaNativePhotos", setOf(AppConfig.BASE_URL)) {
            _, message, sourceOrigin, isMainFrame, reply ->
            if (closed || !isMainFrame || !NativeUrlPolicy.isCloudOrigin(sourceOrigin.toString()) ||
                !activity.isTrustedNativePage()) return@addWebMessageListener
            val raw = runCatching { message.data }.getOrNull() ?: return@addWebMessageListener
            if (raw.length > MAX_WIRE) return@addWebMessageListener
            val request = runCatching { JSONObject(raw) }.getOrNull() ?: return@addWebMessageListener
            val id = request.optString("id").takeIf { it.length in 1..80 } ?: return@addWebMessageListener
            val op = request.optString("op")
            fun respond(result: JSONObject) {
                if (!closed && activity.isTrustedNativePage()) {
                    runCatching { reply.postMessage(result.put("id", id).toString()) }
                }
            }
            if (op == "photo-sync-start" || op == "photo-sync-missing") {
                // Explicit sync may reopen a completed clear barrier, but only
                // after fresh server authorization and never while clearing.
                if (clearing || busy || (blocked && op != "photo-sync-start")) {
                    respond(JSONObject().put("ok",false).put("busy",busy && !clearing))
                    return@addWebMessageListener
                }
                busy = true
                val epoch = generation
                executor.execute {
                    val result = runCatching {
                        check(!closed && generation == epoch)
                        val store = NativePhotoStore.get(activity)
                        if (op == "photo-sync-start") {
                            val network = NativeOfflineNetwork(activity)
                            val cookie = network.sessionCookie() ?: error("session_missing")
                            val connection = network.connectionIdentity() ?: error("network_unavailable")
                            network.client(15,false).newCall(network.request(AppConfig.BASE_URL+"/api/auth/status",cookie).build())
                                .execute().use { response ->
                                    check(response.code == 200)
                                    val body = response.body ?: error("auth_missing")
                                    val data = body.byteStream().use { input ->
                                        val out = java.io.ByteArrayOutputStream()
                                        val buffer = ByteArray(1024)
                                        while (true) {
                                            val n = input.read(buffer)
                                            if (n < 0) break
                                            check(n > 0 && out.size()+n <= 8192)
                                            out.write(buffer,0,n)
                                        }
                                        out.toString("UTF-8")
                                    }
                                    check(JSONObject(data).optBoolean("authenticated"))
                                }
                            check(generation == epoch && !closed &&
                                network.connectionIdentity() == connection && network.sessionCookie() == cookie)
                            store.setRepairsEnabled(request.optBoolean("autoWifi",false))
                            val usage = store.photoUsage()
                            JSONObject().put("ok",true).put("quota",usage.quota)
                                .put("used",usage.used).put("reserved",usage.reserved)
                        } else {
                            check(!blocked)
                            val candidates = request.getJSONArray("items")
                            check(candidates.length() in 1..32)
                            val missing = org.json.JSONArray()
                            for (index in 0 until candidates.length()) {
                                val row = candidates.getJSONObject(index)
                                val identity = NativePhotoIdentity(row.optString("accountId"),row.optString("key"),
                                    row.optString("revision"),row.optString("kind"))
                                val bytes = row.optLong("bytes",-1)
                                check(identity.valid() && bytes in 1L..NativePhotoFiles.MAX_BRIDGE_BYTES)
                                if (store.needsRepair(identity,bytes)) missing.put(index)
                            }
                            JSONObject().put("ok",true).put("items",missing)
                        }
                    }.getOrElse { JSONObject().put("ok",false) }
                    activity.runOnUiThread {
                        busy = false
                        if (generation == epoch && !closed && !clearing && activity.isTrustedNativePage()) {
                            if (op == "photo-sync-start" && result.optBoolean("ok")) {
                                blocked = false
                                repairsPaused = !request.optBoolean("autoWifi",false)
                            }
                            respond(result)
                        }
                    }
                }
                return@addWebMessageListener
            }
            if (op in setOf("original-download","original-read","original-configure","original-status","original-cancel","original-list","original-play")) {
                if (blocked || busy) {
                    respond(JSONObject().put("ok", false)); return@addWebMessageListener
                }
                busy = true
                val epoch = generation
                executor.execute {
                    val result = runCatching {
                        check(!closed && !blocked && generation == epoch)
                        val originals = NativePhotoStore.get(activity).originals
                        when (op) {
                            "original-download" -> {
                                val selection = request.optJSONObject("selection")?.toString()
                                    ?: error("selection_missing")
                                val job = NativeOriginalScheduler.enqueue(activity,selection)
                                if (job == null) JSONObject().put("ok",false)
                                else JSONObject().put("ok",true).put("job",job)
                            }
                            "original-list" -> {
                                val kind = NativeOriginalSelection.kind(request.optString("kind")) ?: error("kind_invalid")
                                val session = NativeOfflineNetwork(activity).sessionCookie() ?: error("session_missing")
                                val binding = NativeOriginalSelection.fingerprint(session)
                                val items = org.json.JSONArray()
                                for (item in originals.saved(kind,binding)) {
                                    items.put(JSONObject().put("id",item.id).put("name",item.name)
                                        .put("bytes",item.bytes).put("expires",item.expires))
                                }
                                JSONObject().put("ok",true).put("items",items)
                            }
                            "original-play" -> {
                                val token = NativeOriginalPlayback.authorize(activity,request.optString("copy"))
                                if (token == null) JSONObject().put("ok",false)
                                else JSONObject().put("ok",true).put("playToken",token)
                            }
                            "original-status" -> {
                                val job = request.optString("job").takeIf { it.isNotBlank() }
                                val (id,state) = NativeOriginalScheduler.status(activity,job)
                                JSONObject().put("ok",true).put("job",id ?: JSONObject.NULL).put("state",state)
                            }
                            "original-cancel" -> {
                                NativeOriginalScheduler.cancel(activity)
                                JSONObject().put("ok",true)
                            }
                            else -> {
                                val kind = NativeOriginalSelection.kind(request.optString("kind"))
                                    ?: error("kind_invalid")
                                if (op == "original-configure") originals.configure(kind,
                                    request.optLong("quota",-1),request.optInt("hours",-1))
                                originals.pruneExpired()
                                val usage = originals.usage(kind)
                                JSONObject().put("ok",true).put("quota",usage.quota).put("used",usage.used)
                                    .put("reserved",usage.reserved).put("hours",usage.hours)
                            }
                        }
                    }.getOrElse { JSONObject().put("ok",false) }
                    activity.runOnUiThread {
                        busy = false
                        if (epoch == generation && !blocked && !closed && activity.isTrustedNativePage()) {
                            if (op == "original-play" && result.optBoolean("ok")) {
                                val token = result.optString("playToken")
                                val launched = runCatching {
                                    activity.startActivity(android.content.Intent(activity,NativeVideoActivity::class.java)
                                        .putExtra(NativeVideoActivity.EXTRA_ORIGINAL_GRANT,token))
                                    true
                                }.getOrDefault(false)
                                respond(JSONObject().put("ok",launched))
                            } else respond(result)
                        }
                    }
                }
                return@addWebMessageListener
            }
            if (op == "quota-read" || op == "quota-set") {
                if (blocked || busy) {
                    respond(JSONObject().put("ok", false).put("busy", busy && !blocked))
                    return@addWebMessageListener
                }
                busy = true
                val epoch = generation
                executor.execute {
                    val result = runCatching {
                        check(!closed && !blocked && generation == epoch)
                        val store = NativePhotoStore.get(activity)
                        if (op == "quota-set") store.setPhotoQuota(request.optLong("quota", -1))
                        val usage = store.photoUsage()
                        JSONObject().put("ok", true).put("quota", usage.quota)
                            .put("used", usage.used).put("reserved", usage.reserved)
                    }.getOrElse { JSONObject().put("ok", false) }
                    activity.runOnUiThread {
                        busy = false
                        if (epoch == generation && !blocked) respond(result)
                    }
                }
                return@addWebMessageListener
            }
            if (op == "repair-setting") {
                val enabled = request.optBoolean("enabled", false)
                repairsPaused = !enabled
                executor.execute {
                    val ok = runCatching {
                        NativePhotoStore.get(activity).setRepairsEnabled(enabled)
                        if (!enabled) NativePhotoRepairScheduler.cancel(activity)
                        true
                    }.getOrDefault(false)
                    activity.runOnUiThread { respond(JSONObject().put("ok",ok)) }
                }
                return@addWebMessageListener
            }
            if (op == "clear") {
                if (clearing) { respond(JSONObject().put("ok", false)); return@addWebMessageListener }
                clearing = true
                // Barrier: prior IO finishes first, later reads/imports are denied.
                blocked = true
                generation++
                executor.execute {
                    val ok = runCatching {
                        val store = NativePhotoStore.get(activity)
                        NativeOriginalScheduler.cancel(activity)
                        val originalsCleared = store.originals.revokeAll()
                        val cleared = store.clearPilot()
                        NativePhotoRepairScheduler.cancel(activity)
                        cleared && originalsCleared
                    }.getOrDefault(false)
                    activity.runOnUiThread { clearing = false; respond(JSONObject().put("ok", ok)) }
                }
                return@addWebMessageListener
            }
            if (busy || blocked || op !in setOf("read", "import", "repair") ||
                (op == "repair" && repairsPaused)) {
                respond(JSONObject().put("ok", false).put("busy",busy && !blocked))
                return@addWebMessageListener
            }
            val identity = NativePhotoIdentity(request.optString("accountId"), request.optString("key"),
                request.optString("revision"), request.optString("kind"))
            val bytes = request.optLong("bytes", -1)
            if (!identity.valid() || bytes !in 1L..NativePhotoFiles.MAX_BRIDGE_BYTES) {
                respond(JSONObject().put("ok", false))
                return@addWebMessageListener
            }
            busy = true
            val epoch = generation
            executor.execute {
                val result = runCatching {
                    check(!closed && !blocked && generation == epoch)
                    val store = NativePhotoStore.get(activity)
                    if (op == "read") {
                        val copy = store.readPilot(identity, bytes)
                        if (copy == null) JSONObject().put("ok", false)
                        else JSONObject().put("ok", true).put("mime", copy.first)
                            .put("data", Base64.encodeToString(copy.second, Base64.NO_WRAP))
                    } else if (op == "repair") {
                        check(!repairsPaused)
                        val queued = store.queueRepair(identity,bytes)
                        if (queued > 0) NativePhotoRepairScheduler.enqueue(activity,first = queued == 2)
                        JSONObject().put("ok",queued > 0)
                    } else {
                        val mime = request.optString("mime")
                        val sha = request.optString("sha")
                        val data = Base64.decode(request.optString("data"), Base64.NO_WRAP)
                        val ok = data.size.toLong() == bytes &&
                            ByteArrayInputStream(data).use { store.importVerified(identity, mime, bytes, sha, it) }
                        JSONObject().put("ok", ok)
                    }
                }.getOrElse { JSONObject().put("ok", false) }
                activity.runOnUiThread {
                    busy = false
                    if (epoch == generation && !blocked) respond(result)
                }
            }
        }
    }

    fun ensureRepairs() {
        executor.execute {
            runCatching { NativePhotoRepairScheduler.ensureRunning(activity) }
            runCatching {
                if (activity.getDatabasePath(NativePhotoStore.DB_NAME).exists())
                    NativePhotoStore.get(activity).originals.pruneExpired()
                NativeOriginalMaintenance.ensure(activity)
            }
        }
    }

    fun invalidatePage() { generation++ }
    fun close() {
        closed = true
        generation++
    }

    companion object {
        // Serialize old and replacement WebViews so clear cannot race old IO.
        private val executor = Executors.newSingleThreadExecutor()
        // Keep each bridge message bounded to avoid large base64 copies in WebView.
        private const val MAX_WIRE = 1_400_000
    }
}
