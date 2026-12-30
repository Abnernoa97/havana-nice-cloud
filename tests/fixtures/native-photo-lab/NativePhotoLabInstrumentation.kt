package com.havananice.cloud

import android.Manifest
import android.app.Activity
import android.app.Instrumentation
import android.content.Context
import android.content.Intent
import android.webkit.WebView
import android.view.ViewGroup
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.os.Bundle
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID

/** Copied ONLY into the disposable lab archive. No real accounts, credentials,
 * media files, WebView app or network. The same private SQLite/files are used
 * across two Android process invocations on the emulator. */
class NativePhotoLabInstrumentation : Instrumentation() {
    private var phase=""
    private var benchOutput=""
    override fun onCreate(arguments:Bundle?) {
        super.onCreate(arguments)
        phase=arguments?.getString("phase").orEmpty()
        start()
    }
    override fun onStart() {
        try {
            val app=targetContext.applicationContext
            check(app.packageName=="com.havananice.cloud.snlab")
            check(AppConfig.BASE_URL=="https://native-photo-lab.invalid")
            check(app.checkSelfPermission(Manifest.permission.INTERNET)==PackageManager.PERMISSION_DENIED)
            check(NativePhotoQueueFeature.ENABLED)
            when(phase){
                "seed" -> seed(app)
                "reopen" -> reopen(app)
                "queue" -> queue(app)
                "queue-reopen" -> queueReopen(app)
                "native-sync-ui" -> nativeSyncUi(app)
                "bench-seed" -> benchSeed(app)
                "bench-read" -> benchRead(app)
                "media-read" -> mediaRead(app)
                "original-grant" -> originalGrant(app)
                "original-player" -> originalPlayer(app)
                "original-reopen" -> originalReopen(app)
                "library-seed" -> librarySeed(app)
                "library-reopen" -> libraryReopen(app)
                "library-ui" -> libraryUi(app)
                "library-startup" -> libraryStartup(app)
                "library-video-seed" -> libraryVideoSeed(app)
                "library-video-ui" -> libraryVideoUi(app)
                "library-video-reopen" -> libraryVideoReopen(app)
                "library-folders" -> libraryFolders(app)
                "library-web-loss-seed" -> libraryWebLossSeed(app)
                "library-web-loss-reopen" -> libraryWebLossReopen(app)
                "native-catalog-bootstrap" -> nativeCatalogBootstrap(app)
                "native-device-authority" -> nativeDeviceAuthority(app)
                "native-video-authority" -> nativeVideoAuthority(app)
                "native-enrollment" -> nativeEnrollment(app)
                "native-enrollment-ui" -> nativeEnrollmentUi(app)
                else -> error("unknown phase")
            }
            finish(Activity.RESULT_OK,Bundle().apply{putString("stream","SN04E4B_LAB_OK:$phase\n"+benchOutput)})
        } catch(error:Throwable) {
            finish(Activity.RESULT_CANCELED,Bundle().apply{putString("stream","SN04E4B_LAB_FAIL:$phase\n"+error.stackTraceToString())})
        }
    }
    private val official=NativePhotoIdentity("drime:primary","drime:1","r1","thumbnail")
    private val legacy=NativePhotoIdentity("drime:primary","drime:3","r1","thumbnail")
    private val cover=NativePhotoIdentity("drime:primary","drime:5","r1","thumbnail")
    private val quota=2L*1024*1024*1024

    private fun jpeg(edge:Int=16,color:Int=android.graphics.Color.BLUE):ByteArray {
        val bitmap=Bitmap.createBitmap(edge,edge,Bitmap.Config.ARGB_8888)
        try {
            bitmap.eraseColor(color)
            return ByteArrayOutputStream().use{
                check(bitmap.compress(Bitmap.CompressFormat.JPEG,90,it))
                it.toByteArray()
            }
        } finally { bitmap.recycle() }
    }
    private fun row(id:NativePhotoIdentity,mime:String,body:ByteArray?,derivative:String?):JSONObject =
        JSONObject().put("accountId",id.accountId).put("key",id.mediaKey).put("uploadedAt",id.revision)
            .put("mimeType",mime).put("storageProvider","drime").put("remoteId",id.mediaKey.substringAfter(':'))
            .put("remoteHash","original_"+id.mediaKey.substringAfter(':')).put("size",1000).apply {
                if(body!=null&&derivative!=null)put("drimeThumbnail",JSONObject().put("remoteId",derivative)
                    .put("remoteHash","small_"+derivative).put("size",body.size).put("sha256",NativePhotoFiles.sha256(body)))
            }
    private fun request(id:NativePhotoIdentity,mode:String,body:ByteArray,proof:String?=null)=
        JSONObject().put("accountId",id.accountId).put("key",id.mediaKey).put("revision",id.revision)
            .put("mode",mode).put("mime","image/jpeg").put("bytes",body.size)
            .put("data",android.util.Base64.encodeToString(body,android.util.Base64.NO_WRAP)).apply{
                if(proof!=null)put("proof",proof)
            }
    private fun count(store:NativePhotoStore):Int {
        val page=store.verifiedPhotoPage("",32)
        check(page.done)
        for (row in page.rows.filter { it.kind == "preview" }) {
            val identity=NativePhotoIdentity(row.accountId,row.key,row.revision,row.kind)
            val body=checkNotNull(store.openVerified(identity)).use { it.readBytes() }
            check(row.bytes==body.size.toLong()&&row.sha256==NativePhotoFiles.sha256(body))
        }
        return page.rows.size
    }

    private fun seed(app:Context) {
        val store=NativePhotoStore.get(app)
        check(store.photoUsage().used==0L&&count(store)==0)
        NativeOfflinePreferences.initialize(app,null){NativeOfflinePreferences.State(true,false,quota,null)}
        check(store.setPhotoQuota(quota)==quota)
        val jpeg=jpeg()
        val display=jpeg(128,android.graphics.Color.RED)
        val displaySha=NativePhotoFiles.sha256(display)
        val rows=JSONArray().put(row(official,"image/jpeg",jpeg,"2")
            .put("sha256Checksum","a".repeat(64))
            .put("drimeDisplayPreview",JSONObject().put("remoteId","7").put("remoteHash","screen_7")
                .put("size",display.size).put("sha256",displaySha).put("width",128).put("height",128)))
            .put(row(legacy,"image/jpeg",null,null)).put(row(cover,"video/mp4",jpeg,"6"))
        val catalogBytes=JSONObject().put("accounts",JSONArray().put(JSONObject().put("id","drime:primary")))
            .put("folders",JSONArray()).put("items",rows)
            .put("catalogIntegrity",JSONObject().put("revision","lab").put("consistent",true)
                .put("accounts",1).put("folders",0).put("items",3)).toString().toByteArray(Charsets.UTF_8)
        check(store.savePhotoCatalog(listOf(catalogBytes),"\"hn-catalog-lab\"",NativePhotoFiles.sha256(catalogBytes)))
        val catalog=checkNotNull(store.photoCatalog())
        val parsed=NativePhotoPlanner.catalogRows(store,catalog){true}
        val gridRow=parsed.single{it.key==legacy.mediaKey}
        val grid=checkNotNull(NativeThumbnailRetentionPolicy.gridIdentity(gridRow))
        val proof=checkNotNull(NativeThumbnailRetentionPolicy.gridProof(gridRow))
        val owner=NativeThumbnailRetention()
        val ticket=UUID.randomUUID().toString()
        check(NativePhotoQueueController.beginRetention())
        try {
            check(!NativePhotoQueueController.beginRetention())
            check(!NativePhotoQueueController.start(app,"lab",ticket,catalog,false){true})
            fun accept(id:NativePhotoIdentity,mode:String,body:ByteArray,proof:String?=null,current:Boolean=true)=
                owner.accept(store,catalog,request(id,mode,body,proof),{current},{current}).getString("state")
            check(accept(official,"drime",jpeg)=="stored")
            check(accept(official,"drime",jpeg)=="present")
            check(accept(legacy,"grid",jpeg,proof)=="stored")
            check(accept(cover,"drime",jpeg)=="stored")
            check(accept(official.copy(revision="wrong"),"drime",jpeg)=="denied")
            check(accept(official,"drime",jpeg,current=false)=="retry")
            check(count(store)==3&&store.openVerified(grid)?.use{true}==true)
        } finally { NativePhotoQueueController.endRetention() }
        // Same native staging+transaction path as the transfer, using only JPEG
        // generated in this test. An interrupted or revoked write cannot commit.
        val temp=File.createTempFile("snlab",".tmp",app.cacheDir)
        try {
            val expected=NativePhotoSourcePolicy.Expected(jpeg.size.toLong(),NativePhotoFiles.sha256(jpeg))
            val receipt=NativePhotoTransfer.stage(temp,ByteArrayInputStream(jpeg),expected.bytes,expected.bytes,
                "image/jpeg",expected,{true},{true})
            check(temp.inputStream().use{store.importVerified(official.copy(kind="preview"),"image/jpeg",receipt.bytes,receipt.sha,it)})
            check(!ByteArrayInputStream(jpeg).use{store.importVerified(legacy.copy(kind="preview"),"image/jpeg",expected.bytes,expected.sha,it,stillAuthorized={false})})
        } finally { temp.delete() }
        check(count(store)==4)
        val plan=NativePhotoPlanner.plan(store,catalog){true}
        check(plan.photos==2&&plan.thumbnailsReady==1&&plan.previewsReady==1&&plan.pending.size==2)
        check(plan.pending.all{it.mediaKey==legacy.mediaKey})
        // Exact upgrade is a compare-and-swap: wrong input, revoked lease,
        // stale catalog and generic import all preserve the prior small view.
        val preview=official.copy(kind="preview")
        fun currentSha()=checkNotNull(store.openVerified(preview)).use{NativePhotoFiles.sha256(it.readBytes())}
        val smallSha=NativePhotoFiles.sha256(jpeg)
        val beforeUsage=store.photoUsage().used
        fun attempt(body:ByteArray=display,active:()->Boolean={true},p:NativePhotoPendingPlan.Plan=plan)=
            ByteArrayInputStream(body).use{store.upgradeVerifiedPreview(p,catalog,preview,it,active)}
        check(!attempt(jpeg)&&currentSha()==smallSha)
        check(!attempt(active={false})&&currentSha()==smallSha)
        check(!attempt(p=plan.copy(catalogSha="f".repeat(64)))&&currentSha()==smallSha)
        check(!ByteArrayInputStream(display).use{store.importVerified(preview,"image/jpeg",display.size.toLong(),displaySha,it)})
        check(currentSha()==smallSha&&store.photoUsage().used==beforeUsage)
        // Revoke after the new body has been read, before receipt commit.
        var readBody=false
        val revoked=object:ByteArrayInputStream(display){
            override fun read(b:ByteArray,off:Int,len:Int):Int {
                val n=super.read(b,off,len)
                if(n>0)readBody=true
                return n
            }
        }
        check(!revoked.use{store.upgradeVerifiedPreview(plan,catalog,preview,it,{!readBody})})
        check(readBody&&currentSha()==smallSha&&store.photoUsage().used==beforeUsage)
        check(attempt()&&currentSha()==displaySha&&count(store)==4)
        check(store.photoUsage().used==beforeUsage-jpeg.size+display.size)
        check(!attempt()&&currentSha()==displaySha)
        check(checkNotNull(store.openVerified(official)).use{NativePhotoFiles.sha256(it.readBytes())}==smallSha)
        // Flag-on controller admission is exercised; missing grant/credential
        // and disabled network must pause, never contact any backend.
        NativeDeviceCredential.revoke(app)
        NativeOfflineAccess.revoke(app)
        check(NativePhotoQueueController.start(app,"lab",ticket,catalog,false){true})
        check(NativePhotoQueueController.pause("lab",ticket))
        check(NativePhotoQueueController.cancelAndAwait())
        check(NativePhotoQueueController.status("lab",ticket)?.getString("state")=="paused")
        check(count(store)==4)
        NativePhotoSyncJournal.start(app,catalog,"native-photo-queue:lab-before-stop")
        // Intentionally persist a running ledger; the next phase executes in
        // a new process after adb force-stop, and must reconstruct from disk.
    }

    private val google=NativePhotoIdentity("google:lab","g-lab","r2","thumbnail")
    private fun awaitQueue(ticket:String):JSONObject {
        repeat(600){
            val state=checkNotNull(NativePhotoQueueController.status("queue-lab",ticket))
            if(state.getString("state")!="running")return state
            Thread.sleep(50)
        }
        error("native queue timed out")
    }

    private fun queue(app:Context) {
        val store=NativePhotoStore.get(app)
        check(count(store)==0&&store.photoCatalog()==null)
        check(NativeOfflinePreferences.read(app)?.enabled==true)
        check(store.setPhotoQuota(quota)==quota)
        val body=jpeg()
        val googleRow=JSONObject().put("accountId",google.accountId).put("key",google.mediaKey)
            .put("storageProvider","google-drive").put("remoteId","gremote")
            .put("mimeType","image/jpeg").put("driveModifiedAt",google.revision).put("uploadedAt","r1")
        val rows=JSONArray().put(row(official,"image/jpeg",body,"2")).put(googleRow)
        val data=JSONObject().put("accounts",JSONArray().put(JSONObject().put("id",official.accountId))
            .put(JSONObject().put("id",google.accountId))).put("folders",JSONArray()).put("items",rows)
            .put("catalogIntegrity",JSONObject().put("revision","queue-lab").put("consistent",true)
                .put("accounts",2).put("folders",0).put("items",2)).toString().toByteArray(Charsets.UTF_8)
        check(store.savePhotoCatalog(listOf(data),"\"hn-catalog-queue-lab\"",NativePhotoFiles.sha256(data)))
        var catalog=checkNotNull(store.photoCatalog())
        NativePhotoLabNetwork.jpeg=body
        NativePhotoLabNetwork.enabled=true
        NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
        NativeOfflineAccess.authorize(app,catalog)
        fun run(automatic:Boolean=false):JSONObject {
            val ticket=UUID.randomUUID().toString()
            check(NativePhotoQueueController.start(app,"queue-lab",ticket,catalog,automatic){true})
            return awaitQueue(ticket)
        }
        try {
            // An old server can issue a valid cookie, but not a queue protocol
            // witness. The real run must pause before the first media request.
            NativePhotoLabNetwork.protocol=false
            check(run().getString("state")=="paused")
            check(NativePhotoLabNetwork.calls.toList()==listOf("auth")&&count(store)==0)
            // One valid Drime copy committed, followed by a provider rate limit.
            NativePhotoLabNetwork.protocol=true
            NativePhotoLabNetwork.googleLimited=true
            val limited=run()
            check(limited.getString("state")=="paused"&&limited.getString("reason")=="limited")
            check(limited.getInt("confirmed")==1&&count(store)==1)
            val limitedOverview=limited.getJSONObject("overview")
            val physicalLimited=NativePhotoPlanner.plan(store,catalog){true}
            check(limitedOverview.getInt("thumbnailsReady")==physicalLimited.thumbnailsReady&&
                limitedOverview.getInt("previewsReady")==physicalLimited.previewsReady&&
                limitedOverview.getLong("storedBytes")==physicalLimited.storedBytes)
            check(NativePhotoLabNetwork.calls.toList()==listOf("auth","auth","drime:1/thumbnail","g-lab/thumbnail"))
            check(NativeOfflinePreferences.read(app)?.lastSyncedAt==null)
            // Replan from physical receipts. Drime thumbnail must not be
            // downloaded twice; its preview can reuse the exact same digest.
            NativePhotoLabNetwork.googleLimited=false
            // Native device resumes partial sync, independent of the browser.
            check(NativeOfflineAccess.promoteLegacy(app))
            val localProof=checkNotNull(NativeOfflineAccess.nativeReaderProof(app))
            NativePhotoLabNetwork.forbidCookie=true
            NativePhotoLabNetwork.catalogStatus=304
            NativePhotoLabNetwork.catalogTag=catalog.etag
            NativePhotoLabNetwork.catalogExpectedTag=catalog.etag
            val nativeTicket=UUID.randomUUID().toString()
            check(NativePhotoQueueController.beginLegacyCatalogMutation())
            try{check(!NativePhotoQueueController.startDevice(app,nativeTicket,false))}
            finally{NativePhotoQueueController.endLegacyCatalogMutation()}
            val arrived=java.util.concurrent.CountDownLatch(1)
            val release=java.util.concurrent.CountDownLatch(1)
            NativePhotoLabNetwork.catalogArrived=arrived
            NativePhotoLabNetwork.catalogRelease=release
            val completed=try{
                check(NativePhotoQueueController.startDevice(app,nativeTicket,false))
                check(arrived.await(15,java.util.concurrent.TimeUnit.SECONDS))
                check(NativePhotoQueueController.deviceTicket()==nativeTicket)
                check(NativePhotoQueueController.deviceStatus(nativeTicket)?.getString("state")=="running")
                check(NativePhotoQueueController.status("queue-lab",nativeTicket)==null)
                check(!NativePhotoQueueController.startDevice(app,UUID.randomUUID().toString(),false))
                check(!NativePhotoQueueController.beginLegacyCatalogMutation())
                check(!NativePhotoQueueController.beginRetention())
                NativePhotoQueueController.cancelLegacy()
                release.countDown()
                var result=checkNotNull(NativePhotoQueueController.deviceStatus(nativeTicket))
                repeat(600){
                    if(result.getString("state")=="running"){
                        Thread.sleep(50)
                        result=checkNotNull(NativePhotoQueueController.deviceStatus(nativeTicket))
                    }
                }
                result
            }finally{
                release.countDown()
                NativePhotoLabNetwork.catalogArrived=null
                NativePhotoLabNetwork.catalogRelease=null
                NativePhotoLabNetwork.forbidCookie=false
            }
            check(NativeOfflineAccess.nativeReaderProof(app)==localProof)
            check(completed.getString("state")=="complete"&&completed.getInt("confirmed")==3)
            val completeOverview=completed.getJSONObject("overview")
            val physicalComplete=NativePhotoPlanner.plan(store,catalog){true}
            check(completeOverview.getInt("photoCount")==physicalComplete.photos&&
                completeOverview.getInt("thumbnailsReady")==physicalComplete.thumbnailsReady&&
                completeOverview.getInt("previewsReady")==physicalComplete.previewsReady&&
                completeOverview.getLong("storedBytes")==physicalComplete.storedBytes)
            check(NativePhotoLabNetwork.calls.toList()==listOf("auth","auth","drime:1/thumbnail","g-lab/thumbnail",
                "auth","bootstrap","g-lab/thumbnail","g-lab/preview"))
            check(count(store)==4&&store.photoUsage().reserved==0L)
            check(NativePhotoPlanner.plan(store,catalog){true}.pending.isEmpty())
            check(NativeOfflinePreferences.read(app)?.lastSyncedAt!=null)

            // No validated network: native sync pauses without touching the
            // old proof, completed receipts, or server.
            val beforeOffline=NativePhotoLabNetwork.calls.size
            NativePhotoLabNetwork.enabled=false
            NativePhotoLabNetwork.forbidCookie=true
            val offlineTicket=UUID.randomUUID().toString()
            check(NativePhotoQueueController.startDevice(app,offlineTicket,false))
            var offlineResult=checkNotNull(NativePhotoQueueController.deviceStatus(offlineTicket))
            repeat(600){if(offlineResult.getString("state")=="running"){
                Thread.sleep(50);offlineResult=checkNotNull(NativePhotoQueueController.deviceStatus(offlineTicket))
            }}
            check(offlineResult.getString("state")=="paused"&&count(store)==4)
            check(NativePhotoLabNetwork.calls.size==beforeOffline&&NativeOfflineAccess.nativeReaderProof(app)==localProof)
            NativePhotoLabNetwork.forbidCookie=false
            NativePhotoLabNetwork.enabled=true

            // Same photo revision later acquires an attested screen derivative.
            val display=jpeg(128,android.graphics.Color.RED)
            val displaySha=NativePhotoFiles.sha256(display)
            rows.getJSONObject(0).put("sha256Checksum","a".repeat(64))
                .put("drimeDisplayPreview",JSONObject().put("remoteId","7").put("remoteHash","screen_7")
                    .put("size",display.size).put("sha256",displaySha).put("width",128).put("height",128))
            val revised=JSONObject(String(data,Charsets.UTF_8)).put("items",rows)
            revised.getJSONObject("catalogIntegrity").put("revision","queue-quality")
            val revisedBytes=revised.toString().toByteArray(Charsets.UTF_8)
            check(store.savePhotoCatalog(listOf(revisedBytes),"\"hn-catalog-queue-quality\"",NativePhotoFiles.sha256(revisedBytes)))
            catalog=checkNotNull(store.photoCatalog())
            NativeOfflineAccess.authorize(app,catalog)
            NativePhotoLabNetwork.display=display
            val preview=official.copy(kind="preview")
            fun savedSha()=checkNotNull(store.openVerified(preview)).use{NativePhotoFiles.sha256(it.readBytes())}
            val oldSha=NativePhotoFiles.sha256(body)
            val before=store.photoUsage().used
            check(NativePhotoPlanner.plan(store,catalog){true}.upgrades.keys==setOf(preview))
            // Automatic Wi-Fi will not repeatedly probe an optional display.
            val prefs=checkNotNull(NativeOfflinePreferences.read(app))
            NativeOfflinePreferences.write(app,prefs.copy(autoWifi=true))
            var autoOffset=NativePhotoLabNetwork.calls.size
            check(run(automatic=true).getInt("qualityAttempted")==0)
            check(NativePhotoLabNetwork.calls.drop(autoOffset)==listOf("auth"))
            NativeOfflinePreferences.write(app,checkNotNull(NativeOfflinePreferences.read(app)).copy(autoWifi=false))
            // A full quota prevents the optional network request. The sparse
            // fixture is disposable lab data, never a provider file.
            val tight=32L*1024*1024
            val filler=File(app.filesDir,"hn_native_photo_copies_v1/quality-lab-capacity-fixture")
            try {
                check(store.setPhotoQuota(tight)==tight)
                NativeOfflinePreferences.write(app,checkNotNull(NativeOfflinePreferences.read(app)).copy(maxBytes=tight))
                java.io.RandomAccessFile(filler,"rw").use{it.setLength(tight-before)}
                autoOffset=NativePhotoLabNetwork.calls.size
                val full=run()
                check(full.getString("state")=="complete"&&full.getInt("qualityConfirmed")==0)
                check(NativePhotoLabNetwork.calls.drop(autoOffset)==listOf("auth"))
                check(savedSha()==oldSha)
            } finally {
                check(filler.delete())
                check(store.setPhotoQuota(quota)==quota)
                NativeOfflinePreferences.write(app,checkNotNull(NativeOfflinePreferences.read(app)).copy(maxBytes=quota))
            }
            check(store.photoUsage().used==before)
            // Missing optional display: no fallback request or duplicate count.
            NativePhotoLabNetwork.displayStatus=404
            var offset=NativePhotoLabNetwork.calls.size
            val missing=run()
            check(missing.getString("state")=="complete"&&missing.getInt("qualityAttempted")==1&&missing.getInt("qualityConfirmed")==0)
            check(savedSha()==oldSha&&store.photoUsage().used==before)
            check(NativePhotoLabNetwork.calls.drop(offset)==listOf("auth","drime:1/display"))
            val qualityPlan=NativePhotoPlanner.plan(store,catalog){true}
            val qualityKey=NativePhotoQualityRetry.key(qualityPlan.rows.getValue(preview.mediaKey),preview,qualityPlan.upgrades.getValue(preview))
            check(!checkNotNull(NativePhotoQualityRetry.read(app)).allows(qualityKey,System.currentTimeMillis()))
            offset=NativePhotoLabNetwork.calls.size
            check(run().getInt("qualityAttempted")==0)
            check(NativePhotoLabNetwork.calls.drop(offset)==listOf("auth"))
            // Simulate time beyond defer in the read policy without changing the
            // system clock. Clear only the synthetic lab retry record for the
            // next independent 429 scenario.
            val later=System.currentTimeMillis()+NativePhotoQualityRetry.MISSING_MS+1
            check(checkNotNull(NativePhotoQualityRetry.read(app,later)).allows(qualityKey,later))
            NativePhotoQualityRetry.clear(app)
            NativePhotoLabNetwork.displayStatus=429
            val limitedQuality=run()
            check(limitedQuality.getString("state")=="paused"&&limitedQuality.getString("reason")=="limited"&&savedSha()==oldSha)
            offset=NativePhotoLabNetwork.calls.size
            check(run().getInt("qualityAttempted")==0)
            check(NativePhotoLabNetwork.calls.drop(offset)==listOf("auth"))
            check(!checkNotNull(NativePhotoQualityRetry.read(app)).allows("d".repeat(64),System.currentTimeMillis()))
            NativePhotoQualityRetry.clear(app)
            NativePhotoLabNetwork.displayStatus=200
            offset=NativePhotoLabNetwork.calls.size
            val upgraded=run()
            check(upgraded.getString("state")=="complete"&&upgraded.getInt("confirmed")==0&&
                upgraded.getInt("qualityConfirmed")==1&&upgraded.getInt("qualityAttempted")==1)
            check(upgraded.getJSONObject("overview").getInt("previewsReady")==2)
            check(upgraded.getJSONObject("overview").getLong("storedBytes")==before-body.size+display.size)
            check(savedSha()==displaySha&&count(store)==4&&NativePhotoLabNetwork.calls.drop(offset)==listOf("auth","drime:1/display"))
            offset=NativePhotoLabNetwork.calls.size
            check(run().getInt("qualityAttempted")==0)
            check(NativePhotoLabNetwork.calls.drop(offset)==listOf("auth"))
            // Leave only a synthetic cooldown entry to verify persistence after
            // the runner's force-stop; it does not represent a saved body.
            check(NativePhotoQualityRetry.defer(app,"d".repeat(64),NativePhotoQualityRetry.MISSING_MS))
            benchOutput="SN09B3_NATIVE_QUEUE: one auth and one conditional catalog, physical resume, competing writers denied, offline hold, same local proof\n"
        } finally {
            NativePhotoQueueController.cancelAndAwait()
            NativePhotoLabNetwork.enabled=false
            NativePhotoLabNetwork.forbidCookie=false
            NativeDeviceCredential.revoke(app)
        }
    }
    private fun nativeSyncUi(app:Context){
        val store=NativePhotoStore.get(app)
        val before=checkNotNull(store.photoCatalog())
        check(count(store)==4)
        NativePhotoLabNetwork.enabled=true
        NativePhotoLabNetwork.protocol=true
        NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
        NativeOfflineAccess.authorize(app,before)
        check(NativeOfflineAccess.promoteLegacy(app))
        NativePhotoLabNetwork.forbidCookie=true
        NativePhotoLabNetwork.catalogStatus=304
        NativePhotoLabNetwork.catalogTag=before.etag
        NativePhotoLabNetwork.catalogExpectedTag=before.etag
        val arrived=java.util.concurrent.CountDownLatch(1)
        val release=java.util.concurrent.CountDownLatch(1)
        NativePhotoLabNetwork.catalogArrived=arrived
        NativePhotoLabNetwork.catalogRelease=release
        val gallery=startActivitySync(Intent(app,NativeOfflineLibraryActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as NativeOfflineLibraryActivity
        fun views(v:android.view.View):Sequence<android.view.View> = sequence {
            yield(v)
            if(v is ViewGroup)for(i in 0 until v.childCount)yieldAll(views(v.getChildAt(i)))
        }
        fun all()=views(gallery.window.decorView).toList()
        fun button(label:String)=all().filterIsInstance<android.widget.Button>()
            .singleOrNull{it.text.toString()==label&&it.isShown&&it.isEnabled}
        fun waitUntil(message:String,condition:()->Boolean){
            val deadline=android.os.SystemClock.elapsedRealtime()+25000
            do{
                var ready=false
                runOnMainSync{ready=condition()}
                if(ready)return
                Thread.sleep(100)
            }while(android.os.SystemClock.elapsedRealtime()<deadline)
            error(message)
        }
        fun click(label:String){
            waitUntil("native button unavailable: $label"){button(label)!=null}
            runOnMainSync{check(checkNotNull(button(label)).performClick())}
        }
        fun gridReady()=all().filterIsInstance<android.widget.GridView>()
            .singleOrNull()?.let{it.isShown&&it.count==2}==true
        try{
            click("Fotos")
            waitUntil("native photo grid unavailable"){gridReady()}
            click("Sincronizar fotos")
            check(arrived.await(15,java.util.concurrent.TimeUnit.SECONDS))
            click("Pausar")
            // Wait for cancellation to be acknowledged by the local control,
            // then release the intercepted request; no response can commit.
            waitUntil("pause was not requested"){
                NativePhotoQueueController.deviceTicket()?.let(NativePhotoQueueController::deviceStatus)
                    ?.optBoolean("pauseRequested")==true
            }
            release.countDown()
            waitUntil("paused state not rendered"){
                all().filterIsInstance<android.widget.TextView>()
                    .any{it.text.toString().startsWith("Sincronización pausada")}
            }
            check(store.photoCatalog()==before&&count(store)==4)
            val raw=ByteArrayOutputStream().apply{
                for(i in 0 until before.parts)write(checkNotNull(store.photoCatalogPart(i)))
            }.toByteArray()
            NativePhotoLabNetwork.catalogBody=JSONObject(String(raw,Charsets.UTF_8)).apply{
                getJSONObject("catalogIntegrity").put("revision","native-sync-ui")
            }.toString().toByteArray(Charsets.UTF_8)
            NativePhotoLabNetwork.catalogTag="\"hn-catalog-native-sync-ui\""
            NativePhotoLabNetwork.catalogStatus=200
            NativePhotoLabNetwork.catalogArrived=null
            NativePhotoLabNetwork.catalogRelease=null
            click("Sincronizar fotos")
            waitUntil("new catalog did not reopen in the native photo tab"){
                gridReady()&&all().filterIsInstance<android.widget.TextView>()
                    .any{it.text.toString().startsWith("Fotos sincronizadas")}
            }
            check(store.photoCatalog()?.etag==NativePhotoLabNetwork.catalogTag&&count(store)==4)
            NativePhotoLabNetwork.enabled=false
            waitUntil("local photos did not survive network loss"){gridReady()&&button("Sincronizar fotos")==null}
            runOnMainSync{
                check(all().none{it is WebView})
                check(all().filterIsInstance<android.widget.TextView>().any{it.text.toString()=="Fotos"})
            }
            check(NativePhotoLabNetwork.calls.toList()==listOf("auth","bootstrap","auth","bootstrap"))
            benchOutput="SN09B4_NATIVE_SYNC_UI: native button pause, 200 resume, two physical photos retained, same photo tab, no WebView or duplicate body\n"
        }finally{
            release.countDown()
            NativePhotoLabNetwork.catalogArrived=null
            NativePhotoLabNetwork.catalogRelease=null
            NativePhotoQueueController.cancelAndAwait()
            runOnMainSync{gallery.finish()}
            NativePhotoLabNetwork.forbidCookie=false
            NativePhotoLabNetwork.enabled=false
            NativeOfflineAccess.revoke(app)
            NativeDeviceCredential.revoke(app)
        }
    }

    private fun queueReopen(app:Context) {
        val store=NativePhotoStore.get(app)
        val catalog=checkNotNull(store.photoCatalog())
        check(!NativePhotoLabNetwork.enabled&&count(store)==4)
        for(id in listOf(official,official.copy(kind="preview"),google,google.copy(kind="preview")))
            check(store.openVerified(id)?.use{it.read()>=0}==true)
        val renewed=NativePhotoPlanner.plan(store,catalog){true}
        check(renewed.pending.isEmpty()&&renewed.upgrades.isEmpty())
        val officialRow=renewed.rows.getValue(official.mediaKey)
        val display=checkNotNull(officialRow.source.display)
        check(checkNotNull(store.openVerified(official.copy(kind="preview"))).use{NativePhotoFiles.sha256(it.readBytes())}==display.sha256)
        check(NativeOfflinePreferences.read(app)?.lastSyncedAt!=null)
        check(NativePhotoSyncJournal.read(app)?.state=="complete")
        check(!checkNotNull(NativePhotoQualityRetry.read(app)).allows("d".repeat(64),System.currentTimeMillis()))
        NativeOfflineAccess.revoke(app)
        NativePhotoSyncJournal.clear(app)
        check(checkNotNull(NativePhotoQualityRetry.read(app)).until.isEmpty())
        NativeOfflinePreferences.onClear(app,true)
        check(store.clearPilot()&&count(store)==0&&store.photoUsage().used==0L)
    }

    // Exactly 24 deterministic, distinct 192x192 synthetic JPEGs. No user
    // files and no provider request, then force-stop before measuring.
    private fun benchSeed(app:Context) {
        val store=NativePhotoStore.get(app)
        check(count(store)==0&&store.photoCatalog()==null)
        val rows=JSONArray()
        val accounts=JSONArray().put(JSONObject().put("id","drime:primary")).put(JSONObject().put("id","google:lab"))
        repeat(24){index->
            val account=if(index%2==0)"drime:primary" else "google:lab"
            val id=NativePhotoIdentity(account,"bench-"+index,"r1","thumbnail")
            val bitmap=Bitmap.createBitmap(192,192,Bitmap.Config.ARGB_8888)
            val random=java.util.Random(1000L+index)
            try {
                val pixels=IntArray(192*192){0xff000000.toInt() or random.nextInt(1 shl 24)}
                bitmap.setPixels(pixels,0,192,0,0,192,192)
                val body=ByteArrayOutputStream().use{
                    check(bitmap.compress(Bitmap.CompressFormat.JPEG,88,it))
                    it.toByteArray()
                }
                check(body.size in 4096..131072)
                val sha=NativePhotoFiles.sha256(body)
                check(ByteArrayInputStream(body).use{store.importVerified(id,"image/jpeg",body.size.toLong(),sha,it)})
                rows.put(JSONObject().put("accountId",account).put("key",id.mediaKey).put("uploadedAt",id.revision)
                    .put("mimeType","image/jpeg").put("labBytes",body.size).put("labSha",sha))
            } finally { bitmap.recycle() }
        }
        val catalog=JSONObject().put("accounts",accounts).put("folders",JSONArray()).put("items",rows)
            .put("catalogIntegrity",JSONObject().put("revision","bench-lab").put("consistent",true)
                .put("accounts",2).put("folders",0).put("items",24)).toString().toByteArray(Charsets.UTF_8)
        check(store.savePhotoCatalog(listOf(catalog),"\"hn-catalog-bench-lab\"",NativePhotoFiles.sha256(catalog)))
        check(count(store)==24&&store.photoUsage().reserved==0L)
    }
    /** Historical WebView diagnostics deliberately request legacy cloud
     * instead of relying on automatic navigation from the native launcher. */
    private fun openLegacyCloudForLab(activity:MainActivity){
        val deadline=android.os.SystemClock.elapsedRealtime()+20000
        fun views(v:android.view.View):Sequence<android.view.View> = sequence{
            yield(v)
            if(v is ViewGroup)for(i in 0 until v.childCount)yieldAll(views(v.getChildAt(i)))
        }
        do{
            var ready=false
            runOnMainSync{
                val all=views(activity.window.decorView).toList()
                ready=all.any{it is WebView}
                if(!ready)all.filterIsInstance<android.widget.Button>()
                    .firstOrNull{it.isShown&&it.isEnabled&&it.text.toString()=="Volver a la nube"}?.performClick()
            }
            if(ready)return
            Thread.sleep(100)
        }while(android.os.SystemClock.elapsedRealtime()<deadline)
        error("explicit legacy cloud surface unavailable")
    }

    private fun benchRead(app:Context) {
        val store=NativePhotoStore.get(app)
        check(!NativePhotoLabNetwork.enabled&&NativePhotoLabNetwork.calls.isEmpty())
        val catalog=checkNotNull(store.photoCatalog())
        check(catalog.etag=="\"hn-catalog-bench-lab\"")
        val items=JSONObject(String(checkNotNull(store.photoCatalogPart(0)),Charsets.UTF_8)).getJSONArray("items")
        val rows=JSONArray()
        repeat(items.length()){index->
            val item=items.getJSONObject(index)
            rows.put(JSONObject().put("accountId",item.getString("accountId")).put("key",item.getString("key"))
                .put("revision",item.getString("uploadedAt")).put("bytes",item.getInt("labBytes")).put("sha",item.getString("labSha")))
        }
        check(rows.length()==24)
        val before=store.photoUsage()
        NativePhotoLabNetwork.routeOnlyOnline=true
        val activity=try {
            startActivitySync(Intent(app,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
        } catch(error:Throwable){
            NativePhotoLabNetwork.routeOnlyOnline=false
            throw error
        }
        try {
            openLegacyCloudForLab(activity)
            fun evaluate(script:String):String {
                val done=CountDownLatch(1)
                var reply:String?=null
                runOnMainSync {
                    val content=activity.findViewById<ViewGroup>(android.R.id.content)
                    val view=content.getChildAt(0) as WebView
                    view.evaluateJavascript(script){value->reply=value;done.countDown()}
                }
                check(done.await(5,TimeUnit.SECONDS))
                return checkNotNull(reply)
            }
            var ready=false
            repeat(100){
                if(!ready) {
                    ready=activity.isTrustedNativePage()&&evaluate("typeof window.runBenchmark === 'function'")=="true"
                    if(!ready)Thread.sleep(100)
                }
            }
            check(ready){"isolated trusted WebView page did not load"}
            evaluate("void window.runBenchmark("+rows.toString()+")")
            var output="null"
            repeat(600){
                if(output=="null"){
                    output=evaluate("window.benchResult || null")
                    if(output=="null")Thread.sleep(100)
                }
            }
            check(output!="null"){"bridge benchmark timed out"}
            val result=JSONObject(output)
            check(result.optBoolean("ok")){result.toString()}
            for(transport in listOf("binary","base64"))for(stage in listOf("bridge","decoded")){
                val stats=result.getJSONObject(transport).getJSONObject(stage)
                check(stats.getInt("n")==24)
                val p50=stats.getDouble("p50");val p95=stats.getDouble("p95")
                check(p50.isFinite()&&p95.isFinite()&&p50>=0&&p95>=p50)
            }
            check(NativePhotoLabNetwork.calls.isEmpty()&&count(store)==24)
            val after=store.photoUsage()
            check(before.used==after.used&&after.reserved==0L)
            benchOutput="SN05_READ_BENCH:"+result.toString()+"\n"
        } finally {
            runOnMainSync { activity.finish() }
            NativePhotoLabNetwork.routeOnlyOnline=false
        }
    }

    /** Real Media3 decoder, seek and private-file source, no provider calls.
     * The grant/inventory path is separately audited; this fixture tests the
     * playback primitive, not authorization of a downloaded video. */
    @androidx.media3.common.util.UnstableApi
    private fun mediaRead(app:Context) {
        check(!NativePhotoLabNetwork.enabled&&NativePhotoLabNetwork.calls.isEmpty())
        val video=File(app.filesDir,"sn06d-lab.mp4")
        val audio=File(app.filesDir,"sn06d-lab.wav")
        app.assets.open("sn06d-silent.mp4").use{input->video.outputStream().use{input.copyTo(it)}}
        // 5 seconds of PCM silence: no music or external media.
        val sampleBytes=5*16000*2
        val wav=java.nio.ByteBuffer.allocate(44+sampleBytes).order(java.nio.ByteOrder.LITTLE_ENDIAN)
        wav.put("RIFF".toByteArray()).putInt(36+sampleBytes).put("WAVEfmt ".toByteArray())
            .putInt(16).putShort(1.toShort()).putShort(1.toShort()).putInt(16000).putInt(32000)
            .putShort(2.toShort()).putShort(16.toShort()).put("data".toByteArray()).putInt(sampleBytes)
        audio.writeBytes(wav.array())
        NativePhotoLabNetwork.routeOnlyOnline=true
        val activity=try {
            startActivitySync(Intent(app,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
        } catch(error:Throwable){
            NativePhotoLabNetwork.routeOnlyOnline=false
            throw error
        }
        val surfaceReady=CountDownLatch(1)
        lateinit var surface:android.view.SurfaceView
        try {
            openLegacyCloudForLab(activity)
            runOnMainSync {
                surface=android.view.SurfaceView(activity)
                surface.holder.addCallback(object:android.view.SurfaceHolder.Callback {
                    override fun surfaceCreated(holder:android.view.SurfaceHolder){surfaceReady.countDown()}
                    override fun surfaceChanged(holder:android.view.SurfaceHolder,format:Int,width:Int,height:Int){}
                    override fun surfaceDestroyed(holder:android.view.SurfaceHolder){}
                })
                activity.setContentView(surface)
            }
            check(surfaceReady.await(15,TimeUnit.SECONDS)){"native test surface absent"}
            val stats=JSONObject()
            for((kind,file) in listOf("video" to video,"audio" to audio)){
                val before=NativePhotoFiles.sha256(file.readBytes())
                val ready=CountDownLatch(1)
                val frame=CountDownLatch(1)
                val seekReady=CountDownLatch(1)
                val error=java.util.concurrent.atomic.AtomicReference<Throwable?>(null)
                val seeking=java.util.concurrent.atomic.AtomicBoolean(false)
                var player:androidx.media3.exoplayer.ExoPlayer?=null
                val started=android.os.SystemClock.elapsedRealtime()
                try {
                    runOnMainSync {
                        val factory=androidx.media3.exoplayer.source.DefaultMediaSourceFactory(androidx.media3.datasource.FileDataSource.Factory())
                        val p=NativeVideoPlayerFactory.buildPlayer(activity,factory,NativeVideoPlayerFactory.createLoadControl(),false,privateFile=true)
                        player=p
                        if(kind=="video")p.setVideoSurfaceView(surface)
                        p.addListener(object:androidx.media3.common.Player.Listener{
                            override fun onPlaybackStateChanged(state:Int){
                                if(state==androidx.media3.common.Player.STATE_READY){
                                    ready.countDown()
                                    if(seeking.get())seekReady.countDown()
                                }
                            }
                            override fun onRenderedFirstFrame(){frame.countDown()}
                            override fun onPlayerError(value:androidx.media3.common.PlaybackException){
                                error.set(value);ready.countDown();frame.countDown();seekReady.countDown()
                            }
                        })
                        p.setMediaItem(androidx.media3.common.MediaItem.fromUri(android.net.Uri.fromFile(file)))
                        p.playWhenReady=false
                        p.prepare()
                    }
                    check(ready.await(20,TimeUnit.SECONDS)){"$kind not ready"}
                    if(kind=="video")check(frame.await(20,TimeUnit.SECONDS)){"first frame not rendered"}
                    check(error.get()==null){error.get().toString()}
                    val startup=android.os.SystemClock.elapsedRealtime()-started
                    val seekStarted=android.os.SystemClock.elapsedRealtime()
                    runOnMainSync {
                        val p=checkNotNull(player)
                        check(p.duration in 4800L..5200L&&p.isCurrentMediaItemSeekable)
                        seeking.set(true)
                        p.seekTo(3000)
                        if(p.playbackState==androidx.media3.common.Player.STATE_READY)seekReady.countDown()
                    }
                    check(seekReady.await(15,TimeUnit.SECONDS)){"$kind seek not ready"}
                    check(error.get()==null){error.get().toString()}
                    runOnMainSync {
                        val p=checkNotNull(player)
                        check(p.currentPosition in 2750L..3250L&&!p.playWhenReady)
                    }
                    val seekVerified=android.os.SystemClock.elapsedRealtime()-seekStarted
                    runOnMainSync { checkNotNull(player).play() }
                    var advanced=false
                    repeat(50){
                        if(!advanced){
                            runOnMainSync{advanced=checkNotNull(player).currentPosition>=3250}
                            if(!advanced)Thread.sleep(100)
                        }
                    }
                    check(advanced&&error.get()==null){"$kind did not advance"}
                    runOnMainSync { checkNotNull(player).pause();check(!checkNotNull(player).playWhenReady) }
                    check(NativePhotoFiles.sha256(file.readBytes())==before)
                    stats.put(kind,JSONObject().put(if(kind=="video")"firstFrameMs" else "readyMs",startup)
                        .put("seekPositionVerifiedMs",seekVerified))
                } finally {
                    runOnMainSync { player?.clearVideoSurface();player?.release() }
                }
            }
            check(NativePhotoLabNetwork.calls.isEmpty())
            benchOutput="SN06D_LOCAL_MEDIA:"+stats.toString()+"\n"
        } finally {
            runOnMainSync { activity.finish() }
            NativePhotoLabNetwork.routeOnlyOnline=false
            check(video.delete()&&audio.delete())
        }
    }

    private fun originalRows(app:Context):List<Pair<NativeOriginalMedia,JSONObject>> =
        listOf(NativeOfflineFiles.Kind.VIDEO to "mp4",NativeOfflineFiles.Kind.AUDIO to "m4a").map{(kind,extension)->
            val file="sn06d-silent.$extension"
            val bytes=app.assets.open(file).use{it.readBytes()}
            val row=JSONObject().put("accountId","google:lab").put("key","original-$extension")
                .put("remoteId","remote-$extension").put("uploadedAt","lab-r1").put("name",file)
                .put("mimeType",if(kind==NativeOfflineFiles.Kind.VIDEO)"video/mp4" else "audio/mp4")
                .put("size",bytes.size).put("sha256Checksum",NativePhotoFiles.sha256(bytes))
            checkNotNull(NativeOriginalSelection.parse(kind,row)) to row
        }

    /** Real receipt, real on-disk digest, real single-use authorization with
     * synthetic catalog only. The emulator itself remains disconnected. */
    private fun originalGrant(app:Context) {
        val inventory=NativePhotoStore.get(app).originals
        val rows=originalRows(app)
        NativePhotoLabNetwork.offlineSession=true
        val binding=NativeOriginalSelection.fingerprint(checkNotNull(NativePhotoLabNetwork.cookie()))
        check(!NativePhotoLabNetwork.enabled)
        try {
            for((media,row) in rows){
                val body=app.assets.open(row.getString("name")).use{it.readBytes()}
                val lease=checkNotNull(inventory.reserveOrRecover(media,inventory.generation(),binding))
                check(ByteArrayInputStream(body).use{inventory.writeReserved(lease,it,binding,{true},{true})})
                check(inventory.hasVerifiedCopy(media,binding))
            }
            NativePhotoLabNetwork.originalRows=rows.associate{it.first.mediaKey to it.second}
            NativePhotoLabNetwork.enabled=true
            for((media,_) in rows){
                val offset=NativePhotoLabNetwork.calls.size
                val token=checkNotNull(NativeOriginalPlayback.authorize(app,media.storageId()))
                val grant=checkNotNull(NativeOriginalPlayback.consume(token))
                check(NativeOriginalPlayback.consume(token)==null)
                check(NativeOriginalPlayback.allowed(app,grant))
                check(NativePhotoLabNetwork.calls.size==offset+1)
                // Network loss must not close a verified active private file.
                NativePhotoLabNetwork.enabled=false
                check(NativeOriginalPlayback.allowed(app,grant))
                check(NativeOriginalPlayback.allowed(app,grant))
                check(NativePhotoLabNetwork.calls.size==offset+1)
                // Recovery even on the same network needs new authorization.
                NativePhotoLabNetwork.enabled=true
                check(!NativeOriginalPlayback.allowed(app,grant))
                NativePhotoLabNetwork.enabled=false
                check(!NativeOriginalPlayback.allowed(app,grant))
                val offline=checkNotNull(NativeOriginalPlayback.consume(
                    checkNotNull(NativeOriginalPlayback.authorize(app,media.storageId()))))
                check(NativeOriginalPlayback.allowed(app,offline))
                NativePhotoLabNetwork.changedSession=true
                check(!NativeOriginalPlayback.allowed(app,offline))
                check(NativeOriginalPlayback.authorize(app,media.storageId())==null)
                NativePhotoLabNetwork.changedSession=false
                NativePhotoLabNetwork.offlineSession=false
                check(!NativeOriginalPlayback.allowed(app,offline))
                NativePhotoLabNetwork.offlineSession=true
                check(NativePhotoFiles.sha256(offline.copy.file.readBytes())==media.sourceSha)
                NativePhotoLabNetwork.enabled=true
            }
            // A direct transition to a different validated network is denied.
            val online=checkNotNull(NativeOriginalPlayback.consume(checkNotNull(
                NativeOriginalPlayback.authorize(app,rows.first().first.storageId()))))
            NativePhotoLabNetwork.connectionTag="snlab-other"
            check(!NativeOriginalPlayback.allowed(app,online))
            NativePhotoLabNetwork.connectionTag="snlab-connection"
            check(!NativeOriginalPlayback.allowed(app,online))
            benchOutput="SN06D_GRANTS:2 receipts, single use, offline continuity, reconnect and account denial\n"
        } finally {
            NativePhotoLabNetwork.enabled=false
            NativePhotoLabNetwork.offlineSession=false
            NativePhotoLabNetwork.changedSession=false
            NativePhotoLabNetwork.originalRows=emptyMap()
        }
    }

    private fun hdRow(app:Context):Pair<NativeOriginalMedia,JSONObject> {
        val bytes=app.assets.open("sn06d-hd.mp4").use{it.readBytes()}
        val row=JSONObject().put("accountId","google:lab").put("key","original-hd")
            .put("remoteId","remote-hd").put("uploadedAt","lab-r1").put("name","sn06d-hd.mp4")
            .put("mimeType","video/mp4").put("size",bytes.size)
            .put("sha256Checksum",NativePhotoFiles.sha256(bytes))
        return checkNotNull(NativeOriginalSelection.parse(NativeOfflineFiles.Kind.VIDEO,row)) to row
    }

    /** Exercise the actual non-exported Activity using only single-use
     * capabilities, including UI controls and observed connectivity loss.
     * No reflection, production test hook, or arbitrary path extra. */
    @androidx.media3.common.util.UnstableApi
    private fun originalPlayer(app:Context) {
        check(!NativePhotoLabNetwork.enabled&&NativePhotoLabNetwork.calls.isEmpty())
        val inventory=NativePhotoStore.get(app).originals
        NativePhotoLabNetwork.offlineSession=true
        val binding=NativeOriginalSelection.fingerprint(checkNotNull(NativePhotoLabNetwork.cookie()))
        val (hd,row)=hdRow(app)
        val bytes=app.assets.open(row.getString("name")).use{it.readBytes()}
        val audio=originalRows(app).single{it.first.kind==NativeOfflineFiles.Kind.AUDIO}.first
        val lease=checkNotNull(inventory.reserveOrRecover(hd,inventory.generation(),binding))
        check(ByteArrayInputStream(bytes).use{inventory.writeReserved(lease,it,binding,{true},{true})})
        val result=JSONObject()

        fun views(v:android.view.View):Sequence<android.view.View> = sequence {
            yield(v)
            if(v is ViewGroup)for(i in 0 until v.childCount)yieldAll(views(v.getChildAt(i)))
        }
        fun until(message:String,timeoutMs:Long=20000,condition:()->Boolean) {
            val deadline=android.os.SystemClock.elapsedRealtime()+timeoutMs
            do {
                var done=false
                runOnMainSync { done=condition() }
                if(done)return
                Thread.sleep(100)
            } while(android.os.SystemClock.elapsedRealtime()<deadline)
            error(message)
        }

        try {
            for(media in listOf(hd,audio)){
                val video=media.kind==NativeOfflineFiles.Kind.VIDEO
                NativePhotoLabNetwork.originalRows=mapOf(hd.mediaKey to row)
                NativePhotoLabNetwork.enabled=video
                val offset=NativePhotoLabNetwork.calls.size
                val token=checkNotNull(NativeOriginalPlayback.authorize(app,media.storageId()))
                val activity=startActivitySync(Intent(app,NativeVideoActivity::class.java)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    .putExtra(NativeVideoActivity.EXTRA_ORIGINAL_GRANT,token)) as NativeVideoActivity
                try {
                    lateinit var player:androidx.media3.exoplayer.ExoPlayer
                    lateinit var toggle:android.widget.TextView
                    runOnMainSync {
                        val all=views(activity.window.decorView).toList()
                        player=checkNotNull(all.filterIsInstance<androidx.media3.ui.PlayerView>().single().player)
                            as androidx.media3.exoplayer.ExoPlayer
                        toggle=all.filterIsInstance<android.widget.TextView>().single{
                            it.isClickable&&it.text.toString() in setOf("Ⅱ","▶","↻")
                        }
                    }
                    val metric=if(video)"google / local / first-frame:" else "google / local / audio-ready:"
                    until("actual Activity did not render/prepare"){
                        check(player.playerError==null)
                        player.playbackState==androidx.media3.common.Player.STATE_READY&&
                            VideoDiagnostics.playbackMetrics().contains(metric)
                    }
                    val format=JSONObject()
                    runOnMainSync {
                        check(player.isCurrentMediaItemSeekable)
                        if(video){
                            val f=checkNotNull(player.videoFormat)
                            check(f.width==1280&&f.height==720&&f.sampleMimeType=="video/avc")
                            check(player.videoSize.width==1280&&player.videoSize.height==720)
                            format.put("width",f.width).put("height",f.height).put("codec",f.sampleMimeType)
                        } else {
                            val f=checkNotNull(player.audioFormat)
                            check(f.sampleMimeType=="audio/mp4a-latm"&&f.channelCount==1)
                            check(player.videoFormat==null)
                            format.put("codec",f.sampleMimeType).put("channels",f.channelCount)
                        }
                        check(player.playWhenReady&&toggle.performClick())
                        check(!player.playWhenReady)
                        player.seekTo(1000L)
                    }
                    until("actual Activity seek failed"){
                        player.playbackState==androidx.media3.common.Player.STATE_READY&&
                            player.currentPosition in 750L..1250L&&!player.playWhenReady
                    }
                    if(video)NativePhotoLabNetwork.enabled=false
                    runOnMainSync { check(toggle.performClick()&&player.playWhenReady) }
                    // Longer than the Activity's 1 s authorization poll;
                    // audio controls also remain visible past the 2.5 s hide delay.
                    Thread.sleep(if(video)1700L else 2800L)
                    runOnMainSync {
                        check(!activity.isFinishing&&!activity.isDestroyed&&player.playerError==null)
                        check(player.currentPosition>1800L)
                        if(!video)check(toggle.isShown)
                        player.pause()
                    }
                    check(NativePhotoLabNetwork.calls.size==offset+(if(video)1 else 0))
                    check(inventory.hasVerifiedCopy(media,binding))
                    check(NativeOriginalPlayback.consume(token)==null)
                    if(video)NativePhotoLabNetwork.enabled=true
                    else NativePhotoLabNetwork.changedSession=true
                    until("actual Activity did not enforce reauthorization",8000){
                        activity.isFinishing||activity.isDestroyed
                    }
                    result.put(if(video)"video" else "audio",format.put("seek",true)
                        .put("offline",true).put("closedOnInvalidation",true))
                } finally {
                    runOnMainSync { if(!activity.isFinishing&&!activity.isDestroyed)activity.finish() }
                    until("Activity not destroyed",10000){activity.isDestroyed}
                    NativePhotoLabNetwork.enabled=false
                    NativePhotoLabNetwork.changedSession=false
                }
            }
            benchOutput="SN06D_PRIVATE_PLAYER:"+result.toString()+"\n"
        } finally {
            NativePhotoLabNetwork.enabled=false
            NativePhotoLabNetwork.offlineSession=false
            NativePhotoLabNetwork.changedSession=false
            NativePhotoLabNetwork.originalRows=emptyMap()
        }
    }

    private fun originalReopen(app:Context) {
        check(!NativePhotoLabNetwork.enabled&&NativePhotoLabNetwork.calls.isEmpty())
        val inventory=NativePhotoStore.get(app).originals
        val rows=originalRows(app)+hdRow(app)
        NativePhotoLabNetwork.offlineSession=true
        try {
            val grants=rows.map{(media,_)->
                val grant=checkNotNull(NativeOriginalPlayback.consume(checkNotNull(
                    NativeOriginalPlayback.authorize(app,media.storageId()))))
                check(NativeOriginalPlayback.allowed(app,grant))
                check(NativePhotoFiles.sha256(grant.copy.file.readBytes())==media.sourceSha)
                grant
            }
            check(NativePhotoLabNetwork.calls.isEmpty())
            check(inventory.revokeAll())
            check(grants.none{NativeOriginalPlayback.allowed(app,it)})
            check(rows.all{NativeOriginalPlayback.authorize(app,it.first.storageId())==null})
            benchOutput="SN06D_GRANT_REOPEN:3 verified after force-stop, revoked after explicit lab clear\n"
        } finally { NativePhotoLabNetwork.offlineSession=false }
    }

    private fun librarySeed(app:Context) {
        val store=NativePhotoStore.get(app)
        val catalog=checkNotNull(store.photoCatalog())
        check(count(store)==24&&NativeOfflinePreferences.read(app)?.enabled==true)
        check(NativeOfflineLibrary.open(app)==null)
        NativePhotoLabNetwork.enabled=true
        try {
            NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
            NativeOfflineAccess.authorize(app,catalog)
            check(NativeOfflineAccess.readerProof(app)!=null)
            check(NativeOfflineLibrary.open(app)==null) // not a fallback while online
        } finally { NativePhotoLabNetwork.enabled=false }
        check(NativePhotoLabNetwork.calls.isEmpty())
        benchOutput="SN07A_LIBRARY_SEED: exact local proof, no HTTP\n"
    }

    private fun libraryReopen(app:Context) {
        val store=NativePhotoStore.get(app)
        val catalog=checkNotNull(store.photoCatalog())
        val before=store.photoUsage()
        check(NativePhotoLabNetwork.cookie()==null&&NativePhotoLabNetwork.calls.isEmpty())
        val library=checkNotNull(NativeOfflineLibrary.open(app))
        val rows=checkNotNull(library.page(0,64))
        check(rows.size==24&&library.page(24,64)?.isEmpty()==true&&library.page(0,65)==null)
        // No Activity/WebView created in this process: exact native receipt
        // and physical digest, with no cookie and no synthetic requests.
        val data=JSONObject(String(checkNotNull(store.photoCatalogPart(0)),Charsets.UTF_8)).getJSONArray("items")
        val hashes=(0 until data.length()).associate{
            val row=data.getJSONObject(it);row.getString("key") to row.getString("labSha")
        }
        for(id in rows){
            val image=checkNotNull(library.read(id))
            check(image.first=="image/jpeg"&&NativePhotoFiles.sha256(image.second)==hashes[id.mediaKey])
        }
        val first=rows.first()
        check(library.read(first.copy(revision="old"))==null)
        check(library.read(first.copy(accountId="other"))==null)
        check(library.read(first.copy(kind="preview"))==null)
        NativePhotoLabNetwork.offlineSession=true
        NativePhotoLabNetwork.changedSession=true
        check(library.page(0,1)==null&&NativeOfflineLibrary.open(app)==null)
        NativePhotoLabNetwork.changedSession=false
        NativePhotoLabNetwork.offlineSession=false
        check(library.page(0,1)==null)
        val second=checkNotNull(NativeOfflineLibrary.open(app))
        NativeDeviceCredential.revoke(app)
        check(second.page(0,1)==null&&NativeOfflineLibrary.open(app)==null)
        NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
        check(NativeOfflineLibrary.open(app)==null) // credential reissue alone cannot revive grant
        NativePhotoLabNetwork.enabled=true
        NativeOfflineAccess.authorize(app,catalog)
        NativePhotoLabNetwork.enabled=false
        val third=checkNotNull(NativeOfflineLibrary.open(app))
        NativePhotoLabNetwork.enabled=true
        check(third.page(0,1)==null&&NativeOfflineLibrary.open(app)==null)
        NativePhotoLabNetwork.enabled=false
        check(third.page(0,1)==null)
        val fourth=checkNotNull(NativeOfflineLibrary.open(app))
        NativeOfflineAccess.revoke(app)
        check(fourth.page(0,1)==null&&NativeOfflineLibrary.open(app)==null)
        val after=store.photoUsage()
        check(NativePhotoLabNetwork.calls.isEmpty()&&count(store)==24&&after.used==before.used&&after.reserved==before.reserved)
        benchOutput="SN07A_LIBRARY_REOPEN:24 exact verified JPEGs, no cookie or HTTP, conflict and revocation denied\n"
    }

    /** Real native Activity, no WebView. Page, open local image, and revoke
     * while visible. A subsequent open remains denied until new admission. */
    private fun libraryUi(app:Context) {
        val store=NativePhotoStore.get(app)
        val catalog=checkNotNull(store.photoCatalog())
        val before=store.photoUsage()
        check(NativeOfflineLibrary.open(app)==null)
        NativePhotoLabNetwork.enabled=true
        NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
        NativeOfflineAccess.authorize(app,catalog)
        NativePhotoLabNetwork.enabled=false
        check(NativePhotoLabNetwork.cookie()==null)
        fun start()=startActivitySync(Intent(app,NativeOfflineLibraryActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as NativeOfflineLibraryActivity
        fun views(v:android.view.View):Sequence<android.view.View> = sequence{
            yield(v)
            if(v is ViewGroup)for(i in 0 until v.childCount)yieldAll(views(v.getChildAt(i)))
        }
        fun all(activity:Activity)=views(activity.window.decorView).toList()
        fun waitUntil(message:String,condition:()->Boolean){
            val deadline=android.os.SystemClock.elapsedRealtime()+20000
            do{
                var ready=false
                runOnMainSync{ready=condition()}
                if(ready)return
                Thread.sleep(100)
            }while(android.os.SystemClock.elapsedRealtime()<deadline)
            error(message)
        }
        fun text(activity:Activity,value:String)=all(activity).filterIsInstance<android.widget.TextView>()
            .any{it.text.toString().contains(value)}
        fun images(activity:Activity)=all(activity).filterIsInstance<android.widget.ImageView>()
            .count{it.drawable!=null}
        fun click(activity:Activity,label:String){
            runOnMainSync {
                val control=all(activity).filterIsInstance<android.widget.Button>().single{it.text.toString()==label}
                check(control.isEnabled&&control.performClick())
            }
        }
        fun close(activity:Activity){
            runOnMainSync{if(!activity.isFinishing&&!activity.isDestroyed)activity.finish()}
            waitUntil("library Activity did not close"){activity.isDestroyed}
        }
        val activity=start()
        try {
            waitUntil("native photo tab enabled"){all(activity).filterIsInstance<android.widget.Button>().any{it.text.toString()=="Fotos"&&it.isEnabled}}
            click(activity,"Fotos")
            waitUntil("native photo grid absent"){
                all(activity).filterIsInstance<android.widget.GridView>().singleOrNull()?.count==24&&all(activity).any{v->v.contentDescription=="Abrir fotografía 1"&&v is ViewGroup&&(v.getChildAt(0) as? android.widget.ImageView)?.drawable!=null}
            }
            runOnMainSync {
                check(all(activity).none{it is WebView})
                check((activity.window.attributes.flags and android.view.WindowManager.LayoutParams.FLAG_SECURE)!=0)
                check(all(activity).single{it.contentDescription=="Abrir fotografía 1"}.performClick())
            }
            waitUntil("native thumbnail fallback absent"){text(activity,"Miniatura local")&&
                all(activity).filterIsInstance<android.widget.ImageView>().any{it.isShown&&it.contentDescription=="Fotografía local"&&it.drawable!=null}}
            runOnMainSync{activity.onBackPressedDispatcher.onBackPressed()}
            waitUntil("return to grid failed"){all(activity).filterIsInstance<android.widget.GridView>().single().isShown}
            runOnMainSync{
                val grid=all(activity).filterIsInstance<android.widget.GridView>().single()
                grid.setSelection(18)
                check(grid.count==24)
                check(all(activity).filterIsInstance<android.widget.Button>().none{it.text.toString()=="Siguiente"})
            }
            waitUntil("continuous scroll did not reach later photos"){
                all(activity).any{it.contentDescription=="Abrir fotografía 24"}
            }
            NativeOfflineAccess.revoke(app)
            waitUntil("revoked photos remained visible"){images(activity)==0&&text(activity,"Biblioteca no disponible")}
        } finally {close(activity)}
        val denied=start()
        try {
            waitUntil("revoked library opened"){images(denied)==0&&text(denied,"Biblioteca no disponible")}
        }finally{close(denied)}
        val after=store.photoUsage()
        check(NativePhotoLabNetwork.calls.isEmpty()&&count(store)==24&&after.used==before.used&&after.reserved==before.reserved)
        benchOutput="SN07B_NATIVE_UI:24 tiles, local preview fallback, page/return, visible revocation, no HTTP\n"
    }

    /** The installed app's real launcher chooses the private native
     * surface before allocating a WebView. Explicit return online creates
     * the unchanged cloud surface; the no-INTERNET lab never calls providers. */
    private fun libraryStartup(app:Context) {
        val store=NativePhotoStore.get(app)
        val catalog=checkNotNull(store.photoCatalog())
        check(!NativePhotoLabNetwork.routeOnlyOnline&&!NativeOfflineLibrary.canOffer(app))
        NativePhotoLabNetwork.enabled=true
        NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
        NativeOfflineAccess.authorize(app,catalog)
        NativePhotoLabNetwork.enabled=false
        check(NativeOfflineLibrary.canOffer(app)&&NativePhotoLabNetwork.cookie()==null)
        val monitor=addMonitor(NativeOfflineLibraryActivity::class.java.name,null,false)
        val launcher=startActivitySync(Intent(app,MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
        var offline:NativeOfflineLibraryActivity?=null
        fun views(v:android.view.View):Sequence<android.view.View> = sequence {
            yield(v)
            if(v is ViewGroup)for(i in 0 until v.childCount)yieldAll(views(v.getChildAt(i)))
        }
        fun all(activity:Activity)=views(activity.window.decorView).toList()
        fun waitUntil(message:String,condition:()->Boolean){
            val deadline=android.os.SystemClock.elapsedRealtime()+20000
            do{
                var done=false
                runOnMainSync{done=condition()}
                if(done)return
                Thread.sleep(100)
            }while(android.os.SystemClock.elapsedRealtime()<deadline)
            error(message)
        }
        try {
            offline=checkNotNull(waitForMonitorWithTimeout(monitor,20000)) as NativeOfflineLibraryActivity
            val actual=checkNotNull(offline)
            waitUntil("native launcher did not show verified thumbnails"){
                all(actual).filterIsInstance<android.widget.GridView>().singleOrNull()?.count?.let{it>0}==true
            }
            runOnMainSync {
                check(all(launcher).none{it is WebView}&&all(actual).none{it is WebView})
            }
            check(NativePhotoLabNetwork.calls.isEmpty())
            NativePhotoLabNetwork.enabled=true
            NativePhotoLabNetwork.forbidCookie=true
            waitUntil("local library did not survive reconnect"){
                !actual.isDestroyed&&all(actual).filterIsInstance<android.widget.Button>()
                    .any{it.text.toString()=="Nube"&&it.visibility==android.view.View.VISIBLE}
            }
            check(NativeOfflineAccess.nativeReaderProof(app)!=null)
            runOnMainSync{check(all(launcher).none{it is WebView})}
            check(NativePhotoLabNetwork.calls.isEmpty())
            NativePhotoLabNetwork.forbidCookie=false
            runOnMainSync{check(all(actual).filterIsInstance<android.widget.Button>()
                .single{it.text.toString()=="Nube"}.performClick())}
            waitUntil("explicit cloud action did not restore cloud"){
                actual.isDestroyed&&all(launcher).any{it is WebView}
            }
            // A launcher already open in the online surface must reevaluate
            // when focus returns from airplane-mode controls (no new process).
            NativePhotoLabNetwork.enabled=false
            check(NativeOfflineLibrary.canOffer(app)){"warm start lost the admitted proof"}
            // Instrumentation consumes/removes a monitor after the first hit.
            // Register a separate observer before the second real launch.
            val warmMonitor=addMonitor(NativeOfflineLibraryActivity::class.java.name,null,false)
            val warm=try {
                runOnMainSync{launcher.onWindowFocusChanged(true)}
                checkNotNull(waitForMonitorWithTimeout(warmMonitor,20000)){"warm native library did not launch"} as NativeOfflineLibraryActivity
            }finally{removeMonitor(warmMonitor)}
            offline=warm
            waitUntil("warm offline launch did not display tiles"){
                all(warm).filterIsInstance<android.widget.GridView>().singleOrNull()?.count?.let{it>0}==true
            }
            runOnMainSync{check(all(launcher).none{it is WebView});warm.finish()}
            waitUntil("offline close exposed launcher again"){warm.isDestroyed&&launcher.isDestroyed}
            // Without any valid proof, offline startup must stay native and
            // fail closed, not navigate to the web shell or a login screen.
            NativeOfflineAccess.revoke(app)
            val denied=startActivitySync(Intent(app,MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
            try {
                waitUntil("missing-proof offline launcher fell back to WebView"){
                    all(denied).none{it is WebView}&&all(denied).filterIsInstance<android.widget.TextView>()
                        .any{it.text.toString().contains("Biblioteca local no autorizada")}
                }
                runOnMainSync {
                    check(all(denied).filterIsInstance<android.widget.Button>()
                        .single{it.text.toString()=="Volver a la nube"}.performClick())
                    check(all(denied).none{it is WebView})
                }
                NativePhotoLabNetwork.enabled=true
                runOnMainSync{denied.onWindowFocusChanged(true)}
                waitUntil("missing-proof launcher did not offer native recovery on reconnect"){
                    all(denied).none{it is WebView}&&all(denied).filterIsInstance<android.widget.Button>()
                        .any{it.text.toString()=="Recuperar biblioteca"}
                }
                runOnMainSync{
                    check(all(denied).filterIsInstance<android.widget.Button>()
                        .single{it.text.toString()=="Volver a la nube"}.performClick())
                }
                waitUntil("explicit legacy action did not open cloud"){all(denied).any{it is WebView}}
            }finally{
                runOnMainSync{denied.finish()}
                waitUntil("denied launcher not closed"){denied.isDestroyed}
            }
            check(NativePhotoLabNetwork.calls.isEmpty())
            benchOutput="SN07B_STARTUP: cold and warm native launcher, no-proof offline fail closed, offline close, reconnect stays local; explicit cloud action restores cloud\n"
        } finally {
            NativePhotoLabNetwork.forbidCookie=false
            removeMonitor(monitor)
            runOnMainSync{offline?.let{if(!it.isDestroyed)it.finish()};launcher.finish()}
            NativePhotoLabNetwork.enabled=false
            NativeOfflineAccess.revoke(app)
        }
    }

    /** The private catalog can prove a video ID, but only a matching verified
     * receipt under the same local session can become a single-use grant. */
    private fun libraryVideoSeed(app:Context) {
        val store=NativePhotoStore.get(app)
        val inventory=store.originals
        NativePhotoLabNetwork.enabled=true
        try {
            val binding=NativeOriginalSelection.fingerprint(checkNotNull(NativePhotoLabNetwork.cookie()))
            val rows=originalRows(app)
            val (hd,hdJson)=hdRow(app)
            val foreignJson=JSONObject(hdJson.toString()).put("key","foreign-video")
            val foreign=checkNotNull(NativeOriginalSelection.parse(NativeOfflineFiles.Kind.VIDEO,foreignJson))
            fun save(media:NativeOriginalMedia,row:JSONObject,ownerBinding:String) {
                val body=app.assets.open(row.getString("name")).use{it.readBytes()}
                val lease=checkNotNull(inventory.reserveOrRecover(media,inventory.generation(),ownerBinding))
                check(ByteArrayInputStream(body).use{inventory.writeReserved(lease,it,ownerBinding,{true},{true})})
            }
            for((media,row) in rows)save(media,row,binding)
            save(hd,hdJson,binding)
            save(foreign,foreignJson,"f".repeat(64))
            val stale=JSONObject(hdJson.toString()).put("uploadedAt","lab-r2")
            val missing=JSONObject(hdJson.toString()).put("key","missing-video")
            val old=JSONObject(String(checkNotNull(store.photoCatalogPart(0)),Charsets.UTF_8))
            val items=old.getJSONArray("items")
            rows.forEach{items.put(it.second)}
            items.put(stale).put(foreignJson).put(missing)
            old.getJSONObject("catalogIntegrity").put("revision","standalone-video").put("items",items.length())
            val data=old.toString().toByteArray(Charsets.UTF_8)
            check(store.savePhotoCatalog(listOf(data),"\"hn-catalog-standalone-video\"",NativePhotoFiles.sha256(data)))
            NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
            NativeOfflineAccess.authorize(app,checkNotNull(store.photoCatalog()))
            check(NativeOfflineLibrary.open(app)==null)
        } finally {NativePhotoLabNetwork.enabled=false}
        check(NativePhotoLabNetwork.calls.isEmpty())
        benchOutput="SN07C2_VIDEO_SEED:4 receipts, attested catalog, no HTTP\n"
    }

    /** Exercise the actual library tab and private Media3 Activity. No
     * bridge, arbitrary file path, WebView or provider HTTP is involved. */
    @androidx.media3.common.util.UnstableApi
    private fun libraryVideoUi(app:Context) {
        val store=NativePhotoStore.get(app)
        val inventory=store.originals
        val proof=checkNotNull(NativeOfflineAccess.readerProof(app))
        val before=inventory.reconcileRows(proof.grant.binding).toSet()
        val expected=originalRows(app).single{it.first.kind==NativeOfflineFiles.Kind.VIDEO}.first
        check(NativePhotoLabNetwork.cookie()==null&&NativePhotoLabNetwork.calls.isEmpty())
        val local=checkNotNull(NativeOfflineLibrary.open(app))
        val page=checkNotNull(local.videoPage(0,12))
        check(page.rows.map{it.storageId()}==listOf(expected.storageId())&&!page.more)
        check(local.videoPage(1,12)?.rows?.isEmpty()==true&&local.videoPage(0,0)==null)
        local.close()
        val gallery=startActivitySync(Intent(app,NativeOfflineLibraryActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as NativeOfflineLibraryActivity
        var currentPlayer:NativeVideoActivity?=null
        fun views(v:android.view.View):Sequence<android.view.View> = sequence{
            yield(v)
            if(v is ViewGroup)for(i in 0 until v.childCount)yieldAll(views(v.getChildAt(i)))
        }
        fun all(activity:Activity)=views(activity.window.decorView).toList()
        fun waitUntil(message:String,condition:()->Boolean){
            val deadline=android.os.SystemClock.elapsedRealtime()+20000
            do{
                var done=false
                runOnMainSync{done=condition()}
                if(done)return
                Thread.sleep(100)
            }while(android.os.SystemClock.elapsedRealtime()<deadline)
            error(message)
        }
        fun videoButton()=all(gallery).singleOrNull{
            it.contentDescription?.toString()=="Abrir video local: "+expected.displayName
        }
        fun frameCount():Long=VideoDiagnostics.playbackMetrics().lineSequence()
            .firstOrNull{it.startsWith("google / local / first-frame: ")}
            ?.substringAfter(": ")?.substringBefore(" observaciones")?.toLongOrNull()?:0L

        fun openActual():NativeVideoActivity {
            waitUntil("matching video receipt not listed"){videoButton()?.isShown==true&&gallery.hasWindowFocus()}
            val priorFrames=frameCount()
            // Android removes a monitor after waitForMonitorWithTimeout.
            // Register a fresh one before EACH click, including reopening.
            val monitor=addMonitor(NativeVideoActivity::class.java.name,null,false)
            val player=try {
                runOnMainSync {
                    val buttons=all(gallery)
                        .filter{it.contentDescription?.toString()?.startsWith("Abrir video local:")==true}
                    check(buttons.size==1&&all(gallery).none{it is WebView})
                    check(checkNotNull(videoButton()).performClick())
                }
                checkNotNull(waitForMonitorWithTimeout(monitor,20000)){"new private player Activity not observed"} as NativeVideoActivity
            } finally {removeMonitor(monitor)}
            currentPlayer=player
            waitUntil("no local video frame rendered"){
                val view=all(player).filterIsInstance<androidx.media3.ui.PlayerView>().singleOrNull()
                val p=view?.player
                check(p?.playerError==null)
                p!=null&&p.videoSize.width==96&&p.videoSize.height==64&&
                    frameCount()>priorFrames
            }
            runOnMainSync {
                check((player.window.attributes.flags and android.view.WindowManager.LayoutParams.FLAG_SECURE)!=0)
                check(all(player).none{it is WebView})
                check(player.intent.getStringExtra(NativeVideoActivity.EXTRA_ORIGINAL_GRANT)!=null)
                check(player.intent.getStringExtra(NativeVideoActivity.EXTRA_PAYLOAD)==null)
            }
            return player
        }
        try {
            waitUntil("video tab unavailable"){
                all(gallery).filterIsInstance<android.widget.Button>().any{it.text.toString()=="Videos"&&it.isEnabled}
            }
            runOnMainSync {
                check(all(gallery).filterIsInstance<android.widget.Button>().single{it.text.toString()=="Videos"}.performClick())
            }
            val first=openActual()
            runOnMainSync{first.finish()}
            waitUntil("library did not resume video tab"){first.isDestroyed&&videoButton()?.isShown==true}
            val second=openActual()
            NativePhotoLabNetwork.enabled=true
            waitUntil("player did not close on reconnect"){
                second.isFinishing||second.isDestroyed
            }
            waitUntil("gallery did not discard content after reconnect"){
                gallery.isDestroyed||videoButton()==null&&all(gallery).filterIsInstance<android.widget.TextView>().any{
                    it.text.toString().contains("Biblioteca no disponible")
                }
            }
            check(inventory.reconcileRows(proof.grant.binding).toSet()==before&&NativePhotoLabNetwork.calls.isEmpty())
            benchOutput="SN07C3_NATIVE_VIDEO_UI: matching receipt only, actual private frame, return to video tab, reconnect closes, no HTTP\n"
        } finally {
            runOnMainSync{currentPlayer?.let{if(!it.isDestroyed)it.finish()};gallery.finish()}
            NativePhotoLabNetwork.enabled=false
        }
    }

    private fun libraryVideoReopen(app:Context) {
        val store=NativePhotoStore.get(app)
        val inventory=store.originals
        val catalog=checkNotNull(store.photoCatalog())
        val rows=originalRows(app)
        val video=rows.single{it.first.kind==NativeOfflineFiles.Kind.VIDEO}.first
        val audio=rows.single{it.first.kind==NativeOfflineFiles.Kind.AUDIO}.first
        val (old,hdJson)=hdRow(app)
        fun changed(key:String,revision:String="lab-r1")=checkNotNull(NativeOriginalSelection.parse(
            NativeOfflineFiles.Kind.VIDEO,JSONObject(hdJson.toString()).put("key",key).put("uploadedAt",revision)))
        val stale=changed(old.mediaKey,"lab-r2")
        val foreign=changed("foreign-video")
        val missing=changed("missing-video")
        check(NativePhotoLabNetwork.cookie()==null&&NativePhotoLabNetwork.calls.isEmpty())
        var library=checkNotNull(NativeOfflineLibrary.open(app))
        val binding=checkNotNull(NativeOfflineAccess.readerProof(app)).grant.binding
        val before=inventory.reconcileRows(binding)
        check(before.size==3)
        check(library.videoIdentity(video.storageId())?.storageId()==video.storageId())
        check(library.videoIdentity(audio.storageId())==null&&library.videoIdentity(old.storageId())==null)
        for(media in listOf(stale,foreign,missing)){
            check(library.videoIdentity(media.storageId())!=null)
            check(NativeOriginalPlayback.authorizeOfflineVideo(app,library,media.storageId())==null)
        }
        check(NativeOriginalPlayback.authorizeOfflineVideo(app,library,audio.storageId())==null)
        check(NativeOriginalPlayback.authorize(app,video.storageId())==null)
        fun grant():NativeOriginalPlayback.Grant {
            val token=checkNotNull(NativeOriginalPlayback.authorizeOfflineVideo(app,library,video.storageId()))
            val g=checkNotNull(NativeOriginalPlayback.consume(token))
            check(NativeOriginalPlayback.consume(token)==null&&NativeOriginalPlayback.allowed(app,g))
            return g
        }
        val first=grant()
        check(NativePhotoFiles.sha256(first.copy.file.readBytes())==video.sourceSha)
        library.close()
        check(NativeOriginalPlayback.allowed(app,first)) // gallery pause/handoff does not revoke proof
        NativePhotoLabNetwork.enabled=true
        check(!NativeOriginalPlayback.allowed(app,first))
        NativePhotoLabNetwork.enabled=false
        check(!NativeOriginalPlayback.allowed(app,first))
        library=checkNotNull(NativeOfflineLibrary.open(app))
        val conflict=grant()
        NativePhotoLabNetwork.offlineSession=true
        NativePhotoLabNetwork.changedSession=true
        check(!NativeOriginalPlayback.allowed(app,conflict))
        check(NativeOriginalPlayback.authorizeOfflineVideo(app,library,video.storageId())==null)
        NativePhotoLabNetwork.changedSession=false
        NativePhotoLabNetwork.offlineSession=false
        library=checkNotNull(NativeOfflineLibrary.open(app))
        val revoked=grant()
        NativeDeviceCredential.revoke(app)
        check(!NativeOriginalPlayback.allowed(app,revoked))
        NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
        check(NativeOfflineLibrary.open(app)==null)
        NativePhotoLabNetwork.enabled=true
        NativeOfflineAccess.authorize(app,catalog)
        NativePhotoLabNetwork.enabled=false
        library=checkNotNull(NativeOfflineLibrary.open(app))
        val corrupt=grant()
        val body=corrupt.copy.file.readBytes()
        val bad=body.copyOf().also{it[0]=(it[0].toInt() xor 1).toByte()}
        corrupt.copy.file.writeBytes(bad)
        check(NativeOriginalPlayback.authorizeOfflineVideo(app,library,video.storageId())==null)
        check(corrupt.copy.file.isFile&&inventory.reconcileRows(binding).toSet()==before.toSet())
        corrupt.copy.file.writeBytes(body)
        // The already verified receipt can stay admitted locally across
        // network transitions, without consulting the server/browser.
        library.close()
        check(NativeOfflineAccess.promoteLegacy(app))
        NativePhotoLabNetwork.forbidCookie=true
        library=checkNotNull(NativeOfflineLibrary.open(app))
        val deviceGrant=grant()
        NativePhotoLabNetwork.enabled=true
        check(NativeOriginalPlayback.allowed(app,deviceGrant))
        NativePhotoLabNetwork.connectionTag="snlab-other-network"
        check(NativeOriginalPlayback.allowed(app,deviceGrant))
        check(NativeOriginalPlayback.allowed(app,grant()))
        NativePhotoLabNetwork.enabled=false
        check(NativeOriginalPlayback.allowed(app,deviceGrant))
        NativePhotoLabNetwork.forbidCookie=false
        NativePhotoLabNetwork.connectionTag="snlab-connection"
        val expired=grant()
        synchronized(store){
            check(store.writableDatabase.update("original_copies",android.content.ContentValues().apply{put("expires_at",0L)},
                "id=?",arrayOf(video.storageId()))==1)
        }
        check(!NativeOriginalPlayback.allowed(app,expired))
        check(NativeOriginalPlayback.authorizeOfflineVideo(app,library,video.storageId())==null)
        check(expired.copy.file.isFile)
        check(store.readableDatabase.query("original_copies",arrayOf("id"),"id=?",arrayOf(video.storageId()),null,null,null).use{it.moveToFirst()})
        NativeOfflineAccess.revoke(app)
        check(NativeOfflineLibrary.open(app)==null&&NativePhotoLabNetwork.calls.isEmpty())
        check(inventory.revokeAll())
        benchOutput="SN07C2_VIDEO_REOPEN: exact verified body, no cookie/HTTP, single use, wrong receipt/expiry/corruption denied, no read-side deletion\n"
    }

    /** Feed the real streaming parser an exact signed-local snapshot with
     * manual sibling order, nested media and orphaned references. Verify a
     * malformed tree cannot change flat-media identity or bypass proof. */
    private fun libraryFolders(app:Context) {
        val store=NativePhotoStore.get(app)
        val before=store.photoUsage()
        val data=JSONObject(String(checkNotNull(store.photoCatalogPart(0)),Charsets.UTF_8))
        val items=data.getJSONArray("items")
        check(items.length()>24)
        fun folder(key:String,parent:String?,order:Int)=JSONObject().put("key",key)
            .put("name",key).put("parentKey",parent?:JSONObject.NULL).put("sortOrder",order)
        val folders=JSONArray().put(folder("a",null,2)).put(folder("b",null,0)).put(folder("child","a",0))
        data.put("folders",folders)
        items.getJSONObject(0).put("folderKey","a")
        items.getJSONObject(1).put("folderKey","child")
        items.getJSONObject(2).put("folderKey","absent")
        items.getJSONObject(3).put("folderKey",123)
        val videoKey=originalRows(app).single{it.first.kind==NativeOfflineFiles.Kind.VIDEO}.first.mediaKey
        val audioKey=originalRows(app).single{it.first.kind==NativeOfflineFiles.Kind.AUDIO}.first.mediaKey
        for(i in 0 until items.length()){
            val item=items.getJSONObject(i)
            if(item.getString("key") in listOf(videoKey,audioKey))item.put("folderKey","child")
        }
        fun admit(revision:String){
            data.getJSONObject("catalogIntegrity").put("revision",revision).put("folders",folders.length())
            val bytes=data.toString().toByteArray(Charsets.UTF_8)
            check(store.savePhotoCatalog(listOf(bytes),"\"hn-catalog-$revision\"",NativePhotoFiles.sha256(bytes)))
            NativePhotoLabNetwork.enabled=true
            NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
            NativeOfflineAccess.authorize(app,checkNotNull(store.photoCatalog()))
            NativePhotoLabNetwork.enabled=false
        }
        admit("native-folder-tree")
        val library=checkNotNull(NativeOfflineLibrary.open(app))
        check(library.folderChildren(null,0,12)?.rows?.map{it.key}==listOf("b","a"))
        check(library.folderChildren("a",0,12)?.rows?.single()?.key=="child")
        check(library.folderMediaKeys("a",0,12)?.rows==listOf("bench-0"))
        check(library.folderMediaKeys("child",0,12)?.rows==listOf("bench-1",videoKey))
        check(library.unplacedMediaKeys(0,12)?.rows==listOf("bench-2","bench-3"))
        check(library.folderMediaKeys(null,0,1)?.rows==listOf("bench-4"))
        check(library.folderMediaKeys("absent",0,12)==null)
        check(library.page(0,64)?.size==24)
        val view=checkNotNull(library.folderViewPage("child",false,0,12))
        check(view.rows.filterIsInstance<NativeOfflineLibrary.FolderItem.Photo>().single().id.mediaKey=="bench-1")
        check(view.rows.filterIsInstance<NativeOfflineLibrary.FolderItem.Video>().single().let{
            it.media.mediaKey==videoKey&&!it.registered
        })
        folderUi(app)
        folders.getJSONObject(0).put("parentKey","child") // disconnected a/child cycle
        admit("invalid-folder-tree")
        check(library.folderChildren(null,0,12)==null&&library.page(0,1)==null)
        val flat=checkNotNull(NativeOfflineLibrary.open(app))
        check(flat.folderChildren(null,0,12)==null&&flat.page(0,64)?.size==24)
        val first=checkNotNull(flat.page(0,1)).single()
        check(flat.read(first)!=null)
        NativeOfflineAccess.revoke(app)
        check(flat.page(0,1)==null)
        val after=store.photoUsage()
        check(after.used==before.used&&after.reserved==before.reserved&&count(store)==24&&NativePhotoLabNetwork.calls.isEmpty())
        benchOutput+="SN07D1_FOLDER_INDEX: exact nested tree, manual order, unplaced separate, audio excluded, cycle disables only hierarchy, no HTTP\n"
    }

    private fun folderUi(app:Context){
        val gallery=startActivitySync(Intent(app,NativeOfflineLibraryActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as NativeOfflineLibraryActivity
        fun views(v:android.view.View):Sequence<android.view.View> = sequence{
            yield(v)
            if(v is ViewGroup)for(i in 0 until v.childCount)yieldAll(views(v.getChildAt(i)))
        }
        fun all()=views(gallery.window.decorView).toList()
        fun waitUntil(message:String,condition:()->Boolean){
            val deadline=android.os.SystemClock.elapsedRealtime()+20000
            do{
                var done=false
                runOnMainSync{done=condition()}
                if(done)return
                Thread.sleep(100)
            }while(android.os.SystemClock.elapsedRealtime()<deadline)
            error(message)
        }
        fun find(label:String)=all().firstOrNull{it.contentDescription?.toString()==label||
            (it is android.widget.Button&&it.text.toString()==label)}
        fun click(label:String){
            waitUntil("folder control not available: "+label){find(label)?.let{it.isShown&&it.isEnabled}==true&&gallery.hasWindowFocus()}
            runOnMainSync{check(checkNotNull(find(label)).performClick())}
        }
        try{
            click("Carpetas")
            waitUntil("root hierarchy missing"){find("Abrir carpeta: a")!=null&&find("Abrir carpeta: b")!=null}
            runOnMainSync {
                val names=all().mapNotNull{it.contentDescription?.toString()}.filter{it.startsWith("Abrir carpeta:")}
                check(names==listOf("Abrir carpeta: b","Abrir carpeta: a")&&all().none{it is WebView})
            }
            click("Abrir carpeta: a")
            click("Abrir carpeta: child")
            waitUntil("missing explicit unavailable video"){all().filterIsInstance<android.widget.TextView>()
                .any{it.text.toString().endsWith("· Sin copia local")}}
            click("Abrir fotografía de carpeta")
            waitUntil("folder photo did not open"){all().filterIsInstance<android.widget.ImageView>()
                .any{it.contentDescription?.toString()=="Fotografía local"&&it.drawable!=null}}
            runOnMainSync{gallery.onBackPressedDispatcher.onBackPressed()}
            waitUntil("preview did not return to folder"){find("Abrir fotografía de carpeta")?.isShown==true}
            runOnMainSync{gallery.onBackPressedDispatcher.onBackPressed()}
            waitUntil("parent not restored"){find("Abrir carpeta: child")!=null}
            runOnMainSync{gallery.onBackPressedDispatcher.onBackPressed()}
            click("Abrir archivos sin carpeta")
            waitUntil("unplaced files not separated"){all().count{it.contentDescription?.toString()=="Abrir fotografía de carpeta"}==2}
        } finally {
            runOnMainSync{gallery.finish()}
            waitForIdleSync()
        }
        benchOutput+="SN07D2_FOLDER_UI: manual order, nested navigation, local photo, return, missing video, unplaced separate, no WebView\n"
    }

    /** The lab previously ran a real WebView. Seed the native catalog,
     * receipts and proof, then the runner (after force-stop) wipes ONLY
     * the disposable package's WebView directory, NOT app data. */
    private fun libraryWebLossSeed(app:Context){
        val store=NativePhotoStore.get(app)
        val web=File(app.applicationInfo.dataDir,"app_webview")
        check(web.isDirectory&&web.walkTopDown().any{it.isFile}){"No real WebView storage to remove"}
        val data=JSONObject(String(checkNotNull(store.photoCatalogPart(0)),Charsets.UTF_8))
        data.getJSONArray("folders").getJSONObject(0).put("parentKey",JSONObject.NULL)
        data.getJSONObject("catalogIntegrity").put("revision","web-loss")
        val bytes=data.toString().toByteArray(Charsets.UTF_8)
        check(store.savePhotoCatalog(listOf(bytes),"\"hn-catalog-web-loss\"",NativePhotoFiles.sha256(bytes)))
        val (video,row)=originalRows(app).single{it.first.kind==NativeOfflineFiles.Kind.VIDEO}
        NativePhotoLabNetwork.enabled=true
        try{
            NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
            val grant=NativeOfflineAccess.authorize(app,checkNotNull(store.photoCatalog()))
            val body=app.assets.open(row.getString("name")).use{it.readBytes()}
            val inventory=store.originals
            val lease=checkNotNull(inventory.reserveOrRecover(video,inventory.generation(),grant.binding))
            check(ByteArrayInputStream(body).use{inventory.writeReserved(lease,it,grant.binding,{true},{true})})
        } finally{NativePhotoLabNetwork.enabled=false}
        val proof=checkNotNull(NativeOfflineAccess.readerProof(app))
        val lib=checkNotNull(NativeOfflineLibrary.open(app))
        check(lib.folderChildren(null,0,12)?.rows?.map{it.key}==listOf("b","a"))
        check(lib.videoPage(0,12)?.rows?.single()?.storageId()==video.storageId())
        val usage=store.photoUsage()
        File(app.filesDir,"snlab-web-loss.json").writeText(JSONObject()
            .put("sha",proof.grant.sha).put("issuance",proof.issuance)
            .put("used",usage.used).put("reserved",usage.reserved)
            .put("video",video.storageId()).toString())
        File(web,"snlab-loss-marker").writeText("disposable WebView data")
        lib.close()
        check(NativePhotoLabNetwork.calls.isEmpty())
        benchOutput="SN07D3_WEB_LOSS_SEED: existing WebView files, native proof, photos and video receipt\n"
    }

    private fun libraryWebLossReopen(app:Context){
        // Before any Activity is created, prove the real WebView directory
        // was removed by the isolated runner, with no native data clear.
        val web=File(app.applicationInfo.dataDir,"app_webview")
        check(!web.exists()){"WebView directory was not removed"}
        val saved=JSONObject(File(app.filesDir,"snlab-web-loss.json").readText())
        val store=NativePhotoStore.get(app)
        val proof=checkNotNull(NativeOfflineAccess.readerProof(app))
        check(proof.grant.sha==saved.getString("sha")&&proof.issuance==saved.getString("issuance"))
        check(NativeDeviceCredential.read(app).token==NativePhotoLabNetwork.token)
        check(NativePhotoLabNetwork.cookie()==null&&NativeOfflineLibrary.canOffer(app))
        val lib=checkNotNull(NativeOfflineLibrary.open(app))
        val rows=checkNotNull(lib.page(0,64))
        check(rows.size==24)
        val data=JSONObject(String(checkNotNull(store.photoCatalogPart(0)),Charsets.UTF_8)).getJSONArray("items")
        val hashes=(0 until data.length()).map{data.getJSONObject(it)}
            .filter{it.has("labSha")}.associate{it.getString("key") to it.getString("labSha")}
        for(id in rows)check(NativePhotoFiles.sha256(checkNotNull(lib.read(id)).second)==hashes[id.mediaKey])
        check(lib.folderChildren(null,0,12)?.rows?.map{it.key}==listOf("b","a"))
        val child=checkNotNull(lib.folderViewPage("child",false,0,12))
        check(child.rows.filterIsInstance<NativeOfflineLibrary.FolderItem.Photo>().single().id.mediaKey=="bench-1")
        val video=child.rows.filterIsInstance<NativeOfflineLibrary.FolderItem.Video>().single()
        check(video.registered&&video.media.storageId()==saved.getString("video"))
        val token=checkNotNull(NativeOriginalPlayback.authorizeOfflineVideo(app,lib,video.media.storageId()))
        val grant=checkNotNull(NativeOriginalPlayback.consume(token))
        check(NativeOriginalPlayback.allowed(app,grant))
        check(NativePhotoFiles.sha256(grant.copy.file.readBytes())==video.media.sourceSha)
        val usage=store.photoUsage()
        check(usage.used==saved.getLong("used")&&usage.reserved==saved.getLong("reserved")&&count(store)==24)
        check(!web.exists()&&NativePhotoLabNetwork.calls.isEmpty())
        NativeOfflineAccess.revoke(app)
        check(!lib.current()&&!NativeOriginalPlayback.allowed(app,grant)&&NativeOfflineLibrary.open(app)==null)
        benchOutput="SN07D3_WEB_LOSS_REOPEN: removed WebView data, same native proof, 24 exact JPEGs, folders, verified video, revocation, no HTTP\n"
    }

    /** Direct device authentication and a conditional catalog request. No
     * WebView cookie access or bridge, no mutation of committed bytes/grants. */
    private fun nativeCatalogBootstrap(app:Context){
        val store=NativePhotoStore.get(app)
        val previous=checkNotNull(store.photoCatalog())
        val before=store.photoUsage()
        val grant=NativeOfflineAccess.read(app)
        val raw=ByteArrayOutputStream().apply{
            for(i in 0 until previous.parts)write(checkNotNull(store.photoCatalogPart(i)))
        }.toByteArray()
        val newer=JSONObject(String(raw,Charsets.UTF_8))
        newer.getJSONObject("catalogIntegrity").put("revision","native-direct")
        val bytes=newer.toString().toByteArray(Charsets.UTF_8)
        val tag="\"hn-catalog-native-direct\""
        NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
        NativePhotoLabNetwork.enabled=true
        NativePhotoLabNetwork.protocol=true
        NativePhotoLabNetwork.forbidCookie=true
        NativePhotoLabNetwork.catalogExpectedTag=previous.etag
        try{
            fun fetch()=NativeCatalogBootstrap.fetch(app,false,NativePhotoCancellation()){true}
            NativePhotoLabNetwork.catalogStatus=304
            NativePhotoLabNetwork.catalogTag=previous.etag
            check((fetch() as? NativeCatalogBootstrap.Result.Unchanged)?.catalog==previous)
            check(NativePhotoLabNetwork.calls.toList()==listOf("auth","bootstrap"))
            NativePhotoLabNetwork.calls.clear()
            NativePhotoLabNetwork.catalogStatus=200
            NativePhotoLabNetwork.catalogTag=tag
            NativePhotoLabNetwork.catalogBody=bytes
            val staged=checkNotNull(fetch() as? NativeCatalogBootstrap.Result.Staged)
            check(staged.catalog.etag==tag&&staged.catalog.sha==NativePhotoFiles.sha256(bytes))
            check(staged.parts.size==staged.catalog.parts&&NativePhotoLabNetwork.calls.toList()==listOf("auth","bootstrap"))
            NativePhotoLabNetwork.calls.clear()
            NativePhotoLabNetwork.catalogBody=JSONObject(String(bytes,Charsets.UTF_8)).apply{
                getJSONObject("catalogIntegrity").put("items",-1)
            }.toString().toByteArray(Charsets.UTF_8)
            check(fetch()==null)
            NativePhotoLabNetwork.catalogBody=bytes
            NativePhotoLabNetwork.catalogStatus=304
            check(fetch()==null) // wrong 304 ETag
            NativePhotoLabNetwork.catalogStatus=200
            NativePhotoLabNetwork.catalogChangeConnection=true
            check(fetch()==null)
            NativePhotoLabNetwork.catalogChangeConnection=false
            NativePhotoLabNetwork.connectionTag="snlab-connection"
            NativePhotoLabNetwork.protocol=false
            check(fetch()==null)
            NativePhotoLabNetwork.protocol=true
            val canceled=NativePhotoCancellation().apply{cancel()}
            check(NativeCatalogBootstrap.fetch(app,false,canceled){true}==null)
            NativeDeviceCredential.revoke(app)
            check(fetch()==null)
            check(store.photoCatalog()==previous&&NativeOfflineAccess.read(app)==grant&&
                store.photoUsage().used==before.used&&store.photoUsage().reserved==before.reserved)
            for(i in 0 until previous.parts)check(store.photoCatalogPart(i)!=null)
            benchOutput="SN09B_NATIVE_BOOTSTRAP: device only, one ETag request, 304/200, invalid integrity, wrong ETag, network change, cancellation and revoked device denied, catalog retained\n"
        }finally{
            NativePhotoLabNetwork.forbidCookie=false
            NativePhotoLabNetwork.enabled=false
            NativePhotoLabNetwork.catalogChangeConnection=false
        }
    }

    private fun nativeDeviceAuthority(app:Context){
        val store=NativePhotoStore.get(app)
        val previous=checkNotNull(store.photoCatalog())
        NativeOfflineAccess.revoke(app)
        NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
        NativePhotoLabNetwork.enabled=true
        NativePhotoLabNetwork.protocol=true
        NativePhotoLabNetwork.forbidCookie=true
        NativePhotoLabNetwork.catalogExpectedTag=previous.etag
        NativePhotoLabNetwork.catalogTag=previous.etag
        NativePhotoLabNetwork.catalogStatus=304
        try{
            check(NativeCatalogBootstrap.refresh(app,false,NativePhotoCancellation()){true}
                is NativeCatalogBootstrap.Result.Unchanged)
            check(NativeOfflineAccess.nativeReaderProof(app)?.deviceOwned==true)
            check(NativePhotoLabNetwork.calls.toList()==listOf("auth","bootstrap"))
            NativePhotoLabNetwork.calls.clear()
            val oldBinding=checkNotNull(NativeOfflineAccess.nativeReaderProof(app)).grant.binding
            val raw=ByteArrayOutputStream().apply{
                for(i in 0 until previous.parts)write(checkNotNull(store.photoCatalogPart(i)))
            }.toByteArray()
            NativePhotoLabNetwork.catalogBody=JSONObject(String(raw,Charsets.UTF_8)).apply{
                getJSONObject("catalogIntegrity").put("revision","native-local-authority")
            }.toString().toByteArray(Charsets.UTF_8)
            NativePhotoLabNetwork.catalogStatus=200
            NativePhotoLabNetwork.catalogTag="\"hn-catalog-native-local-authority\""
            check(NativeCatalogBootstrap.refresh(app,false,NativePhotoCancellation()){true}
                is NativeCatalogBootstrap.Result.Staged)
            val committed=checkNotNull(store.photoCatalog())
            check(committed!=previous&&committed.etag==NativePhotoLabNetwork.catalogTag)
            check(NativeOfflineAccess.nativeReaderProof(app)?.grant?.binding==oldBinding)
            check(NativePhotoLabNetwork.calls.toList()==listOf("auth","bootstrap"))
            NativePhotoLabNetwork.calls.clear()
            NativePhotoLabNetwork.protocol=false
            fun verifyLocal(){
                check(NativeOfflineLibrary.canOffer(app))
                val lib=checkNotNull(NativeOfflineLibrary.open(app))
                try{
                    check(lib.deviceOwned()&&lib.current()&&checkNotNull(lib.page(0,12)).isNotEmpty())
                }finally{lib.close()}
                check(NativePhotoLabNetwork.calls.isEmpty())
            }
            verifyLocal()
            NativePhotoLabNetwork.enabled=false
            verifyLocal()
            val prefs=app.getSharedPreferences("hn_native_offline_access_v1",Context.MODE_PRIVATE)
            val saved=checkNotNull(prefs.getString("nativeGrant",null))
            check(prefs.edit().putString("nativePending",saved).remove("nativeGrant").commit())
            verifyLocal()
            NativeDeviceCredential.revoke(app)
            check(!NativeOfflineLibrary.canOffer(app)&&NativeOfflineLibrary.open(app)==null)
            NativeOfflineAccess.revoke(app)
            check(store.photoCatalog()==committed&&NativePhotoLabNetwork.calls.isEmpty())
            benchOutput="SN09B2_LOCAL_AUTHORITY: native 304/200 grant, online without server, offline, journal recovery and revoke; no browser or read-side network\n"
        }finally{
            NativePhotoLabNetwork.forbidCookie=false
            NativePhotoLabNetwork.enabled=false
            NativeOfflineAccess.revoke(app)
        }
    }

    /** The actual authorization/manifest/request and physical receipt path.
     * WorkManager scheduling is not faked as success: the lab has no INTERNET. */
    private fun nativeVideoAuthority(app:Context){
        val store=NativePhotoStore.get(app)
        val inventory=store.originals
        val previous=checkNotNull(store.photoCatalog())
        val (_,hd)=hdRow(app)
        val row=JSONObject(hd.toString()).put("key","native-worker-video")
        val media=checkNotNull(NativeOriginalSelection.parse(NativeOfflineFiles.Kind.VIDEO,row))
        val raw=ByteArrayOutputStream().apply{
            for(i in 0 until previous.parts)write(checkNotNull(store.photoCatalogPart(i)))
        }.toByteArray()
        val catalog=JSONObject(String(raw,Charsets.UTF_8))
        val items=catalog.getJSONArray("items").put(row)
        catalog.getJSONObject("catalogIntegrity").put("revision","native-video-authority").put("items",items.length())
        val bytes=catalog.toString().toByteArray(Charsets.UTF_8)
        check(store.savePhotoCatalog(listOf(bytes),"\"hn-catalog-native-video-authority\"",NativePhotoFiles.sha256(bytes)))
        val body=android.util.Base64.decode("GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAJPEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEjTbuMU6uEHFO7a1OsggI57AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAj0AAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WItXgdE7koH5ucgQAitZyDdW5kiIEAhoVWX1ZQOYOBASPjg4QL68IA4JCwgWC6gUCagQJVsIRVuYEBElTDZ0B/c3OfY8CAZ8iZRaOHRU5DT0RFUkSHjExhdmY2MS43LjEwM3Nz2mPAi2PFiLV4HRO5KB+bZ8ilRaOHRU5DT0RFUkSHmExhdmM2MS4xOS4xMDEgbGlidnB4LXZwOWfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDEuMDAwMDAwMDAwAB9DtnVAi+eBAKOugQAAgIJJg0IABfAD9gA4JBwYQgAAMGAAAGc///81M3/////sUwf////jp1GKYKOUgQDIAIYAQJKcAElAAAMgAABY9gCjlIEBkACGAECSnABKwAADIAAAWPYAo5SBAlgAhgBAkpwAScAAAyAAAFj2AKOUgQMgAIYAQJKcAEigAAMgAABY9gAcU7trkbuPs4EAt4r3gQHxggGo8IED",android.util.Base64.NO_WRAP)
        check(body.size<media.bytes)
        val manifest=JSONObject().put("sourceKey",media.mediaKey)
            .put("sourceProof",JSONArray().put(media.mediaKey).put(media.accountId).put(media.remoteId)
                .put(media.revision).put(media.mime).put(media.bytes).put(media.sourceSha?:JSONObject.NULL).toString())
            .put("remoteId","lab-video-derivative").put("mimeType","video/webm")
            .put("originalSize",media.bytes).put("compressedSize",body.size)
            .put("compressedSha256",NativePhotoFiles.sha256(body)).put("storedAt","lab-v1")
        NativePhotoLabNetwork.enabled=true
        NativePhotoLabNetwork.protocol=true
        NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
        NativeOfflineAccess.authorize(app,checkNotNull(store.photoCatalog()))
        check(NativeOfflineAccess.promoteLegacy(app))
        val proof=checkNotNull(NativeOfflineAccess.nativeReaderProof(app))
        val binding=proof.grant.binding
        NativePhotoLabNetwork.forbidCookie=true
        NativePhotoLabNetwork.nativeVideoMode=true
        NativePhotoLabNetwork.nativeVideoManifest=manifest
        NativePhotoLabNetwork.nativeVideoBytes=body
        NativePhotoLabNetwork.originalRows=mapOf(media.mediaKey to row)
        try{
            val network=NativeOfflineNetwork(app)
            NativePhotoLabNetwork.catalogStatus=304
            NativePhotoLabNetwork.catalogTag=checkNotNull(store.photoCatalog()).etag
            NativePhotoLabNetwork.catalogExpectedTag=NativePhotoLabNetwork.catalogTag
            check(NativePhotoQueueController.beginLegacyCatalogMutation())
            try{
                check(runCatching{NativeOriginalDeviceSession.openWithCatalog(app,network,proof.credentialWitness,binding,true){true}}.isFailure)
                check(NativePhotoLabNetwork.calls.isEmpty())
            }finally{NativePhotoQueueController.endLegacyCatalogMutation()}
            val device=checkNotNull(NativeOriginalDeviceSession.openWithCatalog(app,network,proof.credentialWitness,binding,true){true})
            val auth=NativeOriginalAuthorization(network,true,device){true}
            check(NativeOriginalSelection.fingerprint(auth.currentSession(binding))!=binding)
            check(runCatching{auth.currentSession("f".repeat(64))}.isFailure)
            val resolver=NativeCompressedVideoResolver(network,true,auth){true}
            check(resolver.candidates(binding)==listOf(media))
            val copy=checkNotNull(resolver.resolve(media,binding))
            val spec=NativeOriginalInventory.Body.compressed(copy)
            val receipt=checkNotNull(inventory.reserveOrRecover(media,inventory.generation(),binding,spec))
            network.client(120,true).newCall(resolver.request(copy,binding)).execute().use{response->
                check(response.code==200)
                check(checkNotNull(response.body).byteStream().use{stream->
                    inventory.writeReserved(receipt,stream,binding,
                        {device.current()},{resolver.resolve(media,binding)==copy})
                })
            }
            check(inventory.hasVerifiedCopy(media,binding))
            check(NativePhotoLabNetwork.calls.toList()==listOf("auth","bootstrap","video/list","original/video/native-worker-video",
                "video/manifest","video/content","video/manifest"))
            NativePhotoLabNetwork.calls.clear()
            // A real temporary audio receipt is deliberately expired ONLY
            // in the disposable lab. Native maintenance must not remove the
            // verified persistent compressed video or consult browser/server.
            val (audio, audioRow)=originalRows(app).single{it.first.kind==NativeOfflineFiles.Kind.AUDIO}
            val audioBytes=app.assets.open(audioRow.getString("name")).use{it.readBytes()}
            val audioLease=checkNotNull(inventory.reserveOrRecover(audio,inventory.generation(),binding))
            check(ByteArrayInputStream(audioBytes).use{inventory.writeReserved(audioLease,it,binding,{true},{true})})
            synchronized(store){
                check(store.writableDatabase.update("original_copies",android.content.ContentValues().apply{put("expires_at",0L)},
                    "id=?",arrayOf(audio.storageId()))==1)
            }
            check(NativeOriginalLocalMaintenance.run(inventory))
            check(inventory.hasVerifiedCopy(media,binding))
            check(store.readableDatabase.query("original_copies",arrayOf("id"),"id=?",arrayOf(audio.storageId()),null,null,null)
                .use{!it.moveToFirst()})
            check(NativePhotoLabNetwork.calls.isEmpty())
            NativePhotoLabNetwork.enabled=false
            check(NativeOriginalLocalMaintenance.run(inventory))
            check(!device.current()&&runCatching{auth.currentSession(binding)}.isFailure)
            val library=checkNotNull(NativeOfflineLibrary.open(app))
            val playback=checkNotNull(NativeOriginalPlayback.consume(checkNotNull(
                NativeOriginalPlayback.authorizeOfflineVideo(app,library,media.storageId()))))
            check(NativeOriginalPlayback.allowed(app,playback)&&playback.copy.file.readBytes().contentEquals(body))
            check(NativePhotoLabNetwork.calls.isEmpty())
            NativePhotoLabNetwork.enabled=true
            nativeVideoControlUi(app)
            NativePhotoLabNetwork.enabled=false
            check(inventory.hasVerifiedCopy(media,binding)&&NativePhotoLabNetwork.calls.isEmpty())
            NativeDeviceCredential.revoke(app)
            check(!NativeOriginalPlayback.allowed(app,playback))
            check(NativeOriginalLocalMaintenance.run(inventory))
            check(playback.copy.file.readBytes().contentEquals(body)&&NativePhotoLabNetwork.calls.isEmpty())
            library.close()
            benchOutput="SN09B5_NATIVE_VIDEO_AUTH: one native auth, pinned manifest and exact stored WebM, local playback grant, wrong binding/network/revoke denied, no browser\n"+
                "SN09B52_LOCAL_MAINTENANCE: online/offline/revoked, expired temporary receipt removed, persistent WebM intact, no HTTP or browser\n"+
                "SN09B53_NATIVE_VIDEO_UI: exclusive catalog, ETag, video control, ticket retained after Activity recreation, pause, copies intact\n"
        }finally{
            NativePhotoLabNetwork.forbidCookie=false
            NativePhotoLabNetwork.nativeVideoMode=false
            NativePhotoLabNetwork.enabled=false
            NativePhotoLabNetwork.originalRows=emptyMap()
            NativeOfflineAccess.revoke(app)
            NativeDeviceCredential.revoke(app)
            check(inventory.revokeAll())
        }
    }

    /** Real WorkManager queue/pause with actual emulator Wi-Fi/data off.
     * Simulate a validated but non-Wi-Fi route for the control, then no
     * connection on reopen. Even if the emulator schedules a worker, the
     * real worker's Wi-Fi gate must keep it queued/retrying, without HTTP. */
    private fun nativeVideoControlUi(app:Context){
        fun launch()=startActivitySync(Intent(app,NativeOfflineLibraryActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as NativeOfflineLibraryActivity
        // The UI may enqueue over a validated metered route. The worker
        // must not be allowed to authenticate or finish a synthetic transfer.
        val wasEnabled=NativePhotoLabNetwork.enabled
        val wasRoute=NativePhotoLabNetwork.routeOnlyOnline
        NativePhotoLabNetwork.enabled=false
        NativePhotoLabNetwork.routeOnlyOnline=true
        var gallery=launch()
        fun views(v:android.view.View):Sequence<android.view.View> = sequence{
            yield(v)
            if(v is ViewGroup)for(i in 0 until v.childCount)yieldAll(views(v.getChildAt(i)))
        }
        fun all()=views(gallery.window.decorView).toList()
        fun waitUntil(message:String,condition:()->Boolean){
            val deadline=android.os.SystemClock.elapsedRealtime()+25000
            do{
                var done=false
                runOnMainSync{done=condition()}
                if(done)return
                Thread.sleep(100)
            }while(android.os.SystemClock.elapsedRealtime()<deadline)
            var summary=""
            runOnMainSync{summary=all().filterIsInstance<android.widget.TextView>().joinToString(" | "){it.text.toString()}}
            val state=NativeOriginalScheduler.deviceStatus(app,null)
            error("$message: scheduler=$state, UI=$summary, calls=${NativePhotoLabNetwork.calls.toList()}")
        }
        fun button(label:String)=all().filterIsInstance<android.widget.Button>().firstOrNull{it.text.toString()==label}
        fun click(label:String){
            waitUntil("video control unavailable: "+label){button(label)?.let{it.isShown&&it.isEnabled}==true&&gallery.hasWindowFocus()}
            runOnMainSync{check(checkNotNull(button(label)).performClick())}
        }
        try{
            click("Videos")
            click("Sincronizar videos")
            waitUntil("video ticket not visible"){button("Pausar videos")?.isEnabled==true}
            val job=NativeOriginalScheduler.deviceStatus(app,null)
            check(job.id!=null&&job.active()&&!job.planned)
            check(NativeOriginalScheduler.status(app,null).id==null)
            NativePhotoLabNetwork.routeOnlyOnline=false
            runOnMainSync{gallery.finish()}
            waitUntil("previous gallery not destroyed"){gallery.isDestroyed}
            waitForIdleSync()
            val afterClose=NativeOriginalScheduler.deviceStatus(app,null)
            check(afterClose.id==job.id&&afterClose.active()){"video ticket changed while closed: $afterClose, original=$job, calls=${NativePhotoLabNetwork.calls.toList()}"}
            gallery=launch()
            click("Videos")
            waitUntil("video ticket lost on reopen"){button("Pausar videos")?.isEnabled==true}
            check(NativeOriginalScheduler.deviceStatus(app,null).id==job.id)
            click("Pausar videos")
            waitUntil("video pause not shown"){all().filterIsInstance<android.widget.TextView>().any{it.text.toString()=="Videos pausados"}}
            val paused=NativeOriginalScheduler.deviceStatus(app,null)
            check(paused.id==job.id&&paused.state=="CANCELLED")
            waitUntil("local video lost on pause"){all().any{it.contentDescription?.toString()?.startsWith("Abrir video local:")==true}}
            runOnMainSync{check(all().none{it is WebView})}
        }finally{
            runOnMainSync{gallery.finish()}
            waitForIdleSync()
            NativePhotoLabNetwork.enabled=wasEnabled
            NativePhotoLabNetwork.routeOnlyOnline=wasRoute
        }
    }

    /** Existing password endpoint, then device proof and ETag; no browser.
     * The final phase uses synthetic credentials and the disposable DB only. */
    private fun nativeEnrollment(app:Context){
        val store=NativePhotoStore.get(app)
        val catalog=checkNotNull(store.photoCatalog())
        val usage=store.photoUsage()
        NativeOfflineAccess.revoke(app)
        NativeDeviceCredential.revoke(app)
        NativePhotoLabNetwork.forbidCookie=true
        NativePhotoLabNetwork.protocol=true
        NativePhotoLabNetwork.catalogExpectedTag=catalog.etag
        NativePhotoLabNetwork.catalogTag=catalog.etag
        fun enroll():NativeDeviceEnrollment.Outcome{
            val password="lab-password".toCharArray()
            val result=NativeDeviceEnrollment.enroll(app,password,NativePhotoCancellation()){true}
            check(password.all{it=='\u0000'})
            return result
        }
        fun recover()=NativeDeviceEnrollment.recover(app,NativePhotoCancellation()){true}
        try{
            NativePhotoLabNetwork.enabled=false
            check(enroll()==NativeDeviceEnrollment.Outcome.OFFLINE)
            check(NativePhotoLabNetwork.calls.isEmpty())
            NativePhotoLabNetwork.enabled=true
            check(recover()==NativeDeviceEnrollment.Outcome.NEED_PASSWORD)
            check(NativePhotoLabNetwork.calls.isEmpty())
            NativePhotoLabNetwork.loginStatus=401
            check(enroll()==NativeDeviceEnrollment.Outcome.REJECTED)
            check(NativeDeviceCredential.read(app).token==null)
            NativePhotoLabNetwork.loginStatus=429
            check(enroll()==NativeDeviceEnrollment.Outcome.RATE_LIMITED)
            check(NativeDeviceCredential.read(app).token==null)
            check(NativePhotoLabNetwork.calls.toList()==listOf("login","login"))
            NativePhotoLabNetwork.calls.clear()
            val revision=NativeDeviceCredential.revision(app)
            NativeDeviceCredential.revoke(app)
            check(!NativeDeviceCredential.installFirst(app,NativePhotoLabNetwork.token,revision){true})
            check(NativePhotoQueueController.beginLegacyCatalogMutation())
            try{check(enroll()==NativeDeviceEnrollment.Outcome.BUSY)}
            finally{NativePhotoQueueController.endLegacyCatalogMutation()}
            check(NativePhotoLabNetwork.calls.isEmpty())
            NativePhotoLabNetwork.loginStatus=200
            NativePhotoLabNetwork.catalogStatus=503
            check(enroll()==NativeDeviceEnrollment.Outcome.RETRY)
            check(NativePhotoLabNetwork.calls.toList()==listOf("login","auth","bootstrap"))
            check(NativeDeviceCredential.read(app).token==NativePhotoLabNetwork.token)
            check(NativeOfflineAccess.nativeReaderProof(app)==null)
            check(NativeOfflineLibrary.open(app)==null)
            val witness=NativeDeviceCredential.recordWitness(app)
            NativePhotoLabNetwork.calls.clear()
            NativePhotoLabNetwork.catalogStatus=304
            check(recover()==NativeDeviceEnrollment.Outcome.READY)
            check(NativePhotoLabNetwork.calls.toList()==listOf("auth","bootstrap"))
            check(NativeDeviceCredential.recordWitness(app)==witness)
            check(NativeOfflineAccess.nativeReaderProof(app)?.credentialWitness==witness)
            NativePhotoLabNetwork.calls.clear()
            NativePhotoLabNetwork.enabled=false
            check(recover()==NativeDeviceEnrollment.Outcome.READY)
            val library=checkNotNull(NativeOfflineLibrary.open(app))
            try{check(library.deviceOwned()&&library.current()&&checkNotNull(library.page(0,12)).isNotEmpty())}
            finally{library.close()}
            check(NativePhotoLabNetwork.calls.isEmpty()&&store.photoCatalog()==catalog)
            check(store.photoUsage().used==usage.used)
            NativeDeviceCredential.revoke(app)
            check(!NativeOfflineLibrary.canOffer(app)&&NativeOfflineLibrary.open(app)==null)
            benchOutput="SN09B6_NATIVE_ENROLLMENT: password route, rate limit, canceled credential replacement, exclusive bootstrap, retry without password, offline read, no browser or body deletion\n"
        }finally{
            NativePhotoLabNetwork.enabled=false
            NativePhotoLabNetwork.forbidCookie=false
            NativeOfflineAccess.revoke(app)
            NativeDeviceCredential.revoke(app)
        }
    }

    /** Real launcher/form integration; no browser cookie, server or network
     * permission in the lab. Setup once, cold offline launch, recover native. */
    private fun nativeEnrollmentUi(app:Context){
        val catalog=checkNotNull(NativePhotoStore.get(app).photoCatalog())
        NativeOfflineAccess.revoke(app)
        NativeDeviceCredential.revoke(app)
        NativePhotoLabNetwork.enabled=true
        NativePhotoLabNetwork.forbidCookie=true
        NativePhotoLabNetwork.protocol=true
        NativePhotoLabNetwork.catalogExpectedTag=catalog.etag
        NativePhotoLabNetwork.catalogTag=catalog.etag
        NativePhotoLabNetwork.catalogStatus=304
        fun views(v:android.view.View):Sequence<android.view.View> = sequence{
            yield(v)
            if(v is ViewGroup)for(i in 0 until v.childCount)yieldAll(views(v.getChildAt(i)))
        }
        fun all(activity:Activity)=views(activity.window.decorView).toList()
        fun launch()=startActivitySync(Intent(app,MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
        var launcher:MainActivity?=null
        var gallery:NativeOfflineLibraryActivity?=null
        fun waitUntil(message:String,condition:()->Boolean){
            val deadline=android.os.SystemClock.elapsedRealtime()+25000
            do{
                var done=false
                runOnMainSync{done=condition()}
                if(done)return
                Thread.sleep(100)
            }while(android.os.SystemClock.elapsedRealtime()<deadline)
            error(message)
        }
        fun button(activity:Activity,label:String)=all(activity).filterIsInstance<android.widget.Button>()
            .firstOrNull{it.text.toString()==label&&it.isShown&&it.isEnabled}
        fun submit(activity:MainActivity,label:String){
            waitUntil("native access control unavailable: "+label){button(activity,label)!=null&&activity.hasWindowFocus()}
            runOnMainSync{
                check(all(activity).none{it is WebView})
                if(label=="Entrar"){
                    val input=all(activity).filterIsInstance<android.widget.EditText>().single()
                    check(!input.isSaveEnabled)
                    input.setText("lab-password")
                }
                check(checkNotNull(button(activity,label)).performClick())
            }
        }
        fun captureGallery(action:()->Unit):NativeOfflineLibraryActivity{
            val monitor=addMonitor(NativeOfflineLibraryActivity::class.java.name,null,false)
            val opened=try{
                action()
                checkNotNull(waitForMonitorWithTimeout(monitor,25000)) as NativeOfflineLibraryActivity
            }finally{removeMonitor(monitor)}
            waitUntil("admitted library did not render"){
                all(opened).filterIsInstance<android.widget.GridView>().singleOrNull()?.count?.let{it>0}==true
            }
            runOnMainSync{check(all(opened).none{it is WebView}&&all(checkNotNull(launcher)).none{it is WebView})}
            return opened
        }
        fun closeBoth(){
            val g=checkNotNull(gallery);val l=checkNotNull(launcher)
            runOnMainSync{g.finish()}
            waitUntil("native entry did not close cleanly"){g.isDestroyed&&l.isDestroyed}
            gallery=null;launcher=null
        }
        try{
            launcher=launch()
            val first=checkNotNull(launcher)
            waitUntil("first login did not stay native"){button(first,"Entrar")!=null}
            check(NativePhotoLabNetwork.calls.isEmpty())
            NativePhotoLabNetwork.loginStatus=401
            submit(first,"Entrar")
            waitUntil("native rejection not shown"){
                all(first).filterIsInstance<android.widget.TextView>().any{it.text.toString().contains("Contraseña incorrecta")}
            }
            check(NativeDeviceCredential.read(app).token==null)
            NativePhotoLabNetwork.loginStatus=200
            NativePhotoLabNetwork.calls.clear()
            gallery=captureGallery{submit(first,"Entrar")}
            check(NativePhotoLabNetwork.calls.toList()==listOf("login","auth","bootstrap"))
            check(NativeOfflineAccess.nativeReaderProof(app)!=null)
            closeBoth()
            NativePhotoLabNetwork.calls.clear()
            NativePhotoLabNetwork.enabled=false
            gallery=captureGallery{launcher=launch()}
            check(NativePhotoLabNetwork.calls.isEmpty())
            closeBoth()
            NativeOfflineAccess.revoke(app)
            NativePhotoLabNetwork.enabled=true
            launcher=launch()
            val recovery=checkNotNull(launcher)
            waitUntil("existing token did not offer native recovery"){
                button(recovery,"Recuperar biblioteca")!=null&&all(recovery).none{it is android.widget.EditText||it is WebView}
            }
            check(NativePhotoLabNetwork.calls.isEmpty())
            gallery=captureGallery{submit(recovery,"Recuperar biblioteca")}
            check(NativePhotoLabNetwork.calls.toList()==listOf("auth","bootstrap"))
            closeBoth()
            benchOutput="SN09B62_NATIVE_ENTRY: explicit password, rejection, native gallery, cold reopen offline without HTTP, credential recovery without password or WebView\n"
        }finally{
            runOnMainSync{gallery?.finish();launcher?.finish()}
            NativePhotoLabNetwork.enabled=false
            NativePhotoLabNetwork.forbidCookie=false
            NativeOfflineAccess.revoke(app)
            NativeDeviceCredential.revoke(app)
        }
    }

    private fun reopen(app:Context) {
        val store=NativePhotoStore.get(app)
        val catalog=checkNotNull(store.photoCatalog())
        check(NativeOfflinePreferences.read(app)?.maxBytes==quota)
        check(store.photoUsage().used>0&&store.photoUsage().reserved==0L)
        check(count(store)==4)
        val gridRow=NativePhotoPlanner.catalogRows(store,catalog){true}.single{it.key==legacy.mediaKey}
        val grid=checkNotNull(NativeThumbnailRetentionPolicy.gridIdentity(gridRow))
        for(id in listOf(official,official.copy(kind="preview"),grid,cover))
            check(store.openVerified(id)?.use{it.read()>=0}==true)
        val sourceRow=NativePhotoPlanner.catalogRows(store,catalog){true}.single{it.key==official.mediaKey}
        val upgrade=checkNotNull(NativePhotoSourcePolicy.previewUpgrade(sourceRow,official.copy(kind="preview")))
        check(checkNotNull(store.openVerified(official.copy(kind="preview"))).use{NativePhotoFiles.sha256(it.readBytes())}==upgrade.to.sha)
        check(checkNotNull(store.openVerified(official)).use{NativePhotoFiles.sha256(it.readBytes())}==upgrade.from.sha)
        val journal=checkNotNull(NativePhotoSyncJournal.read(app))
        check(journal.status(catalog,"native-photo-queue:lab-after-stop")=="interrupted")
        val plan=NativePhotoPlanner.plan(store,catalog){true}
        check(plan.photos==2&&plan.thumbnailsReady==1&&plan.previewsReady==1&&plan.pending.size==2)
        val (run,resumed)=NativePhotoSyncJournal.start(app,catalog,"native-photo-queue:lab-after-stop")
        check(resumed)
        check(NativePhotoSyncJournal.finish(app,run.id,run.owner,"partial",catalog).state=="partial")
        check(store.photoUsage().used>0&&count(store)==4)
        // Explicit local clear in the isolated package only.
        NativeOfflinePreferences.onClear(app,true)
        NativePhotoSyncJournal.clear(app)
        NativeOfflineAccess.revoke(app)
        check(store.clearPilot())
        check(store.photoUsage().used==0L&&store.photoUsage().reserved==0L&&count(store)==0)
        check(store.photoCatalog()==null&&NativePhotoSyncJournal.read(app)==null)
        check(NativeOfflinePreferences.read(app)?.enabled==true)
    }
}

