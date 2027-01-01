package com.havananice.cloud

import android.content.Context
import android.os.SystemClock
import java.util.UUID
import java.util.concurrent.atomic.AtomicReference

/** Serial, foreground candidate. The durable queue is the committed catalog
 * minus verified bodies; never persist a skip cursor or assume a download
 * completed from progress. No scheduler, bridge or UI calls this yet. */
internal object NativePhotoQueue {
    private val active=AtomicReference<NativePhotoCancellation?>(null)
    data class Overview(val photoCount:Int,val thumbnailsReady:Int,val previewsReady:Int,val storedBytes:Long) {
        fun replacePreview(from:Long,to:Long):Overview? =
            if(previewsReady>0&&from in 1..NativePhotoFiles.MAX_IMAGE_BYTES&&
                to in 1..NativePhotoFiles.MAX_IMAGE_BYTES&&storedBytes>=from)
                copy(storedBytes=storedBytes-from+to) else null

        fun include(kind:String,bytes:Long?):Overview? {
            if(bytes==null||bytes !in 1..NativePhotoFiles.MAX_IMAGE_BYTES)return null
            return when(kind) {
                "thumbnail" -> if(thumbnailsReady<photoCount)copy(thumbnailsReady=thumbnailsReady+1,storedBytes=storedBytes+bytes) else null
                "preview" -> if(previewsReady<photoCount)copy(previewsReady=previewsReady+1,storedBytes=storedBytes+bytes) else null
                else -> null
            }
        }
    }
    data class Progress(val total:Int,val attempted:Int,val confirmed:Int,val missing:Int,val unverified:Int,
                        val overview:Overview?=null,val qualityTotal:Int=0,val qualityAttempted:Int=0,
                        val qualityConfirmed:Int=0,val qualityActive:Boolean=false,
                        val causes:Map<String,Int> = emptyMap())
    data class Result(val state:String,val progress:Progress,val reason:String?)
    private val empty=Progress(0,0,0,0,0)

    /** Explicit caller runs on an IO thread and owns the same cancellation
     * handle for pause, logout, clear or generation change. */
    fun run(context:Context,expected:NativePhotoStore.PhotoCatalog,wifiOnly:Boolean,cancellation:NativePhotoCancellation,
            auth:NativePhotoRunSession,current:()->Boolean,emit:(Progress)->Unit):Result {
        if(!active.compareAndSet(null,cancellation))return Result("busy",empty,"active")
        val app=context.applicationContext
        var progress=empty
        var run:NativePhotoSyncJournal.Run?=null
        var budgetOwner:NativePhotoStore?=null
        var reason:String?=null
        var state="partial"
        val owner="native-photo-queue:"+UUID.randomUUID().toString()
        try {
            val store=NativePhotoStore.get(app)
            val network=NativeOfflineNetwork(app)
            val catalog=store.photoCatalog()?:return Result("paused",empty,"catalog")
            if(catalog!=expected)return Result("paused",empty,"catalog")
            fun authorized():Boolean=runCatching {
                val prefs=NativeOfflinePreferences.read(app)
                val journal=run
                cancellation.running() && current() && prefs?.enabled==true &&
                    (!wifiOnly||prefs?.autoWifi==true) && (!wifiOnly||network.onWifi()) &&
                    auth.isCurrent(app,catalog,network) && store.photoCatalog()==catalog &&
                    (journal==null||NativePhotoSyncJournal.read(app)==journal)
            }.getOrDefault(false)
            if(!authorized())return Result("paused",empty,"authorization")
            // No competing legacy ledger; an explicit future handoff is needed.
            val previous=NativePhotoSyncJournal.read(app)
            if(previous?.state=="running"&&!previous.owner.startsWith("native-photo-queue:"))
                return Result("busy",empty,"journal_running")
            // A previous candidate run without this process's active lease
            // was interrupted; reconstruct from disk, not its saved progress.
            // Planning iterates every row. Only cheap cancellation per row;
            // catalog digest and grant checked before and after the scan.
            fun scanning()=cancellation.running() && current()
            val retryNow=System.currentTimeMillis()
            val retry=if(wifiOnly)null else NativePhotoQualityRetry.read(app,retryNow)
            val plan=NativePhotoPlanner.plan(store,catalog,qualityAllowed=
                if(retry==null||retry.providerHeld(retryNow))null else {row,id,upgrade->
                    retry.allows(NativePhotoQualityRetry.key(row,id,upgrade),retryNow)
                },current=::scanning)
            if(!authorized())return Result("paused",empty,"authorization")
            val settings=checkNotNull(NativeOfflinePreferences.read(app))
            store.beginPhotoAdmissionBatch()
            budgetOwner=store
            if(store.photoUsage().quota!=settings.maxBytes)return Result("paused",empty,"quota_unconfirmed")
            if(!authorized())return Result("paused",empty,"authorization")
            run=NativePhotoSyncJournal.start(app,catalog,owner).first
            progress=Progress(plan.pending.size,0,0,0,0,Overview(plan.photos,plan.thumbnailsReady,plan.previewsReady,plan.storedBytes))
            runCatching{emit(progress)}
            var lastEmit=SystemClock.elapsedRealtime()
            val transfer=NativePhotoTransfer(app)
            val pendingRetry=NativePhotoQualityRetry.read(app,retryNow,pending=true)
                ?:throw IllegalStateException("pending_retry_unconfirmed")
            // Isolate a failing source class (provider, representation, proof).
            // A 404 is file-specific; a long streak or rejected proof opens
            // only that lane. Remaining lanes still run in this same session.
            val lanes=NativePhotoLaneGuard()
            fun cause(row:NativePhotoPendingPlan.Row,identity:NativePhotoIdentity,reason:String){
                val provider=when{row.source.provider=="drime"||identity.accountId=="drime:primary"||row.key.startsWith("drime:")->"drime";row.source.provider==null||row.source.provider=="google-drive"->"google";else->"other"}
                val key="$provider.${identity.kind}.$reason"
                progress=progress.copy(causes=progress.causes+(key to ((progress.causes[key]?:0)+1)))
            }
            val deferred=LinkedHashMap<String,Long>()
            fun flushDeferred():Boolean {
                if(deferred.isEmpty())return true
                if(!authorized()||!NativePhotoQualityRetry.deferPending(app,deferred))return false
                deferred.clear()
                return true
            }
            fun deferSource(key:String,delay:Long):Boolean {
                deferred[key]=delay
                return deferred.size<16||flushDeferred()
            }
            // Only explicit sync admits quality upgrades. The automatic Wi-Fi
            // path must not retry optional missing derivatives in a loop.
            // Give normal missing copies first priority, then one bounded
            // tranche after 64 reviewed tasks or when ordinary work is done.
            var qualityRun=false
            fun improveQuality():String? {
                if(qualityRun||wifiOnly||plan.upgrades.isEmpty())return null
                qualityRun=true
                progress=progress.copy(qualityTotal=plan.upgrades.size,qualityActive=true)
                runCatching{emit(progress)}
                try {
                    for((identity,upgrade) in plan.upgrades){
                        if(!authorized())return "authorization"
                        val row=checkNotNull(plan.rows[identity.mediaKey])
                        val retryKey=NativePhotoQualityRetry.key(row,identity,upgrade)
                        val outcome=transfer.copy(plan,catalog,identity,wifiOnly,cancellation,auth,::authorized,qualityUpgrade=true)
                        progress=progress.copy(qualityAttempted=progress.qualityAttempted+1)
                        when(outcome){
                            NativePhotoTransfer.Outcome.STORED->{
                                progress=progress.copy(qualityConfirmed=progress.qualityConfirmed+1,
                                    overview=progress.overview?.replacePreview(upgrade.from.bytes,upgrade.to.bytes))
                            }
                            NativePhotoTransfer.Outcome.LIMITED->{
                                if(authorized())NativePhotoQualityRetry.defer(app,retryKey,NativePhotoQualityRetry.TEMPORARY_MS,providerHold=true)
                                return outcome.name.lowercase()
                            }
                            NativePhotoTransfer.Outcome.UNAUTHORIZED,NativePhotoTransfer.Outcome.PAUSED->return outcome.name.lowercase()
                            NativePhotoTransfer.Outcome.CAPACITY->break
                            NativePhotoTransfer.Outcome.FAILED->{
                                // A write acknowledgement may be uncertain.
                                // Never publish a guessed physical byte total.
                                progress=progress.copy(overview=null)
                                if(authorized())NativePhotoQualityRetry.defer(app,retryKey,NativePhotoQualityRetry.TEMPORARY_MS)
                                break
                            }
                            NativePhotoTransfer.Outcome.MISSING,NativePhotoTransfer.Outcome.UNVERIFIED_SOURCE->{
                                // Skip this descriptor before selecting the next
                                // run's tranche. Other candidates remain eligible.
                                if(!authorized()||!NativePhotoQualityRetry.defer(app,retryKey,NativePhotoQualityRetry.MISSING_MS))break
                            }
                            else->Unit
                        }
                        runCatching{emit(progress)}
                    }
                } finally {
                    progress=progress.copy(qualityActive=false)
                    runCatching{emit(progress)}
                }
                return null
            }
            // Empty catalog is a hold, not an instruction to clear files.
            if(plan.photos==0)reason="empty_catalog"
            else for(identity in plan.pending){
                if(!authorized()){state="paused";reason="authorization";break}
                val row=checkNotNull(plan.rows[identity.mediaKey])
                val source=NativePhotoSourcePolicy.resolve(row,identity)
                val retryKey=NativePhotoQualityRetry.pendingKey(identity,source)
                val lane=listOf(identity.accountId,row.source.provider?: "google-drive",identity.kind,
                    if(source.google!=null)"google" else if(source.hasProof())"stored" else if(source.legacyGrid!=null)"grid" else "no-proof").joinToString("|")
                val cooldown=!pendingRetry.allows(retryKey,System.currentTimeMillis())
                if(cooldown||!lanes.allow(lane)){
                    progress=progress.copy(attempted=progress.attempted+1,unverified=progress.unverified+1)
                    cause(row,identity,if(cooldown)"cooldown" else "held")
                    val now=SystemClock.elapsedRealtime()
                    if(now-lastEmit>=800){runCatching{emit(progress)};lastEmit=now}
                    continue
                }
                val outcome=transfer.copy(plan,catalog,identity,wifiOnly,cancellation,auth,::authorized)
                progress=progress.copy(attempted=progress.attempted+1)
                when(outcome){
                    NativePhotoTransfer.Outcome.READY,NativePhotoTransfer.Outcome.STORED->{
                        // Each pending identity occurs once. GRID outcomes intentionally do
                        // not count as an official photo. Physical scan reconciles on finish.
                        val overview=progress.overview?.include(identity.kind,store.confirmedTransferBytes(identity))
                        progress=progress.copy(confirmed=progress.confirmed+1,overview=overview);lanes.success(lane)
                    }
                    NativePhotoTransfer.Outcome.GRID_READY,NativePhotoTransfer.Outcome.GRID_STORED->{
                        // Useful display view only: the official photo remains pending.
                        progress=progress.copy(unverified=progress.unverified+1);lanes.success(lane)
                        cause(row,identity,"grid")
                        // A recovered original-locator grid is visible offline
                        // but does not certify the missing stored derivative.
                        if(source.hasProof()&&!deferSource(retryKey,NativePhotoQualityRetry.MISSING_MS)){reason="retry_unconfirmed";break}
                    }
                    NativePhotoTransfer.Outcome.MISSING,NativePhotoTransfer.Outcome.GRID_UNAVAILABLE->{
                        progress=progress.copy(missing=progress.missing+1)
                        cause(row,identity,"missing")
                        lanes.missing(lane)
                        if(!deferSource(retryKey,NativePhotoQualityRetry.MISSING_MS)){reason="retry_unconfirmed";break}
                    }
                    NativePhotoTransfer.Outcome.UNVERIFIED_SOURCE->{
                        progress=progress.copy(unverified=progress.unverified+1)
                        // A missing local proof costs no remote request. A failed
                        // remote attestation, however, is a reason to throttle.
                        if(source.hasProof()||source.legacyGrid!=null){
                            cause(row,identity,"rejected")
                            lanes.rejected(lane)
                            if(!deferSource(retryKey,NativePhotoQualityRetry.TEMPORARY_MS)){reason="retry_unconfirmed";break}
                        } else cause(row,identity,"noProof")
                    }
                    else->{
                        if(outcome==NativePhotoTransfer.Outcome.FAILED)cause(row,identity,"failed")
                        state="paused";reason=outcome.name.lowercase();break
                    }
                }
                // Persist exact rejections before leaving a lane suspended.
                if(lanes.held(lane)&&!flushDeferred()){reason="retry_unconfirmed";break}
                if(progress.attempted>=64&&!lanes.anyHeld()){
                    val hold=improveQuality()
                    if(hold!=null){state="paused";reason=hold;break}
                }
                val now=SystemClock.elapsedRealtime()
                if(now-lastEmit>=800){runCatching{emit(progress)};lastEmit=now}
            }
            if(authorized()&&!flushDeferred()&&reason==null)reason="retry_unconfirmed"
            if(reason==null&&plan.photos>0&&!lanes.anyHeld()){
                improveQuality()?.let{state="paused";reason=it}
            }
            if(reason==null){
                // Completion is an independent physical plan, not the counter.
                if(!authorized()){state="paused";reason="authorization"}
                else if(plan.photos>0&&progress.confirmed==progress.total){
                    val finalPlan=NativePhotoPlanner.plan(store,catalog,qualityAllowed=null,current=::scanning)
                    if(authorized()&&finalPlan.photos==plan.photos&&finalPlan.pending.isEmpty()&&
                        NativeOfflinePreferences.markPhotoComplete(app,::authorized)){
                        progress=progress.copy(overview=Overview(finalPlan.photos,finalPlan.thumbnailsReady,
                            finalPlan.previewsReady,finalPlan.storedBytes))
                        state="complete"
                    } else reason="verification_pending"
                } else reason="pending"
            }
        } catch(_:Exception) {
            state=if(cancellation.running())"partial" else "paused"
            reason="interrupted"
        } finally {
            // A lost ACK or interrupted write never changes receipts. A stale
            // owner cannot finish a replacement run.
            run?.let { ledger ->
                val finished=runCatching { NativePhotoSyncJournal.finish(app,ledger.id,owner,state,
                    NativePhotoStore.get(app).photoCatalog()) }.getOrNull()
                if(finished==null){state="partial";reason="journal_unconfirmed"}
                else state=finished.state
            }
            budgetOwner?.endPhotoAdmissionBatch()
            runCatching{emit(progress)}
            active.compareAndSet(cancellation,null)
        }
        return Result(state,progress,reason)
    }
}
