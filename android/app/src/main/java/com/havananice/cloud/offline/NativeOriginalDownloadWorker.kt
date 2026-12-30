package com.havananice.cloud

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Selection is a claim until matched against the current server catalog.
 * WorkManager persists metadata and a one-way session binding, never a cookie. */
internal object NativeOriginalSelection {
    fun kind(value: String): NativeOfflineFiles.Kind? = when (value) {
        "video" -> NativeOfflineFiles.Kind.VIDEO
        "audio" -> NativeOfflineFiles.Kind.AUDIO
        else -> null
    }
    private fun field(row: JSONObject, name: String): String? =
        row.optString(name).takeUnless { it.isBlank() || it == "null" }

    fun parse(kind: NativeOfflineFiles.Kind, row: JSONObject): NativeOriginalMedia? {
        val rawSize = row.opt("size") as? Number ?: return null
        val size = rawSize.toLong()
        if (rawSize.toDouble() != size.toDouble() || size <= 0) return null
        val revision = if (kind == NativeOfflineFiles.Kind.VIDEO)
            field(row,"driveModifiedAt") ?: field(row,"uploadedAt") else field(row,"uploadedAt")
        return NativeOriginalMedia.fromCatalog(kind, field(row,"accountId").orEmpty(),
            field(row,"key").orEmpty(), field(row,"remoteId").orEmpty(), revision.orEmpty(),
            field(row,"name").orEmpty(), field(row,"mimeType").orEmpty(), size,
            field(row,"sha256Checksum"), field(row,"trashedAt") != null || row.optBoolean("driveTrashed"))
    }

    fun parseSelection(raw: String): NativeOriginalMedia? = runCatching {
        val row = JSONObject(raw)
        val kind = kind(row.optString("kind")) ?: return null
        parse(kind,row)
    }.getOrNull()

    fun fingerprint(session: String): String = NativeOfflineFiles.sha256(session.toByteArray(Charsets.UTF_8))
}

/** One serial transfer owner for selected audio and compressed video sync.
 * Authentication is checked independently on both sides of each stream. */
class NativeOriginalDownloadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    private val network = NativeOfflineNetwork(applicationContext)
    private class Changed : IOException()
    private class Rejected : IOException()

    private lateinit var authorization:NativeOriginalAuthorization

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val binding = inputData.getString("session").orEmpty()
        if (!NativeOfflineFiles.validDigest(binding) || runAttemptCount >= 3)
            return@withContext Result.failure()
        if (!network.onWifi()) return@withContext Result.retry()
        val store = NativePhotoStore.get(applicationContext).originals
        val generation = inputData.getString("generation").orEmpty()
        if (generation != store.generation()) return@withContext Result.failure()
        val nativeWitness=inputData.getString("deviceWitness")
        val current={ !isStopped&&network.onWifi()&&generation==store.generation() }
        if(nativeWitness!=null){
            if(!NativePhotoQueueFeature.ENABLED||!inputData.getBoolean("videoSync",false)||
                !NativeOfflineFiles.validDigest(nativeWitness))return@withContext Result.failure()
            val native=try{
                NativeOriginalDeviceSession.openWithCatalog(applicationContext,network,nativeWitness,binding,true,current)
            }catch(error:CancellationException){throw error}
            catch(_:Exception){return@withContext Result.retry()}
            if(native==null)return@withContext Result.retry()
            authorization=NativeOriginalAuthorization(network,true,native,current)
        }else authorization=NativeOriginalAuthorization(network,true) { !isStopped&&network.onWifi() }
        if (inputData.getBoolean("videoSync",false)) {
            return@withContext syncVideos(store,generation,binding)
        }
        val media = NativeOriginalSelection.parseSelection(inputData.getString("selection").orEmpty())
            ?: return@withContext Result.failure()
        syncOne(media,store,generation,binding)
    }

    /** Fresh secondary inventory and point-verified primary video identities. Only one body is
     * reserved/written at a time; completed receipts are the durable checkpoint.
     * A bounded pass can resume on the next existing Smart Offline Sync. */
    private suspend fun syncVideos(store:NativeOriginalInventory,generation:String,binding:String):Result {
        return try {
            setForeground(foreground())
            val current={ !isStopped && network.onWifi() && generation==store.generation() }
            val resolver=NativeCompressedVideoResolver(network,true,authorization,current)
            val candidates=resolver.candidates(binding)
            val deviceJob=inputData.getString("deviceWitness")!=null
            // A resumed native run publishes the existing physically present
            // receipts before any download. Do not announce an artificial zero.
            val alreadySaved=if(deviceJob)candidates.asSequence().filter{
                if(!current())throw IOException("video_sync_interrupted")
                store.inspect(it,binding)=="saved"
            }.map{it.storageId()}.toHashSet() else emptySet()
            if(deviceJob)authorization.currentSession(binding)
            var ready=alreadySaved.size
            setProgress(workDataOf("ready" to ready,"total" to candidates.size,"skipped" to 0,"planned" to true))
            var skipped=0
            val started=android.os.SystemClock.elapsedRealtime()
            for(media in candidates) {
                if(!current()) return Result.retry()
                if(android.os.SystemClock.elapsedRealtime()-started>=45*60_000L)
                    return Result.retry()
                // Fast physical preflight only; full hash is checked when opened.
                if(media.storageId() in alreadySaved)continue
                if(store.inspect(media,binding)=="saved") {
                    ready++
                    if(deviceJob)setProgress(workDataOf("ready" to ready,"total" to candidates.size,"skipped" to skipped,"planned" to true))
                    continue
                }
                when(syncOne(media,store,generation,binding,primaryValidated=true)) {
                    Result.success() -> ready++
                    Result.retry() -> return Result.retry()
                    else -> {
                        // A vanished derivative or a full quota must not be
                        // represented as an actual saved file.
                        authorization.currentSession(binding)
                        skipped++
                    }
                }
                setProgress(workDataOf("ready" to ready,"total" to candidates.size,"skipped" to skipped,"planned" to true))
            }
            if(deviceJob){
                authorization.currentSession(binding)
                ready=candidates.count{store.inspect(it,binding)=="saved"}
                skipped=candidates.size-ready
                authorization.currentSession(binding)
            }
            val output=workDataOf("ready" to ready,"total" to candidates.size,"skipped" to skipped,
                "eligible" to candidates.size,"planned" to true)
            if(skipped==0) Result.success(output) else Result.failure(output)
        } catch(_:NativeOriginalUnauthorized) { Result.failure() }
        catch(error:CancellationException) { throw error }
        catch(_:Exception) { if(runAttemptCount<2 && !isStopped) Result.retry() else Result.failure() }
    }

    private suspend fun syncOne(media:NativeOriginalMedia,store:NativeOriginalInventory,
                                generation:String,binding:String,primaryValidated:Boolean=false):Result {
        var lease: NativeOriginalInventory.Lease? = null
        try {
            if (!primaryValidated && !authorization.matchesCatalog(media,binding)) throw Changed()
            if (isStopped || generation != store.generation()) throw Rejected()
            if (store.hasVerifiedCopy(media,binding)) return Result.success()
            if (store.recoverAuthorizedCopy(media,generation,binding) {
                    !isStopped && generation == store.generation() && authorization.matchesCatalog(media,binding)
                }) return Result.success()
            // Only eligible compressed video is synchronized; no heavy
            // fallback. Audio keeps the existing original body.
            val resolver=NativeCompressedVideoResolver(network,true,authorization) {
                !isStopped && network.onWifi() && generation==store.generation()
            }
            val compressed=if(media.kind==NativeOfflineFiles.Kind.VIDEO)
                resolver.resolve(media,binding) ?: throw Rejected() else null
            val bodySpec=compressed?.let { NativeOriginalInventory.Body.compressed(it) }
                ?: NativeOriginalInventory.Body.original(media)
            val ticket = store.reserveOrRecover(media,generation,binding,bodySpec) ?: throw Rejected()
            lease = ticket
            if (!primaryValidated) setForeground(foreground())
            val cookie = authorization.currentSession(binding)
            val category = if (media.kind == NativeOfflineFiles.Kind.AUDIO) "audio" else "media"
            val url = AppConfig.BASE_URL.toHttpUrl().newBuilder()
                .addPathSegment("api").addPathSegment(category)
                .addPathSegment(media.mediaKey).addPathSegment("content").build()
            val request=if(compressed!=null) resolver.request(compressed,binding)
                else network.request(url.toString(),cookie).build()
            val saved = network.client(20L * 60).newCall(request)
                .execute().use { response ->
                    if (response.code in listOf(401,403)) throw NativeOriginalUnauthorized()
                    if (response.code in listOf(404,410,415)) throw Changed()
                    if (response.code != 200 || response.header("Content-Range") != null)
                        throw IOException("original_unavailable")
                    val encoding = response.header("Content-Encoding")
                    if (encoding != null && !encoding.equals("identity",true)) throw Changed()
                    val mime = response.header("Content-Type")?.substringBefore(';')?.trim()?.lowercase()
                    if (mime != bodySpec.mime) throw Changed()
                    val body = response.body ?: throw IOException("original_missing")
                    if (body.contentLength() >= 0 && body.contentLength() != bodySpec.bytes) throw Changed()
                    body.byteStream().use { stream ->
                        store.writeReserved(ticket,stream,binding,
                            shouldContinue = { !isStopped && network.onWifi() &&
                                runCatching { authorization.currentSession(binding)==cookie }.getOrDefault(false) },
                            revalidate = {
                                // Strict manifest checks current primary revision and
                                // pinned derivative, avoiding a full catalog per video.
                                if(compressed!=null) resolver.resolve(media,binding)==compressed
                                else authorization.matchesCatalog(media,binding)
                            })
                    }
                }
            return if (saved) Result.success()
            else if (runAttemptCount < 2 && !isStopped) Result.retry() else Result.failure()
        } catch (error: NativeOriginalUnauthorized) { if(primaryValidated) throw error else return Result.failure() }
        catch (_: Changed) { return Result.failure() }
        catch (_: Rejected) { return Result.failure() }
        catch (error: CancellationException) { throw error }
        catch (_: Exception) { return if (runAttemptCount < 2 && !isStopped) Result.retry() else Result.failure() }
        finally { lease?.let { store.cancel(it) } }
    }

    private fun foreground(): ForegroundInfo {
        val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = "hn_cloud_offline_originals"
        manager.createNotificationChannel(NotificationChannel(channel,"Copias offline",NotificationManager.IMPORTANCE_LOW))
        val cancel = WorkManager.getInstance(applicationContext).createCancelPendingIntent(id)
        val notification = Notification.Builder(applicationContext,channel)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("HAVANA CLOUD")
            .setContentText("Sincronizando archivo para ver sin conexión")
            .setProgress(0,0,true).setOngoing(true)
            .addAction(Notification.Action.Builder(null,"Cancelar",cancel).build()).build()
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            ForegroundInfo(9702,notification,ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        else ForegroundInfo(9702,notification)
    }
}

/** One durable selected-original job. Enqueue from the serial trusted bridge;
 * reject a second request rather than falsely report that KEEP queued it. */
internal object NativeOriginalScheduler {
    private const val NAME = "hn_native_selected_original"
    private const val VIDEO_SYNC_TAG = "hn_native_video_sync"
    private const val DEVICE_TAG="hn_device_video_sync"
    private fun witnessTag(witness:String)="hn_device_video:"+witness
    private fun deviceProof(context:Context):NativeOfflineAccess.ReaderProof?=runCatching{
        if(!NativePhotoQueueFeature.ENABLED||NativeOfflinePreferences.read(context)?.enabled!=true)null
        else NativeOfflineAccess.nativeReaderProof(context)
    }.getOrNull()
    @Synchronized
    fun enqueue(context: Context, selection: String): String? {
        if (selection.toByteArray(Charsets.UTF_8).size > 4096 ||
            NativeOriginalSelection.parseSelection(selection) == null) return null
        return enqueueWork(context,selection)
    }

    @Synchronized
    fun enqueueSync(context:Context):String? = enqueueWork(context,null)

    /** One durable native video batch, using proof metadata rather than
     * WebView state. The worker authenticates itself when scheduled. */
    @Synchronized
    fun enqueueDeviceSync(context:Context):String? {
        val proof=deviceProof(context)?:return null
        val id=enqueueBound(context,null,proof.grant.binding,proof.credentialWitness)?:return null
        // WorkManager owns the durable job; this is only the scoped UI pointer.
        context.getSharedPreferences("hn_native_video_ui_v1",Context.MODE_PRIVATE).edit()
            .putString("witness",proof.credentialWitness).putString("job",id).commit()
        return id
    }

    private fun enqueueWork(context:Context,selection:String?):String? {
        val network = NativeOfflineNetwork(context)
        val session = network.sessionCookie() ?: return null
        return enqueueBound(context,selection,NativeOriginalSelection.fingerprint(session),null)
    }

    private fun enqueueBound(context:Context,selection:String?,binding:String,witness:String?):String? {
        val manager = WorkManager.getInstance(context)
        val active=manager.getWorkInfosForUniqueWork(NAME).get(3,TimeUnit.SECONDS).firstOrNull { !it.state.isFinished }
        if(active!=null) return if(selection==null && VIDEO_SYNC_TAG in active.tags&&
            (if(witness==null) DEVICE_TAG !in active.tags else witnessTag(witness) in active.tags))
            active.id.toString() else null
        val generation = NativePhotoStore.get(context).originals.generation()
        // The activated native maintenance worker performs only local
        // housekeeping. The same unique periodic work prevents duplicates.
        NativeOriginalMaintenance.ensure(context)
        val builder = OneTimeWorkRequestBuilder<NativeOriginalDownloadWorker>()
        if(selection==null) builder.addTag(VIDEO_SYNC_TAG)
        if(witness!=null)builder.addTag(DEVICE_TAG).addTag(witnessTag(witness))
        val work = builder.setInputData(workDataOf("selection" to selection,
                "session" to binding, "generation" to generation,"deviceWitness" to witness,
                "videoSync" to (selection==null)))
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.UNMETERED)
                .setRequiresStorageNotLow(true).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS).build()
        manager.enqueueUniqueWork(NAME,ExistingWorkPolicy.KEEP,work).result.get(5,TimeUnit.SECONDS)
        return work.id.toString()
    }

    data class Status(val id:String?,val state:String,val ready:Int=0,val total:Int=0,val skipped:Int=0,
                      val planned:Boolean=false) {
        fun active():Boolean=state in setOf("ENQUEUED","RUNNING","BLOCKED")
    }
    fun status(context:Context,job:String?):Status=statusFor(context,job,null)
    fun deviceStatus(context:Context,job:String?):Status {
        val proof=deviceProof(context)?:return Status(null,"IDLE")
        val pointer=context.getSharedPreferences("hn_native_video_ui_v1",Context.MODE_PRIVATE).all
        val saved=if(pointer["witness"]==proof.credentialWitness)pointer["job"] as? String else null
        return statusFor(context,job,proof.credentialWitness,saved)
    }
    private fun statusFor(context:Context,job:String?,witness:String?,fallback:String?=null):Status {
        val jobs = WorkManager.getInstance(context).getWorkInfosForUniqueWork(NAME).get(3,TimeUnit.SECONDS)
            .filter{if(witness==null)DEVICE_TAG !in it.tags else witnessTag(witness) in it.tags}
        val info = if (job == null) jobs.firstOrNull { !it.state.isFinished }?:jobs.firstOrNull{it.id.toString()==fallback}
            else jobs.firstOrNull { it.id.toString() == job }
        return info?.let {
            val data=if(it.state.isFinished) it.outputData else it.progress
            Status(it.id.toString(),it.state.name,data.getInt("ready",0),data.getInt("total",0),data.getInt("skipped",0),
                data.getBoolean("planned",false))
        } ?: Status(null,"IDLE")
    }

    /** Pause only the exact running video batch; never cancel an unrelated
     * audio transfer or invalidate a successor from a stale browser reply. */
    @Synchronized
    fun pauseSync(context:Context,job:String):Boolean=pauseFor(context,job,null)
    @Synchronized
    fun pauseDeviceSync(context:Context,job:String):Boolean {
        val proof=deviceProof(context)?:return false
        return pauseFor(context,job,proof.credentialWitness)
    }
    private fun pauseFor(context:Context,job:String,witness:String?):Boolean {
        val manager=WorkManager.getInstance(context)
        val info=manager.getWorkInfosForUniqueWork(NAME).get(3,TimeUnit.SECONDS)
            .firstOrNull { it.id.toString()==job && VIDEO_SYNC_TAG in it.tags&&
                (if(witness==null)DEVICE_TAG !in it.tags else witnessTag(witness) in it.tags) } ?: return false
        if(info.state.isFinished) return true
        NativePhotoStore.get(context).originals.cancelPending()
        manager.cancelWorkById(info.id).result.get(5,TimeUnit.SECONDS)
        return true
    }

    @Synchronized
    fun cancel(context: Context) {
        NativePhotoStore.get(context).originals.cancelPending()
        WorkManager.getInstance(context).cancelUniqueWork(NAME)
    }
}

