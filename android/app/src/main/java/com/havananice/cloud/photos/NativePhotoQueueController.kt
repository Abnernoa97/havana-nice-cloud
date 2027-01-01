package com.havananice.cloud

import android.content.Context
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.json.JSONObject

/** Release interlock. Candidate code is wired but cannot start on this build.
 * Change only after the isolated APK/backend and legacy-source acceptance. */
internal object NativePhotoQueueFeature {
    const val ENABLED = false
}

/** One native foreground run independent of bridge IO. Polling only observes
 * progress: it never starts another request or supplies a media URL. */
internal object NativePhotoQueueController {
    private val executor=Executors.newSingleThreadExecutor()
    private class Session(val owner:String,val ticket:String,
                          val deviceOwned:Boolean=false,val deviceWitness:String?=null,
                          val stop:NativePhotoCancellation=NativePhotoCancellation()) {
        val done=CountDownLatch(1)
        @Volatile var progress=NativePhotoQueue.Progress(0,0,0,0,0)
        @Volatile var result:NativePhotoQueue.Result?=null
        @Volatile var handoffComplete=false
    }
    private var active:Session?=null
    private var retentionActive=false
    private var legacyMutation=false
    private var clearActive=false
    private class CatalogLease(val stop:NativePhotoCancellation,val done:CountDownLatch=CountDownLatch(1))
    private var externalCatalog:CatalogLease?=null

    // A video job can refresh the catalogue, but never alongside the photo
    // coordinator, legacy writer, retention handoff or explicit clear.
    @Synchronized fun beginExternalCatalog(stop:NativePhotoCancellation):Boolean {
        if(!NativePhotoQueueFeature.ENABLED||externalCatalog!=null||legacyMutation||retentionActive||
            clearActive||active?.done?.count?.let{it!=0L}==true)return false
        externalCatalog=CatalogLease(stop)
        return true
    }
    @Synchronized fun endExternalCatalog(stop:NativePhotoCancellation){
        val lease=externalCatalog?.takeIf{it.stop===stop}?:return
        externalCatalog=null;lease.done.countDown()
    }
    private const val DEVICE_OWNER="native-device"

    // Exclusive against the actual write (not just a UI precheck).
    @Synchronized fun beginLegacyCatalogMutation():Boolean {
        val run=active
        if(legacyMutation||clearActive||externalCatalog!=null||run?.deviceOwned==true&&run.done.count!=0L)return false
        legacyMutation=true
        return true
    }
    @Synchronized fun endLegacyCatalogMutation(){legacyMutation=false}

    @Synchronized fun beginClear():Boolean {
        if(clearActive)return false
        clearActive=true
        active?.stop?.cancel();externalCatalog?.stop?.cancel()
        return true
    }
    @Synchronized fun endClear(){clearActive=false}
    @Synchronized fun cancelLegacy(){active?.takeIf{!it.deviceOwned}?.stop?.cancel()}
    @Synchronized fun deviceTicket():String?=active?.takeIf{it.deviceOwned}?.ticket
    @Synchronized fun deviceTicketFor(witness:String):String?=active?.takeIf{it.deviceOwned&&it.deviceWitness==witness}?.ticket
    fun deviceStatus(ticket:String):JSONObject?=status(DEVICE_OWNER,ticket)
    fun pauseDevice(ticket:String):Boolean=pause(DEVICE_OWNER,ticket)


    // Handoff exclusively owns staging/repair cleanup. Afterwards both flows
    // use the same synchronized NativePhotoStore commit; no competing writer.
    @Synchronized fun beginRetention():Boolean {
        val run=active
        if(!NativePhotoQueueFeature.ENABLED || retentionActive ||
            clearActive || externalCatalog!=null || run!=null&&run.done.count!=0L&&!run.handoffComplete ||
            run?.deviceOwned==true&&run.done.count!=0L)return false
        retentionActive=true
        return true
    }
    @Synchronized fun endRetention() { retentionActive=false }

    @Synchronized fun start(context:Context,owner:String,ticket:String,
                           expected:NativePhotoStore.PhotoCatalog,wifiOnly:Boolean,current:()->Boolean):Boolean {
        if(!NativePhotoQueueFeature.ENABLED || !current() || !ticket.matches(Regex("[a-f0-9-]{36}")))return false
        val old=active
        if(retentionActive || old!=null&&old.done.count!=0L || legacyMutation || clearActive || externalCatalog!=null)return false
        val app=context.applicationContext
        val session=Session(owner,ticket)
        active=session
        executor.execute {
            try {
                val store=NativePhotoStore.get(app)
                val prefs=checkNotNull(NativeOfflinePreferences.read(app))
                val network=NativeOfflineNetwork(app)
                // Web session is checked once at trusted admission only. It is
                // not the credential of the native download motor.
                val binding=checkNotNull(NativeOfflineAccess.currentBinding(app))
                val grant=checkNotNull(NativeOfflineAccess.read(app))
                check(current() && session.stop.running() && store.photoCatalog()==expected &&
                    prefs.enabled && (!wifiOnly||prefs.autoWifi&&network.onWifi()) &&
                    network.connectionIdentity()!=null && grant.allows(expected,binding))
                val auth=NativePhotoRunSession.open(app,expected,grant,network,wifiOnly,session.stop,current)
                    ?:error("native_session_unconfirmed")
                check(current() && session.stop.running() && auth.isCurrent(app,expected,network))
                // In enabled builds all legacy bridge photo writers/repair
                // workers are denied before this point. Clear only staging
                // and old repair tickets, not a single committed photo.
                NativePhotoRepairScheduler.cancel(app)
                store.pauseRepairs()
                check(NativePhotoChunkTransfer.clearStaging(app))
                session.handoffComplete=true
                session.result=NativePhotoQueue.run(app,expected,wifiOnly,session.stop,auth,current) { session.progress=it }
            } catch(_:Exception) {
                session.result=NativePhotoQueue.Result("paused",session.progress,"handoff_unconfirmed")
            } finally {
                session.done.countDown()
            }
        }
        return true
    }
    /** Native screen owns an independent process-local ticket, not a page
     * generation. Reopening an Activity may observe or pause the same run. */
    @Synchronized fun startDevice(context:Context,ticket:String,wifiOnly:Boolean):Boolean {
        if(!NativePhotoQueueFeature.ENABLED||!ticket.matches(Regex("[a-f0-9-]{36}")))return false
        val old=active
        if(retentionActive||legacyMutation||clearActive||externalCatalog!=null||old!=null&&old.done.count!=0L)return false
        val app=context.applicationContext
        val witness=NativeDeviceCredential.recordWitness(app)?:return false
        val session=Session(DEVICE_OWNER,ticket,deviceOwned=true,deviceWitness=witness)
        active=session
        executor.execute {
            try {
                val store=NativePhotoStore.get(app)
                val network=NativeOfflineNetwork(app)
                // First sync (or an explicit local-copy release) may have no
                // catalog proof yet. Only the native authenticated refresh
                // below may issue one; a credential alone never admits reads.
                fun current()=session.stop.running()&&NativeDeviceCredential.recordWitness(app)==witness&&
                    NativeOfflinePreferences.read(app)?.let{it.enabled&&(!wifiOnly||it.autoWifi)}==true
                check(current()&&network.connectionIdentity()!=null&&(!wifiOnly||network.onWifi()))
                val refreshed=NativeCatalogBootstrap.refreshForQueue(app,wifiOnly,session.stop,::current)
                    ?:error("native_catalog_unconfirmed")
                val catalog=checkNotNull(store.photoCatalog())
                val admitted=checkNotNull(NativeOfflineAccess.nativeReaderProof(app))
                check(admitted.credentialWitness==witness&&current())
                val auth=NativePhotoRunSession.fromDevice(app,catalog,admitted,network,refreshed.session,wifiOnly)
                    ?:error("native_session_unconfirmed")
                check(current()&&auth.isCurrent(app,catalog,network))
                NativePhotoRepairScheduler.cancel(app)
                store.pauseRepairs()
                check(NativePhotoChunkTransfer.clearStaging(app))
                session.handoffComplete=true
                session.result=NativePhotoQueue.run(app,catalog,wifiOnly,session.stop,auth,::current){session.progress=it}
            }catch(_:Exception){
                session.result=NativePhotoQueue.Result("paused",session.progress,"native_refresh_unconfirmed")
            }finally{session.done.countDown()}
        }
        return true
    }

    @Synchronized fun status(owner:String,ticket:String):JSONObject? {
        val session=active?.takeIf{it.owner==owner&&it.ticket==ticket}?:return null
        val result=session.result.takeIf{session.done.count==0L}
        val p=result?.progress?:session.progress
        return JSONObject().put("ok",true).put("runId",ticket).put("state",result?.state?:"running")
            .put("reason",result?.reason?:JSONObject.NULL).put("pauseRequested",result==null&&!session.stop.running()).put("total",p.total)
            .put("attempted",p.attempted).put("confirmed",p.confirmed)
            .put("missing",p.missing).put("unverified",p.unverified)
            .put("causes",JSONObject(p.causes))
            .put("qualityTotal",p.qualityTotal).put("qualityAttempted",p.qualityAttempted)
            .put("qualityConfirmed",p.qualityConfirmed).put("qualityActive",p.qualityActive)
            .put("overview",p.overview?.let { JSONObject().put("photoCount",it.photoCount)
                .put("thumbnailsReady",it.thumbnailsReady).put("previewsReady",it.previewsReady)
                .put("storedBytes",it.storedBytes) }?:JSONObject.NULL)
    }
    @Synchronized fun pause(owner:String,ticket:String):Boolean {
        val session=active?.takeIf{it.owner==owner&&it.ticket==ticket}?:return false
        session.stop.cancel()
        return true
    }
    @Synchronized fun cancelOwner(owner:String) {
        active?.takeIf{it.owner==owner}?.stop?.cancel()
    }
    @Synchronized fun cancelAll() { active?.stop?.cancel();externalCatalog?.stop?.cancel() }

    /** Only on bridge IO, never UI. No clear may proceed if the worker
     * has not acknowledged termination. */
    fun cancelAndAwait():Boolean {
        val waits=synchronized(this){
            listOfNotNull(active?.also{it.stop.cancel()}?.done,externalCatalog?.also{it.stop.cancel()}?.done)
        }
        return runCatching{waits.all{it.await(45,TimeUnit.SECONDS)}}.getOrDefault(false)
    }
}

