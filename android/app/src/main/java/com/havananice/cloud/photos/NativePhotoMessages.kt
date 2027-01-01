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
    @Volatile private var accessGeneration = 0L
    private var accessBusy = false
    @Volatile private var accessDenied = false
    // Only a confirmed explicit release permits the same device to obtain
    // a fresh proof after copies were removed. Logout does not.
    @Volatile private var deviceReadmissionAllowed = false
    private val journalOwner = java.util.UUID.randomUUID().toString()
    private var credentialBusy = false
    @Volatile private var credentialGeneration = 0L
    @Volatile private var generation = 0L
    @Volatile private var closed = false
    @Volatile private var blocked = false
    private var clearing = false
    private var releaseToken: String? = null
    // Clear remains a barrier for the photo pilot. Only an authenticated new
    // video sync can reopen the original transfer/playback route.
    @Volatile private var videoRecovered = false
    @Volatile private var clearSucceeded = false
    @Volatile private var repairsPaused = false
    private data class CatalogTransfer(val epoch: Long, val etag: String, val sha: String,
        val expected: Int, val parts: MutableList<ByteArray> = mutableListOf())
    @Volatile private var catalogTransfer: CatalogTransfer? = null
    private var photoTransfer: NativePhotoChunkTransfer? = null
    private val thumbnailRetention=NativeThumbnailRetention()
    // Reuse only a still-current, credential-bound native catalog projection.
    private var galleryVideoLibrary:NativeOfflineLibrary?=null
    private data class PhotoRead(val token: String, val mime: String, val bytes: Long,
        val stream: java.io.InputStream, var offset: Long = 0)
    private var photoRead: PhotoRead? = null
    private fun closePhotoSessions() {
        photoTransfer?.abort(); photoTransfer = null
        runCatching { photoRead?.stream?.close() }; photoRead = null
    }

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
            if(op=="catalog-read-batch"){
                if(!NativePhotoQueueFeature.ENABLED||blocked||clearing||accessDenied||busy){
                    respond(JSONObject().put("ok",false).put("busy",busy&&!blocked&&!clearing&&!accessDenied))
                    return@addWebMessageListener
                }
                busy=true
                val readEpoch=generation
                val grantEpoch=accessGeneration
                val credentialEpoch=credentialGeneration
                val binary=request.optBoolean("binaryCatalog",false)&&
                    WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)
                fun current()=!closed&&!blocked&&!accessDenied&&generation==readEpoch&&
                    accessGeneration==grantEpoch&&credentialGeneration==credentialEpoch
                executor.execute{
                    var frame:ByteArray?=null
                    val result=runCatching {
                        check(current())
                        val proof=NativeOfflineAccess.nativeReaderProof(activity)
                        if(proof==null)JSONObject().put("ok",false).put("state","legacy")
                        else {
                            val store=NativePhotoStore.get(activity)
                            val catalog=checkNotNull(store.photoCatalog())
                            check(proof.grant.allows(catalog,null)&&catalog.etag==request.getString("etag")&&
                                catalog.sha==request.getString("sha"))
                            val start=request.getInt("part")
                            val count=request.getInt("count")
                            val bytes=checkNotNull(store.photoCatalogBatch(catalog,start,count))
                            check(bytes.size in count..(count*65536)&&current()&&NativeOfflineAccess.nativeReaderProof(activity)==proof)
                            val metadata=JSONObject().put("ok",true).put("state","catalog-batch").put("etag",catalog.etag)
                                .put("sha",catalog.sha).put("part",start).put("count",count).put("bytes",bytes.size)
                            if(binary){
                                val header=metadata.put("id",id).toString().toByteArray(Charsets.UTF_8)
                                check(header.size in 1..1024)
                                frame=ByteArray(2+header.size+bytes.size).also{
                                    it[0]=(header.size ushr 8).toByte();it[1]=header.size.toByte()
                                    header.copyInto(it,2);bytes.copyInto(it,2+header.size)
                                }
                            }else metadata.put("data",Base64.encodeToString(bytes,Base64.NO_WRAP))
                            metadata
                        }
                    }.getOrElse{JSONObject().put("ok",false)}
                    activity.runOnUiThread{
                        busy=false
                        if(current()&&!clearing&&activity.isTrustedNativePage()){
                            val body=frame
                            if(body!=null&&result.optBoolean("ok")){
                                catalogBatchReads.incrementAndGet()
                                runCatching{reply.postMessage(body)}.onFailure{respond(JSONObject().put("ok",false))}
                            }else{
                                if(result.optBoolean("ok"))catalogBatchReads.incrementAndGet()
                                respond(result)
                            }
                        }
                    }
                }
                return@addWebMessageListener
            }
            if (op == "photo-small-fast") {
                // Independent, bounded read-only lane: never acquire the shared
                // streaming/catalog busy flag, never close a photo session.
                if (!NativePhotoQueueFeature.ENABLED || blocked || clearing || accessDenied) {
                    respond(JSONObject().put("ok",false).put("state","fallback"));return@addWebMessageListener
                }
                val readEpoch=generation
                val grantEpoch=accessGeneration
                val credentialEpoch=credentialGeneration
                fun current()=!closed&&!blocked&&!accessDenied&&generation==readEpoch&&
                    accessGeneration==grantEpoch&&credentialGeneration==credentialEpoch
                val binaryRequested=request.optString("kind")=="thumbnail"&&request.optBoolean("binaryThumbnail",false)&&
                    WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)
                val queuedAt=android.os.SystemClock.elapsedRealtimeNanos()
                try {
                    thumbnailExecutor.execute {
                        val started=android.os.SystemClock.elapsedRealtimeNanos()
                        var frame:ByteArray?=null
                        val result=runCatching {
                            check(current())
                            val proof=checkNotNull(NativeOfflineAccess.nativeReaderProof(activity))
                            val admitted=android.os.SystemClock.elapsedRealtimeNanos()
                            val kind=request.optString("kind")
                            check(kind=="thumbnail"||kind=="preview")
                            val identity=NativePhotoIdentity(request.optString("accountId"),request.optString("key"),
                                request.optString("revision"),kind)
                            val read=NativePhotoStore.get(activity).readSmallPhoto(identity)
                            val readAt=android.os.SystemClock.elapsedRealtimeNanos()
                            val response=JSONObject().put("ok",true).put("state",read.state)
                            read.data?.let { bytes ->
                                response.put("mime",read.mime).put("bytes",bytes.size)
                                if(!binaryRequested)response.put("data",Base64.encodeToString(bytes,Base64.NO_WRAP))
                            }
                            val recheckAt=android.os.SystemClock.elapsedRealtimeNanos()
                            check(current()&&NativeOfflineAccess.nativeReaderProof(activity)==proof)
                            val verifiedAt=android.os.SystemClock.elapsedRealtimeNanos()
                            if(request.optBoolean("readTiming",false)){
                                response.put("queueMs",(started-queuedAt)/1_000_000.0)
                                    .put("proofMs",((admitted-started)+(verifiedAt-recheckAt))/1_000_000.0)
                                    .put("readMs",(readAt-admitted)/1_000_000.0)
                            }
                            if(binaryRequested&&read.data!=null){
                                val bytes=read.data
                                check(read.state=="hit"&&bytes.size in 1..131072)
                                val header=response.put("inline",true).put("id",id).toString().toByteArray(Charsets.UTF_8)
                                check(header.size in 1..512)
                                frame=ByteArray(2+header.size+bytes.size).also{
                                    it[0]=(header.size ushr 8).toByte();it[1]=header.size.toByte()
                                    header.copyInto(it,2);bytes.copyInto(it,2+header.size)
                                }
                            }
                            response
                        }.getOrElse{JSONObject().put("ok",false).put("state","fallback")}
                        activity.runOnUiThread {
                            if(current()&&!clearing){
                                if(request.optString("kind")=="thumbnail"&&result.optString("state")=="hit"){
                                    fastThumbnailHits.incrementAndGet()
                                    if(request.optBoolean("speculative",false))fastSpeculativeThumbnailHits.incrementAndGet()
                                }
                                val body=frame
                                if(body!=null&&result.optBoolean("ok")){
                                    runCatching{reply.postMessage(body)}.onSuccess{fastBinaryThumbnailHits.incrementAndGet()}
                                        .onFailure{respond(JSONObject().put("ok",false).put("state","fallback"))}
                                }else respond(result)
                            }
                        }
                    }
                }catch(_:java.util.concurrent.RejectedExecutionException){
                    respond(JSONObject().put("ok",false).put("state","fallback"))
                }
                return@addWebMessageListener
            }
            if (op == "original-play-local") {
                // Exact native catalog selection; no URL, path, cookie or HTTP.
                if (!NativePhotoQueueFeature.ENABLED || blocked || clearing || accessDenied) {
                    respond(JSONObject().put("ok",false).put("state","denied"));return@addWebMessageListener
                }
                if (busy || accessBusy || credentialBusy) {
                    respond(JSONObject().put("ok",false).put("busy",true));return@addWebMessageListener
                }
                busy=true
                val epoch=generation
                val grantEpoch=accessGeneration
                val credentialEpoch=credentialGeneration
                fun current()=!closed&&!blocked&&!accessDenied&&generation==epoch&&
                    accessGeneration==grantEpoch&&credentialGeneration==credentialEpoch
                executor.execute {
                    var token:String?=null
                    val result=runCatching {
                        check(current())
                        val selection=checkNotNull(request.optJSONObject("selection"))
                        val media=checkNotNull(NativeOriginalSelection.parseSelection(selection.toString()))
                        check(media.kind==NativeOfflineFiles.Kind.VIDEO)
                        val proof=NativeOfflineAccess.nativeReaderProof(activity)
                        if(proof==null) {
                            check(current())
                            JSONObject().put("ok",false).put("state","miss")
                        } else {
                            val library=galleryVideoLibrary?.takeIf{it.deviceOwned()&&it.current()}
                                ?:checkNotNull(NativeOfflineLibrary.open(activity)).also{galleryVideoLibrary=it}
                            check(library.deviceOwned()&&library.current()&&current())
                            token=NativeOriginalPlayback.authorizeOfflineVideo(activity,library,media.storageId())
                            check(library.current()&&current())
                            JSONObject().put("ok",token!=null).put("state",if(token==null)"miss" else "ready")
                        }
                    }.getOrElse{JSONObject().put("ok",false).put("state","denied")}
                    activity.runOnUiThread {
                        busy=false
                        val grant=token
                        if(current()&&!clearing&&activity.isTrustedNativePage()) {
                            if(grant!=null&&result.optBoolean("ok")&&galleryVideoLibrary?.current()==true) {
                                val launched=runCatching {
                                    activity.startActivity(android.content.Intent(activity,NativeVideoActivity::class.java)
                                        .putExtra(NativeVideoActivity.EXTRA_ORIGINAL_GRANT,grant))
                                    true
                                }.getOrDefault(false)
                                if(!launched)NativeOriginalPlayback.discard(grant)
                                respond(JSONObject().put("ok",launched).put("state",if(launched)"opened" else "denied"))
                            } else {
                                if(grant!=null)NativeOriginalPlayback.discard(grant)
                                respond(if(grant!=null)JSONObject().put("ok",false).put("state","denied") else result)
                            }
                        } else if(grant!=null)NativeOriginalPlayback.discard(grant)
                    }
                }
                return@addWebMessageListener
            }
            if(op in setOf("original-device-sync","original-device-status","original-device-pause")) {
                if(!NativePhotoQueueFeature.ENABLED||blocked||clearing||accessDenied) {
                    respond(JSONObject().put("ok",false));return@addWebMessageListener
                }
                if(busy||accessBusy||credentialBusy) {
                    respond(JSONObject().put("ok",false).put("busy",true));return@addWebMessageListener
                }
                busy=true
                val epoch=generation
                val grantEpoch=accessGeneration
                val credentialEpoch=credentialGeneration
                fun current()=!closed&&!blocked&&!accessDenied&&generation==epoch&&
                    accessGeneration==grantEpoch&&credentialGeneration==credentialEpoch
                executor.execute {
                    val result=runCatching {
                        check(current())
                        when(op){
                            "original-device-sync"-> {
                                val job=NativeOriginalScheduler.enqueueDeviceSync(activity)
                                JSONObject().put("ok",job!=null).put("job",job?:JSONObject.NULL)
                            }
                            "original-device-pause"-> JSONObject().put("ok",
                                NativeOriginalScheduler.pauseDeviceSync(activity,request.getString("job")))
                            else -> {
                                val status=NativeOriginalScheduler.deviceStatus(activity,request.optString("job").takeIf{it.isNotBlank()})
                                JSONObject().put("ok",true).put("job",status.id?:JSONObject.NULL).put("state",status.state)
                                    .put("ready",status.ready).put("total",status.total).put("skipped",status.skipped)
                            }
                        }
                    }.getOrElse{JSONObject().put("ok",false)}
                    activity.runOnUiThread {
                        busy=false
                        if(current()&&!clearing)respond(result)
                    }
                }
                return@addWebMessageListener
            }
            if (op in setOf("original-download","original-read","original-configure","original-status","original-cancel","original-list","original-play","original-inspect","original-sync","original-sync-pause")) {
                val videoOp=op=="original-sync" || op=="original-sync-pause" ||
                    op=="original-status" || (op=="original-play" && request.optJSONObject("selection")?.optString("kind")=="video")
                val recover=blocked && clearSucceeded && !clearing && op=="original-sync"
                val allowed= !blocked || (videoOp && videoRecovered) || recover
                if (!allowed || clearing || busy) {
                    respond(JSONObject().put("ok", false).put("busy",busy && allowed && !clearing)); return@addWebMessageListener
                }
                busy = true
                val epoch = generation
                executor.execute {
                    val result = runCatching {
                        check(!closed && generation == epoch && (!blocked || (videoOp && videoRecovered) || recover))
                        if(recover) {
                            val network=NativeOfflineNetwork(activity)
                            val cookie=network.sessionCookie() ?: error("session_missing")
                            val connection=network.connectionIdentity() ?: error("network_unavailable")
                            val binding=NativeOriginalSelection.fingerprint(cookie)
                            // Complete fresh catalog proves the current session;
                            // a cached WebView response is never sufficient.
                            NativeOriginalAuthorization(network,true) {
                                !closed && generation==epoch && network.connectionIdentity()==connection &&
                                    network.sessionCookie()==cookie
                            }.catalog(NativeOfflineFiles.Kind.VIDEO,binding)
                            check(!closed && generation==epoch && network.connectionIdentity()==connection &&
                                network.sessionCookie()==cookie)
                        }
                        val originals = NativePhotoStore.get(activity).originals
                        when (op) {
                            "original-sync" -> {
                                val job=NativeOriginalScheduler.enqueueSync(activity)
                                if(job==null) JSONObject().put("ok",false)
                                else JSONObject().put("ok",true).put("job",job)
                            }
                            "original-download" -> {
                                val selection = request.optJSONObject("selection")?.toString()
                                    ?: error("selection_missing")
                                val job = NativeOriginalScheduler.enqueue(activity,selection)
                                if (job == null) JSONObject().put("ok",false)
                                else JSONObject().put("ok",true).put("job",job)
                            }
                            "original-inspect" -> {
                                val session = NativeOfflineNetwork(activity).sessionCookie() ?: error("session_missing")
                                val binding = NativeOriginalSelection.fingerprint(session)
                                val rows = request.getJSONArray("selections")
                                check(rows.length() in 1..20)
                                val items = org.json.JSONArray()
                                for (index in 0 until rows.length()) {
                                    val media = NativeOriginalSelection.parseSelection(rows.getJSONObject(index).toString())
                                    if (media == null) items.put(JSONObject().put("id","").put("state","unsupported"))
                                    else items.put(JSONObject().put("id",media.storageId())
                                        .put("state",originals.inspect(media,binding)))
                                }
                                check(NativeOfflineNetwork(activity).sessionCookie() == session)
                                JSONObject().put("ok",true).put("items",items)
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
                                val selection=request.optJSONObject("selection")
                                val copyId=if(selection!=null) {
                                    val media=NativeOriginalSelection.parseSelection(selection.toString())
                                    check(media?.kind==NativeOfflineFiles.Kind.VIDEO)
                                    checkNotNull(media).storageId()
                                } else request.optString("copy")
                                val token = NativeOriginalPlayback.authorize(activity,copyId)
                                if (token == null) JSONObject().put("ok",false)
                                else JSONObject().put("ok",true).put("playToken",token)
                            }
                            "original-status" -> {
                                val job = request.optString("job").takeIf { it.isNotBlank() }
                                val status = NativeOriginalScheduler.status(activity,job)
                                JSONObject().put("ok",true).put("job",status.id ?: JSONObject.NULL).put("state",status.state)
                                    .put("ready",status.ready).put("total",status.total).put("skipped",status.skipped)
                            }
                            "original-sync-pause" -> {
                                JSONObject().put("ok",NativeOriginalScheduler.pauseSync(activity,request.getString("job")))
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
                                    .put("reserved",usage.reserved).put("hours",usage.hours).put("inventoryVersion",2)
                                    .put("permanent",NativePhotoQueueFeature.ENABLED)
                            }
                        }
                    }.getOrElse { JSONObject().put("ok",false) }
                    activity.runOnUiThread {
                        busy = false
                        if (epoch == generation && !clearing && !closed && activity.isTrustedNativePage() &&
                            (!blocked || (videoOp && videoRecovered) || recover)) {
                            if(recover && result.optBoolean("ok")) videoRecovered=true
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
            if (op in setOf("credential-read", "credential-write", "credential-revoke")) {
                if(op!="credential-read") { credentialGeneration++; NativePhotoQueueController.cancelAll() }
                if(op=="credential-revoke")deviceReadmissionAllowed=false
                // Independent of photo opt-in and clear barriers; never expose
                // credential methods on the legacy all-frame JavascriptInterface.
                if (credentialBusy) {
                    respond(JSONObject().put("ok", false).put("busy", true)); return@addWebMessageListener
                }
                credentialBusy = true
                val epoch = generation
                executor.execute {
                    val result = runCatching {
                        check(!closed && generation == epoch)
                        when (op) {
                            "credential-write" -> NativeDeviceCredential.save(activity, request.getString("token"))
                            "credential-revoke" -> NativeDeviceCredential.revoke(activity)
                        }
                        if (op == "credential-read") {
                            val state = NativeDeviceCredential.read(activity)
                            JSONObject().put("ok", true).put("initialized", state.initialized)
                                .put("credential", state.token ?: JSONObject.NULL)
                        } else JSONObject().put("ok", true)
                    }.getOrElse { JSONObject().put("ok", false) }
                    activity.runOnUiThread {
                        credentialBusy = false
                        if (epoch == generation && !closed) respond(result)
                    }
                }
                return@addWebMessageListener
            }
            if (op in setOf("photo-device-start","photo-device-status","photo-device-pause")) {
                if (!NativePhotoQueueFeature.ENABLED || blocked || clearing ||
                    (accessDenied && !deviceReadmissionAllowed)) {
                    respond(JSONObject().put("ok",false));return@addWebMessageListener
                }
                // Ticket ownership follows the encrypted native credential,
                // not this page. Poll or pause never authenticates to a server.
                val witness=NativeDeviceCredential.recordWitness(activity)
                if(witness==null) {
                    respond(JSONObject().put("ok",false));return@addWebMessageListener
                }
                val ticket=request.optString("runId")
                val existing=NativePhotoQueueController.deviceTicketFor(witness)
                if(op=="photo-device-status" || op=="photo-device-pause") {
                    if(existing==null||existing!=ticket) {
                        respond(JSONObject().put("ok",false));return@addWebMessageListener
                    }
                    if(op=="photo-device-pause") {
                        respond(JSONObject().put("ok",NativePhotoQueueController.pauseDevice(ticket)))
                    } else {
                        if(deviceReadmissionAllowed&&NativeOfflineAccess.nativeReaderProof(activity)?.credentialWitness==witness){
                            accessDenied=false;deviceReadmissionAllowed=false
                        }
                        respond(NativePhotoQueueController.deviceStatus(ticket)?:JSONObject().put("ok",false))
                    }
                    return@addWebMessageListener
                }
                if(busy||accessBusy||credentialBusy) {
                    respond(JSONObject().put("ok",false).put("busy",true));return@addWebMessageListener
                }
                if(!ticket.matches(Regex("[a-f0-9-]{36}"))||!request.has("wifiOnly")||
                    request.get("wifiOnly") !is Boolean) {
                    respond(JSONObject().put("ok",false));return@addWebMessageListener
                }
                if(existing!=null&&NativePhotoQueueController.deviceStatus(existing)?.optString("state")=="running"){
                    respond(JSONObject().put("ok",true).put("runId",existing).put("resumed",true))
                    return@addWebMessageListener
                }
                val started=NativePhotoQueueController.startDevice(activity,ticket,request.getBoolean("wifiOnly"))
                respond(JSONObject().put("ok",started).put("runId",ticket))
                return@addWebMessageListener
            }
            if (op in setOf("photo-queue-start","photo-queue-status","photo-queue-pause")) {
                if (!NativePhotoQueueFeature.ENABLED) {
                    respond(JSONObject().put("ok",false)); return@addWebMessageListener
                }
                val ticket=request.optString("runId")
                if (op=="photo-queue-status") {
                    respond(NativePhotoQueueController.status(journalOwner,ticket)?:JSONObject().put("ok",false))
                    return@addWebMessageListener
                }
                if (op=="photo-queue-pause") {
                    respond(JSONObject().put("ok",NativePhotoQueueController.pause(journalOwner,ticket)))
                    return@addWebMessageListener
                }
                if (busy || blocked || clearing || accessDenied || accessBusy || credentialBusy) {
                    respond(JSONObject().put("ok",false).put("busy",busy || accessBusy || credentialBusy))
                    return@addWebMessageListener
                }
                busy=true
                val epoch=generation
                val grantEpoch=accessGeneration
                val credentialEpoch=credentialGeneration
                executor.execute {
                    val result=runCatching {
                        val current={ !closed && !blocked && !accessDenied && generation==epoch &&
                            accessGeneration==grantEpoch && credentialGeneration==credentialEpoch }
                        check(current())
                        val catalog=checkNotNull(NativePhotoStore.get(activity).photoCatalog())
                        check(catalog.etag==request.getString("etag"))
                        check(request.has("wifiOnly") && request.get("wifiOnly") is Boolean)
                        closePhotoSessions()
                        val started=NativePhotoQueueController.start(activity,journalOwner,ticket,catalog,
                            request.getBoolean("wifiOnly"),current)
                        JSONObject().put("ok",started).put("runId",ticket)
                    }.getOrElse{JSONObject().put("ok",false)}
                    activity.runOnUiThread {
                        busy=false
                        if(epoch==generation&&!blocked&&!accessDenied)respond(result)
                        else NativePhotoQueueController.pause(journalOwner,ticket)
                    }
                }
                return@addWebMessageListener
            }
            if(op=="photo-retain-thumbnail") {
                if(!NativePhotoQueueFeature.ENABLED) {
                    respond(JSONObject().put("ok",false).put("state","denied"));return@addWebMessageListener
                }
                if(busy||blocked||clearing||accessDenied||accessBusy||credentialBusy) {
                    respond(JSONObject().put("ok",false).put("state",if(blocked||accessDenied)"denied" else "retry"))
                    return@addWebMessageListener
                }
                busy=true
                val epoch=generation
                val grantEpoch=accessGeneration
                val credentialEpoch=credentialGeneration
                executor.execute {
                    val result=runCatching {
                        if(!NativePhotoQueueController.beginRetention())JSONObject().put("ok",false).put("state","retry")
                        else try {
                            val store=NativePhotoStore.get(activity)
                            val catalog=checkNotNull(store.photoCatalog())
                            val binding=checkNotNull(NativeOfflineAccess.currentBinding(activity))
                            val grant=checkNotNull(NativeOfflineAccess.read(activity))
                            val scanning={ !closed&&!blocked&&!accessDenied&&generation==epoch&&
                                accessGeneration==grantEpoch&&credentialGeneration==credentialEpoch }
                            val current={
                                val prefs=NativeOfflinePreferences.read(activity)
                                scanning()&&prefs?.enabled==true&&
                                    prefs.maxBytes==store.configuredPhotoQuota()&&store.photoCatalog()==catalog&&
                                    NativeOfflineAccess.read(activity)==grant&&grant.allows(catalog,binding)
                            }
                            if(!current())JSONObject().put("ok",false).put("state","denied")
                            else thumbnailRetention.accept(store,catalog,request,current,scanning)
                        } finally { NativePhotoQueueController.endRetention() }
                    }.getOrElse{JSONObject().put("ok",false).put("state","retry")}
                    activity.runOnUiThread {
                        busy=false
                        if(epoch==generation&&grantEpoch==accessGeneration&&credentialEpoch==credentialGeneration&&!blocked&&!accessDenied)
                            respond(result)
                    }
                }
                return@addWebMessageListener
            }
            // When candidate activation is approved, stale WebViews may read
            // but cannot import, schedule repairs or create a competing ledger.
            if (NativePhotoQueueFeature.ENABLED && op in setOf("photo-start","photo-append","photo-commit",
                "import","repair","sync-run-start","sync-run-finish")) {
                respond(JSONObject().put("ok",false));return@addWebMessageListener
            }
            if (op in setOf("access-read", "access-authorize", "access-revoke")) {
                val revoke = op == "access-revoke"
                if (!revoke && (blocked || clearing || accessBusy)) {
                    respond(JSONObject().put("ok", false).put("busy", accessBusy && !blocked && !clearing))
                    return@addWebMessageListener
                }
                if (revoke) { accessDenied = true; deviceReadmissionAllowed=false; accessGeneration++; NativePhotoQueueController.cancelAll() }
                accessBusy = true
                val epoch = generation
                val accessEpoch = accessGeneration
                executor.execute {
                    val result = runCatching {
                        check(!closed && generation == epoch && accessGeneration == accessEpoch && (revoke || !blocked))
                        if (revoke) {
                            accessDenied = true
                            NativeOfflineAccess.revoke(activity)
                            thumbnailRetention.reset()
                            JSONObject().put("ok", true)
                        } else {
                            val catalog = NativePhotoStore.get(activity).photoCatalog()
                            val enabled = NativeOfflinePreferences.read(activity)?.enabled == true
                            // The original UI may read the same device-owned, exact
                            // catalog admission used by Smart Offline. No cookie or
                            // network is needed for this read-only check. Never use
                            // device proof to issue a server session or authorize a write.
                            val nativeProof = if (op == "access-read" && enabled && !accessDenied &&
                                NativePhotoQueueFeature.ENABLED) NativeOfflineAccess.nativeReaderProof(activity)
                                else null
                            val grant = if (op == "access-authorize") {
                                check(enabled && catalog != null && catalog.etag == request.getString("etag"))
                                val lease=NativePhotoQueueFeature.ENABLED
                                if(lease)check(NativePhotoQueueController.beginLegacyCatalogMutation())
                                try{
                                    NativeOfflineAccess.authorize(activity, catalog).also {
                                        check(accessEpoch == accessGeneration && generation == epoch)
                                        accessDenied = false
                                    }
                                }finally{if(lease)NativePhotoQueueController.endLegacyCatalogMutation()}
                            } else if (accessDenied) null else nativeProof?.grant ?: NativeOfflineAccess.read(activity)
                            val allowed = enabled && (if (nativeProof != null)
                                nativeProof.grant.allows(catalog, null) &&
                                    nativeProof == NativeOfflineAccess.nativeReaderProof(activity)
                                else grant?.allows(catalog, NativeOfflineAccess.currentBinding(activity)) == true)
                            JSONObject().put("ok", true).put("allowed", allowed)
                                .put("etag", if (allowed) grant?.etag else JSONObject.NULL)
                                .put("sha", if (allowed) grant?.sha else JSONObject.NULL)
                        }
                    }.getOrElse { JSONObject().put("ok", false) }
                    activity.runOnUiThread {
                        if (accessEpoch == accessGeneration) accessBusy = false
                        if (epoch == generation && accessEpoch == accessGeneration) respond(result)
                    }
                }
                return@addWebMessageListener
            }
            if (op == "photo-plan") {
                // Read-only candidate. Never schedules a worker, writes a
                // receipt, downloads media or changes existing sync admission.
                if (blocked || clearing || busy || accessDenied) {
                    respond(JSONObject().put("ok", false).put("busy", busy && !blocked && !clearing && !accessDenied))
                    return@addWebMessageListener
                }
                busy = true
                val epoch = generation
                val grantEpoch = accessGeneration
                executor.execute {
                    val result = runCatching {
                        val current = { !closed && !blocked && !accessDenied && generation == epoch &&
                            accessGeneration == grantEpoch }
                        val store = NativePhotoStore.get(activity)
                        val catalog = checkNotNull(store.photoCatalog())
                        check(current() && catalog.etag == request.getString("etag") &&
                            NativeOfflinePreferences.read(activity)?.enabled == true &&
                            NativeOfflineAccess.read(activity)?.allows(catalog, NativeOfflineAccess.currentBinding(activity)) == true)
                        val plan = NativePhotoPlanner.plan(store,catalog,current)
                        check(current() && NativeOfflineAccess.read(activity)?.allows(catalog, NativeOfflineAccess.currentBinding(activity)) == true)
                        JSONObject().put("ok",true).put("etag",catalog.etag).put("sha",catalog.sha)
                            .put("photos",plan.photos).put("thumbnailsReady",plan.thumbnailsReady)
                            .put("previewsReady",plan.previewsReady).put("storedBytes",plan.storedBytes)
                            .put("pending",plan.pending.size)
                    }.getOrElse { JSONObject().put("ok",false) }
                    activity.runOnUiThread {
                        busy=false
                        if (epoch==generation && grantEpoch==accessGeneration && !blocked && !accessDenied) respond(result)
                    }
                }
                return@addWebMessageListener
            }
            if (op in setOf("sync-run-read", "sync-run-start", "sync-run-finish")) {
                if (blocked || clearing || busy) {
                    respond(JSONObject().put("ok", false).put("busy", busy && !blocked && !clearing))
                    return@addWebMessageListener
                }
                busy = true
                val epoch = generation
                executor.execute {
                    val result = runCatching {
                        check(!closed && !blocked && generation == epoch)
                        val catalog = NativePhotoStore.get(activity).photoCatalog()
                        val owner = "$journalOwner:$epoch"
                        when (op) {
                            "sync-run-start" -> {
                                check(NativeOfflinePreferences.read(activity)?.enabled == true)
                                check(catalog != null && catalog.etag == request.getString("etag"))
                                val (run, resumed) = NativePhotoSyncJournal.start(activity, catalog, owner)
                                JSONObject().put("ok", true).put("runId", run.id).put("etag", run.etag)
                                    .put("sha", run.sha).put("state", run.state).put("resumed", resumed)
                            }
                            "sync-run-finish" -> {
                                val run = NativePhotoSyncJournal.finish(activity, request.getString("runId"),
                                    owner, request.getString("state"), catalog)
                                JSONObject().put("ok", true).put("runId", run.id).put("state", run.state)
                            }
                            else -> {
                                val run = NativePhotoSyncJournal.read(activity)
                                JSONObject().put("ok", true).put("state", run?.status(catalog, owner) ?: "idle")
                                    .put("etag", run?.etag ?: JSONObject.NULL)
                            }
                        }
                    }.getOrElse { JSONObject().put("ok", false) }
                    activity.runOnUiThread {
                        busy = false
                        if (epoch == generation && !blocked) respond(result)
                    }
                }
                return@addWebMessageListener
            }
            if (op in setOf("preferences-read", "preferences-init", "preferences-write")) {
                val readOnly = op == "preferences-read"
                if(op=="preferences-write") NativePhotoQueueController.cancelAll()
                if (clearing || (blocked && !readOnly) || busy) {
                    respond(JSONObject().put("ok", false).put("busy", busy && !clearing && (!blocked || readOnly)))
                    return@addWebMessageListener
                }
                busy = true
                val epoch = generation
                executor.execute {
                    val result = runCatching {
                        check(!closed && generation == epoch && (!blocked || readOnly))
                        val state = when (op) {
                            "preferences-read" -> NativeOfflinePreferences.read(activity)
                            "preferences-init" -> NativeOfflinePreferences.initialize(activity,
                                if (request.isNull("settings") && request.has("settings")) null else NativeOfflinePreferences.decode(request.getJSONObject("settings"))) {
                                val store = NativePhotoStore.get(activity)
                                NativeOfflinePreferences.State(store.photoCatalog() != null, false,
                                    store.photoUsage().quota, null)
                            }
                            else -> NativeOfflinePreferences.write(activity,
                                NativeOfflinePreferences.decode(request.getJSONObject("settings")))
                        }
                        JSONObject().put("ok", true).put("initialized", state != null)
                            .put("settings", state?.json() ?: JSONObject.NULL)
                    }.getOrElse { JSONObject().put("ok", false) }
                    activity.runOnUiThread {
                        busy = false
                        if (epoch == generation && !clearing && (!blocked || readOnly)) respond(result)
                    }
                }
                return@addWebMessageListener
            }
            if (op == "quota-read" || op == "quota-set") {
                if (op=="quota-set") NativePhotoQueueController.cancelAll()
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
                            .put("used", usage.used).put("reserved", usage.reserved).put("available", usage.available)
                    }.getOrElse { JSONObject().put("ok", false) }
                    activity.runOnUiThread {
                        busy = false
                        if (epoch == generation && !blocked) respond(result)
                    }
                }
                return@addWebMessageListener
            }
            if(op=="catalog-info"||op=="catalog-inventory") {
                // Read-only inventory is independent of streamed media and catalog writes.
                if(blocked||clearing){
                    respond(JSONObject().put("ok",false));return@addWebMessageListener
                }
                val epoch=generation
                val grantEpoch=accessGeneration
                val credentialEpoch=credentialGeneration
                fun current()=!closed&&!blocked&&generation==epoch&&
                    accessGeneration==grantEpoch&&credentialGeneration==credentialEpoch
                try {
                    inventoryExecutor.execute {
                        val result=runCatching {
                            check(current())
                            val store=NativePhotoStore.get(activity)
                            val catalog=store.photoCatalog()
                            if(op=="catalog-info"){
                                if(catalog==null)JSONObject().put("ok",false)
                                else JSONObject().put("ok",true).put("etag",catalog.etag)
                                    .put("sha",catalog.sha).put("parts",catalog.parts)
                            } else {
                                checkNotNull(catalog)
                                if(request.has("etag")||request.has("sha")){
                                    check(catalog.etag==request.getString("etag")&&catalog.sha==request.getString("sha"))
                                }
                                val page=store.verifiedPhotoPage(request.optString("after"),32)
                                val rows=org.json.JSONArray()
                                page.rows.forEach { row -> rows.put(JSONObject().put("accountId",row.accountId)
                                    .put("key",row.key).put("revision",row.revision)
                                    .put("kind",row.kind).put("bytes",row.bytes).apply {
                                        if(request.optBoolean("previewDigests",false)&&row.kind=="preview")
                                            put("sha256",row.sha256)
                                    }) }
                                check(current()&&store.photoCatalog()==catalog)
                                JSONObject().put("ok",true).put("rows",rows).put("after",page.after).put("done",page.done)
                            }
                        }.getOrElse{JSONObject().put("ok",false)}
                        activity.runOnUiThread { if(current()&&!clearing)respond(result) }
                    }
                }catch(_:java.util.concurrent.RejectedExecutionException){
                    respond(JSONObject().put("ok",false).put("busy",true))
                }
                return@addWebMessageListener
            }
            if (op in setOf("catalog-start", "catalog-append", "catalog-commit", "catalog-part")) {
                if(op=="catalog-commit") NativePhotoQueueController.cancelLegacy()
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
                        when (op) {
                            "catalog-start" -> {
                                val etag = request.optString("etag")
                                val sha = request.optString("sha")
                                val parts = request.optInt("parts", -1)
                                check(etag.startsWith("\"hn-catalog-") && etag.length <= 256 &&
                                    NativeOfflineFiles.validDigest(sha) && parts in 1..512)
                                catalogTransfer = CatalogTransfer(epoch, etag, sha, parts)
                                JSONObject().put("ok", true)
                            }
                            "catalog-append" -> {
                                val transfer = checkNotNull(catalogTransfer)
                                check(transfer.epoch == epoch && transfer.parts.size == request.optInt("part", -1) &&
                                    transfer.parts.size < transfer.expected)
                                val data = Base64.decode(request.getString("data"), Base64.NO_WRAP)
                                check(data.size in 1..65536)
                                transfer.parts.add(data)
                                JSONObject().put("ok", true)
                            }
                            "catalog-commit" -> {
                                val transfer = checkNotNull(catalogTransfer)
                                catalogTransfer = null
                                val lease=NativePhotoQueueFeature.ENABLED
                                if(lease)check(NativePhotoQueueController.beginLegacyCatalogMutation())
                                try{
                                    JSONObject().put("ok", transfer.epoch == epoch &&
                                        transfer.parts.size == transfer.expected &&
                                        store.savePhotoCatalog(transfer.parts, transfer.etag, transfer.sha))
                                }finally{if(lease)NativePhotoQueueController.endLegacyCatalogMutation()}
                            }
                            else -> {
                                val data = store.photoCatalogPart(request.optInt("part", -1))
                                if (data == null) JSONObject().put("ok", false)
                                else JSONObject().put("ok", true)
                                    .put("data", Base64.encodeToString(data, Base64.NO_WRAP))
                            }
                        }
                    }.getOrElse { JSONObject().put("ok", false) }
                    activity.runOnUiThread {
                        busy = false
                        if (epoch == generation && !blocked) respond(result)
                    }
                }
                return@addWebMessageListener
            }
            if (op in setOf("photo-start", "photo-append", "photo-commit", "photo-abort",
                    "photo-read-start", "photo-read-next", "photo-read-close")) {
                val inlineRequested=NativePhotoQueueFeature.ENABLED && op=="photo-read-start" &&
                    request.optBoolean("inlineThumbnail", false)
                val binaryRequested=inlineRequested && request.optBoolean("binaryThumbnail", false) &&
                    WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)
                if (blocked || busy || (inlineRequested && accessDenied)) {
                    respond(JSONObject().put("ok", false).put("busy", busy && !blocked))
                    return@addWebMessageListener
                }
                busy = true
                val epoch = generation
                val readGrant=accessGeneration
                val readCredential=credentialGeneration
                fun readCurrent()=!inlineRequested || (!accessDenied && readGrant==accessGeneration && readCredential==credentialGeneration)
                executor.execute {
                    var binaryFrame: ByteArray? = null
                    val result = runCatching {
                        check(!closed && !blocked && generation == epoch && readCurrent())
                        val store = NativePhotoStore.get(activity)
                        when (op) {
                            "photo-start" -> {
                                closePhotoSessions()
                                val identity = NativePhotoIdentity(request.optString("accountId"), request.optString("key"),
                                    request.optString("revision"), request.optString("kind"))
                                val sha = request.optString("sha").takeIf { it.isNotEmpty() }
                                val size = request.optLong("bytes", -1)
                                try {
                                    photoTransfer = NativePhotoChunkTransfer(activity, store, identity,
                                        request.optString("mime"), size, sha)
                                    JSONObject().put("ok", true)
                                } catch (_: NativePhotoCapacityDenied) {
                                    JSONObject().put("ok", false).put("capacityDenied", true)
                                }
                            }
                            "photo-append" -> {
                                val transfer = photoTransfer
                                val ok = transfer?.append(request.getString("data"), request.getLong("offset")) == true
                                if (!ok) { photoTransfer = null; transfer?.abort() }
                                JSONObject().put("ok", ok).put("capacityDenied", transfer?.capacityDenied == true)
                            }
                            "photo-commit" -> {
                                val transfer = photoTransfer
                                photoTransfer = null
                                val ok = transfer?.commit() == true
                                JSONObject().put("ok", ok).put("capacityDenied", transfer?.capacityDenied == true)
                            }
                            "photo-abort" -> { closePhotoSessions(); JSONObject().put("ok", true) }
                            "photo-read-start" -> {
                                closePhotoSessions()
                                val identity = NativePhotoIdentity(request.optString("accountId"), request.optString("key"),
                                    request.optString("revision"), request.optString("kind"))
                                val opened = store.openChunkRead(identity)
                                if (opened == null) JSONObject().put("ok", false)
                                else if (inlineRequested && identity.kind == "thumbnail" && opened.second in 1L..131072L) {
                                    // Opt-in only. Old JS still receives the existing token/chunk protocol.
                                    // Exact finite read; the stored receipt and digest were verified at open.
                                    val metadata=JSONObject().put("ok", true).put("inline", true).put("mime", opened.first)
                                        .put("bytes", opened.second)
                                    val data = opened.third.use { stream ->
                                        val header=if(binaryRequested)
                                            metadata.put("id",id).toString().toByteArray(Charsets.UTF_8) else ByteArray(0)
                                        check(!binaryRequested || header.size in 1..512)
                                        val start=if(binaryRequested) header.size+2 else 0
                                        val bytes = ByteArray(start+opened.second.toInt())
                                        if(binaryRequested) {
                                            bytes[0]=(header.size ushr 8).toByte()
                                            bytes[1]=header.size.toByte()
                                            header.copyInto(bytes,2)
                                        }
                                        var offset = start
                                        while (offset < bytes.size) {
                                            val count = stream.read(bytes, offset, bytes.size - offset)
                                            check(count > 0)
                                            offset += count
                                        }
                                        check(stream.read() == -1)
                                        bytes
                                    }
                                    if(binaryRequested) { binaryFrame=data; metadata }
                                    else metadata.put("data", Base64.encodeToString(data, Base64.NO_WRAP))
                                } else {
                                    val token = java.util.UUID.randomUUID().toString()
                                    photoRead = PhotoRead(token, opened.first, opened.second, opened.third)
                                    JSONObject().put("ok", true).put("token", token).put("mime", opened.first).put("bytes", opened.second)
                                }
                            }
                            "photo-read-next" -> {
                                val session = checkNotNull(photoRead)
                                check(session.token == request.optString("token") && session.offset == request.optLong("offset", -1))
                                val buffer = ByteArray(minOf(65536L, session.bytes-session.offset).toInt())
                                val count = session.stream.read(buffer)
                                check(count > 0 && session.offset + count <= session.bytes)
                                val part = buffer.copyOf(count)
                                session.offset += part.size
                                val done = session.offset == session.bytes
                                if (done) { session.stream.close(); photoRead = null }
                                JSONObject().put("ok", true).put("data", Base64.encodeToString(part, Base64.NO_WRAP))
                                    .put("done", done)
                            }
                            else -> { closePhotoSessions(); JSONObject().put("ok", true) }
                        }
                    }.getOrElse { JSONObject().put("ok", false) }
                    activity.runOnUiThread {
                        busy = false
                        if (epoch == generation && !blocked && readCurrent()) {
                            val frame=binaryFrame
                            if(frame!=null && result.optBoolean("ok") && !closed && activity.isTrustedNativePage()) {
                                // Same trusted origin/main-frame reply, never a file URL or server request.
                                runCatching { reply.postMessage(frame) }.onFailure {
                                    respond(JSONObject().put("ok",false))
                                }
                            } else respond(result)
                        }
                    }
                }
                return@addWebMessageListener
            }
            if (op == "repair-setting") {
                if (NativePhotoQueueFeature.ENABLED) {
                    respond(JSONObject().put("ok",true));return@addWebMessageListener
                }
                val enabled = request.optBoolean("enabled", false)
                repairsPaused = !enabled
                executor.execute {
                    val ok = runCatching {
                        closePhotoSessions()
                        NativePhotoStore.get(activity).setRepairsEnabled(enabled)
                        if (!enabled) NativePhotoRepairScheduler.cancel(activity)
                        true
                    }.getOrDefault(false)
                    activity.runOnUiThread { respond(JSONObject().put("ok",ok)) }
                }
                return@addWebMessageListener
            }
            if (op == "resume-clear") {
                // A single-use receipt belongs to this page generation and
                // only to an explicit release, never logout or opt-out.
                val token = releaseToken
                val allowed = !clearing && blocked && token != null && request.optString("token") == token
                if (allowed) {
                    releaseToken = null
                    blocked = false
                    deviceReadmissionAllowed = true
                }
                respond(JSONObject().put("ok", allowed))
                return@addWebMessageListener
            }
            if (op == "clear") {
                NativePhotoQueueController.cancelAll()
                releaseToken = null
                if (clearing) {
                    generation++
                    respond(JSONObject().put("ok", false)); return@addWebMessageListener
                }
                val clearLease=NativePhotoQueueFeature.ENABLED
                if(clearLease&&!NativePhotoQueueController.beginClear()){
                    respond(JSONObject().put("ok",false).put("busy",true));return@addWebMessageListener
                }
                clearing = true
                // Barrier: prior IO finishes first, later reads/imports are denied.
                blocked = true
                deviceReadmissionAllowed=false
                videoRecovered=false
                clearSucceeded=false
                generation++
                val clearEpoch = generation
                val release = request.optBoolean("release", false)
                val legacy = !request.has("release")
                catalogTransfer = null
                executor.execute {
                    val ok = runCatching {
                        check(NativePhotoQueueController.cancelAndAwait())
                        closePhotoSessions()
                        val preferencesCleared = runCatching { NativeOfflinePreferences.onClear(activity, release) }.isSuccess
                        val journalCleared = runCatching { NativePhotoSyncJournal.clear(activity) }.isSuccess
                        accessDenied = true
                        val accessCleared = runCatching { NativeOfflineAccess.revoke(activity); thumbnailRetention.reset() }.isSuccess
                        val store = NativePhotoStore.get(activity)
                        NativeOriginalScheduler.cancel(activity)
                        val originalsCleared = store.originals.revokeAll()
                        val cleared = store.clearPilot()
                        NativePhotoRepairScheduler.cancel(activity)
                        cleared && originalsCleared && preferencesCleared && journalCleared && accessCleared
                    }.getOrDefault(false)
                    if(clearLease)NativePhotoQueueController.endClear()
                    activity.runOnUiThread {
                        clearing = false
                        val current = ok && clearEpoch == generation && !closed && activity.isTrustedNativePage()
                        // Retain the old authenticated video recovery only
                        // for old clients; explicit revocation stays blocked.
                        clearSucceeded = current && legacy
                        val token = if (current && release) java.util.UUID.randomUUID().toString() else null
                        releaseToken = token
                        respond(JSONObject().put("ok", current).put("releaseToken", token))
                    }
                }
                return@addWebMessageListener
            }
            if (busy || blocked || op !in setOf("read", "import", "repair") ||
                (op == "repair" && repairsPaused)) {
                respond(JSONObject().put("ok", false))
                return@addWebMessageListener
            }
            val identity = NativePhotoIdentity(request.optString("accountId"), request.optString("key"),
                request.optString("revision"), request.optString("kind"))
            val bytes = request.optLong("bytes", -1)
            if (!identity.valid() || (op == "read" && bytes != -1L && bytes !in 1L..NativePhotoFiles.MAX_BRIDGE_BYTES) ||
                (op != "read" && bytes !in 1L..NativePhotoFiles.MAX_BRIDGE_BYTES)) {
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
                            .put("bytes", copy.second.size)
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
                        var capacityDenied = false
                        val ok = data.size.toLong() == bytes &&
                            ByteArrayInputStream(data).use { store.importVerified(identity, mime, bytes, sha, it, onCapacityDenied = { capacityDenied = true }) }
                        JSONObject().put("ok", ok).put("capacityDenied", capacityDenied)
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
            if (!NativePhotoQueueFeature.ENABLED) runCatching { NativePhotoRepairScheduler.ensureRunning(activity) }
            runCatching {
                if (activity.getDatabasePath(NativePhotoStore.DB_NAME).exists())
                    NativePhotoStore.get(activity).originals.pruneExpired()
                NativeOriginalMaintenance.ensure(activity)
            }
        }
    }

    fun invalidatePage() { NativePhotoQueueController.cancelOwner(journalOwner); generation++; releaseToken = null; catalogTransfer = null; executor.execute { closePhotoSessions(); thumbnailRetention.reset() } }
    fun close() {
        NativePhotoQueueController.cancelOwner(journalOwner)
        closed = true
        releaseToken = null
        generation++
        catalogTransfer = null
        executor.execute { thumbnailRetention.reset() }
    }

    companion object {
        // Serialize old and replacement WebViews so clear cannot race old IO.
        private val executor = Executors.newSingleThreadExecutor()
        internal val catalogBatchReads=java.util.concurrent.atomic.AtomicInteger()
        internal val fastThumbnailHits=java.util.concurrent.atomic.AtomicInteger()
        internal val fastBinaryThumbnailHits=java.util.concurrent.atomic.AtomicInteger()
        internal val fastSpeculativeThumbnailHits=java.util.concurrent.atomic.AtomicInteger()
        private val inventoryExecutor=java.util.concurrent.ThreadPoolExecutor(1,1,0L,
            java.util.concurrent.TimeUnit.MILLISECONDS,java.util.concurrent.ArrayBlockingQueue<Runnable>(4))
        private val thumbnailExecutor=java.util.concurrent.ThreadPoolExecutor(2,2,0L,
            java.util.concurrent.TimeUnit.MILLISECONDS,java.util.concurrent.ArrayBlockingQueue<Runnable>(32))
        // Keep each bridge message bounded to avoid large base64 copies in WebView.
        private const val MAX_WIRE = 1_400_000
    }
}
