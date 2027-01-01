package com.havananice.cloud

import android.Manifest
import android.app.Activity
import android.app.Instrumentation
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.os.Bundle
import android.os.SystemClock
import android.view.ViewGroup
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Real bundled Cloud UI with synthetic, attested device media only. */
class OriginalCloudLabInstrumentation : Instrumentation() {
    private var phase = ""
    private var benchmark = ""
    override fun onCreate(arguments: Bundle?) {
        super.onCreate(arguments)
        phase = arguments?.getString("phase").orEmpty()
        start()
    }
    override fun onStart() {
        try {
            val app=targetContext.applicationContext
            check(app.packageName=="com.havananice.cloud.snlab")
            check(AppConfig.BASE_URL=="https://native-photo-lab.invalid")
            check(app.checkSelfPermission(Manifest.permission.INTERNET)==PackageManager.PERMISSION_DENIED)
            check(NativePhotoQueueFeature.ENABLED)
            when(phase) { "seed" -> seed(app); "open", "reopen", "synced-reopen" -> open(app); "sync" -> sync(app); "sync-recovery" -> syncRecovery(app); "permanent" -> permanent(app); "read-contention" -> readContention(app); "warm-intent" -> warmIntent(app); else -> error("unknown phase") }
            finish(Activity.RESULT_OK, Bundle().apply { putString("stream","ORIGINAL_CLOUD_OK:$phase\n"+benchmark) })
        } catch(e:Throwable) {
            finish(Activity.RESULT_CANCELED, Bundle().apply { putString("stream","ORIGINAL_CLOUD_FAIL:$phase\n"+e.stackTraceToString()) })
        }
    }
    private val account="google:lab"
    private val revision="2026-01-01T00:00:00Z"
    private val folder="SN10 Album local"
    private val photo="SN10-photo"
    private val video="SN10-video"
    private fun seed(app:Context) {
        val store=NativePhotoStore.get(app)
        check(store.photoCatalog()==null)
        val bitmap=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888)
        bitmap.eraseColor(android.graphics.Color.BLUE)
        val body=ByteArrayOutputStream().use { check(bitmap.compress(Bitmap.CompressFormat.JPEG,90,it)); it.toByteArray() }
        bitmap.recycle()
        val sha=NativePhotoFiles.sha256(body)
        for(kind in listOf("thumbnail","preview")){
            val id=NativePhotoIdentity(account,photo,revision,kind)
            check(ByteArrayInputStream(body).use{store.importVerified(id,"image/jpeg",body.size.toLong(),sha,it)})
        }
        for(kind in listOf("thumbnail","preview")){
            val id=NativePhotoIdentity("drime:primary","drime:1",revision,kind)
            check(ByteArrayInputStream(body).use{store.importVerified(id,"image/jpeg",body.size.toLong(),sha,it)})
        }
        val accounts=JSONArray().put(JSONObject().put("id",account).put("email","lab@example.invalid")
            .put("displayName","Lab").put("quotaLimit",JSONObject.NULL).put("quotaUsage",0).put("connectedAt",revision))
            .put(JSONObject().put("id","drime:primary").put("email","drime@example.invalid")
                .put("displayName","Drime Lab").put("quotaLimit",JSONObject.NULL).put("quotaUsage",0).put("connectedAt",revision))
        val folders=JSONArray().put(JSONObject().put("key","sn10-folder").put("name",folder)
            .put("parentKey",JSONObject.NULL).put("createdAt",revision))
        val items=JSONArray().put(JSONObject().put("key",photo).put("remoteId","lab-remote").put("accountId",account)
            .put("accountEmail","lab@example.invalid").put("storageProvider","google-drive").put("name","SN10-local.jpg")
            .put("size",body.size).put("mimeType","image/jpeg").put("eventName","").put("folderKey","sn10-folder")
            .put("uploadedAt",revision).put("source","app"))
        val videoBytes=app.assets.open("sn10-local-video.webm").use{it.readBytes()}
        val videoRow=JSONObject().put("key",video).put("remoteId","lab-video-remote").put("accountId",account)
            .put("accountEmail","lab@example.invalid").put("storageProvider","google-drive").put("name","SN10-local.mp4")
            .put("size",videoBytes.size*4L).put("mimeType","video/mp4").put("eventName","")
            .put("folderKey","sn10-folder").put("uploadedAt",revision).put("source","app")
        items.put(videoRow)
        items.put(JSONObject().put("key","drime:1").put("remoteId","1").put("remoteHash","original_1")
            .put("accountId","drime:primary").put("accountEmail","drime@example.invalid")
            .put("storageProvider","drime").put("name","SN10-drime.jpg").put("size",body.size)
            .put("mimeType","image/jpeg").put("eventName","").put("folderKey","sn10-folder")
            .put("uploadedAt",revision).put("source","app"))
        val json=JSONObject().put("google",JSONObject().put("configured",true)).put("accounts",accounts).put("folders",folders).put("items",items)
            .put("catalogIntegrity",JSONObject().put("consistent",true).put("revision","sn10-original")
                .put("accounts",2).put("folders",1).put("items",3))
        // Force multiple batches on the real offline bridge; parser still
        // validates the exact catalog digest and all three actual media rows.
        json.put("labPadding","x".repeat(600_000))
        val bytes=json.toString().toByteArray(Charsets.UTF_8)
        val parts=(0 until bytes.size step 65536).map{bytes.copyOfRange(it,minOf(it+65536,bytes.size))}
        check(parts.size>8)
        check(store.savePhotoCatalog(parts,"\"hn-catalog-sn10-original\"",NativePhotoFiles.sha256(bytes)))
        NativeOfflinePreferences.initialize(app,null){NativeOfflinePreferences.State(true,false,2L*1024*1024*1024,null)}
        NativePhotoLabNetwork.enabled=true
        try{
            NativeDeviceCredential.save(app,NativePhotoLabNetwork.token)
            NativeOfflineAccess.authorize(app,checkNotNull(store.photoCatalog()))
            check(NativeOfflineAccess.promoteLegacy(app))
            val proof=checkNotNull(NativeOfflineAccess.nativeReaderProof(app))
            check(proof.deviceOwned)
            val media=checkNotNull(NativeOriginalSelection.parse(NativeOfflineFiles.Kind.VIDEO,videoRow))
            val inventory=store.originals
            val spec=NativeOriginalInventory.Body("video/webm",videoBytes.size.toLong(),NativeOfflineFiles.sha256(videoBytes),true)
            val lease=checkNotNull(inventory.reserveOrRecover(media,inventory.generation(),proof.grant.binding,spec))
            check(ByteArrayInputStream(videoBytes).use{inventory.writeReserved(lease,it,proof.grant.binding,{true},{true})})
            check(inventory.hasVerifiedCopy(media,proof.grant.binding))
        }finally{NativePhotoLabNetwork.enabled=false}
        check(NativePhotoLabNetwork.calls.isEmpty())
    }
    /** Actual SQLite receipts and private bodies in the isolated package. */
    /** Simultaneous physically verified inventory and exact small-body reads. */
    private fun readContention(app:Context) {
        val store=NativePhotoStore.get(app)
        val bitmap=Bitmap.createBitmap(256,256,Bitmap.Config.ARGB_8888)
        val random=java.util.Random(42)
        val pixels=IntArray(256*256){random.nextInt() or 0xff000000.toInt()}
        bitmap.setPixels(pixels,0,256,0,0,256,256)
        val body=ByteArrayOutputStream().use{check(bitmap.compress(Bitmap.CompressFormat.JPEG,90,it));it.toByteArray()}
        bitmap.recycle()
        check(body.size in 1..131072)
        val sha=NativePhotoFiles.sha256(body)
        val ids=(0 until 64).map{NativePhotoIdentity(account,"perf-$it",revision,"thumbnail")}
        for(id in ids)check(ByteArrayInputStream(body).use{store.importVerified(id,"image/jpeg",body.size.toLong(),sha,it)})
        val start=CountDownLatch(1)
        val pool=java.util.concurrent.Executors.newFixedThreadPool(2)
        try {
            val scan=pool.submit(java.util.concurrent.Callable {
                check(start.await(5,TimeUnit.SECONDS))
                repeat(4){
                    val found=HashSet<String>()
                    var cursor=""
                    do {
                        val page=store.verifiedPhotoPage(cursor,32)
                        for(row in page.rows)if(row.accountId==account&&row.key.startsWith("perf-")&&row.kind=="thumbnail"){
                            check(row.sha256==sha&&row.bytes==body.size.toLong())
                            found.add(row.key)
                        }
                        if(page.done)break
                        check(page.after!=cursor)
                        cursor=page.after
                    }while(true)
                    check(found.size==ids.size)
                }
            })
            val reads=pool.submit(java.util.concurrent.Callable {
                check(start.await(5,TimeUnit.SECONDS))
                (0 until 128).map{
                    val t=SystemClock.elapsedRealtimeNanos()
                    val result=store.readSmallPhoto(ids[it%ids.size])
                    check(result.state=="hit"&&result.mime=="image/jpeg"&&result.data?.contentEquals(body)==true)
                    (SystemClock.elapsedRealtimeNanos()-t)/1000000.0
                }.sorted()
            })
            start.countDown()
            scan.get(45,TimeUnit.SECONDS)
            val times=reads.get(45,TimeUnit.SECONDS)
            benchmark="NATIVE_SMALL_READ_MS p50=${times[63]} p95=${times[121]} max=${times.last()} body=${body.size} reads=${times.size}\n"
        }finally{pool.shutdownNow()}
    }
    /** Isolated final phase: first entry into a six-image album; four cover
     * images may already be warm, two physical copies cannot be cover tiles. */
    private fun warmIntent(app:Context) {
        val store=NativePhotoStore.get(app)
        val previous=checkNotNull(store.photoCatalog())
        val old=ByteArrayOutputStream().apply{for(i in 0 until previous.parts)write(checkNotNull(store.photoCatalogPart(i)))}.toByteArray()
        val catalog=JSONObject(old.toString(Charsets.UTF_8))
        val folders=catalog.getJSONArray("folders")
        val items=catalog.getJSONArray("items")
        folders.put(JSONObject().put("key","warm-intent-folder").put("name","A Lab Warm Intent")
            .put("parentKey",JSONObject.NULL).put("createdAt",revision))
        val bitmap=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888)
        bitmap.eraseColor(android.graphics.Color.MAGENTA)
        val body=ByteArrayOutputStream().use{check(bitmap.compress(Bitmap.CompressFormat.JPEG,90,it));it.toByteArray()}
        bitmap.recycle()
        val sha=NativePhotoFiles.sha256(body)
        for(i in 0 until 6){
            val key="intent-$i"
            check(ByteArrayInputStream(body).use{store.importVerified(NativePhotoIdentity(account,key,revision,"thumbnail"),"image/jpeg",body.size.toLong(),sha,it)})
            items.put(JSONObject().put("key",key).put("remoteId",key).put("accountId",account)
                .put("accountEmail","lab@example.invalid").put("storageProvider","google-drive").put("name","Intent-$i.jpg")
                .put("size",body.size).put("mimeType","image/jpeg").put("eventName","").put("folderKey","warm-intent-folder")
                .put("uploadedAt",revision).put("source","app"))
        }
        catalog.getJSONObject("catalogIntegrity").put("revision","sn10-warm-intent").put("folders",folders.length()).put("items",items.length())
        val bytes=catalog.toString().toByteArray(Charsets.UTF_8)
        val parts=(0 until bytes.size step 65536).map{bytes.copyOfRange(it,minOf(it+65536,bytes.size))}
        check(store.savePhotoCatalog(parts,"\"hn-catalog-sn10-warm-intent\"",NativePhotoFiles.sha256(bytes)))
        NativePhotoLabNetwork.enabled=true
        try{
            NativeOfflineAccess.authorize(app,checkNotNull(store.photoCatalog()))
            check(NativeOfflineAccess.promoteLegacy(app))
            check(NativeOfflineAccess.nativeReaderProof(app)?.deviceOwned==true)
        }finally{NativePhotoLabNetwork.enabled=false}
        val activity=startActivitySync(Intent(app,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
        try{
            fun js(script:String):String {
                val done=CountDownLatch(1);var reply:String?=null
                runOnMainSync{
                    val view=activity.findViewById<ViewGroup>(android.R.id.content).getChildAt(0) as WebView
                    view.evaluateJavascript(script){reply=it;done.countDown()}
                }
                check(done.await(5,TimeUnit.SECONDS));return checkNotNull(reply)
            }
            fun waitFor(label:String,condition:()->Boolean){
                val deadline=SystemClock.elapsedRealtime()+25000
                do{if(condition())return;Thread.sleep(40)}while(SystemClock.elapsedRealtime()<deadline)
                error(label+": "+js("document.body.innerText.slice(0,500)"))
            }
            waitFor("warm intent root covers decoded"){js("(()=>{const t=document.querySelector('[data-folder-key=warm-intent-folder]');return !!t&&Array.from(t.querySelectorAll('img')).length===4&&Array.from(t.querySelectorAll('img')).every(i=>i.complete&&i.naturalWidth>0)})()")=="true"}
            val speculativeBefore=NativePhotoMessages.fastSpeculativeThumbnailHits.get()
            // Pointer down/up without automatic click deliberately lets the
            // prefetch finish; the actual navigation must not wait for it.
            check(js("(()=>{const b=document.querySelector('[data-folder-key=warm-intent-folder]');const r=b.getBoundingClientRect(),p={bubbles:true,pointerId:7,isPrimary:true,button:0,clientX:r.left+r.width/2,clientY:r.top+r.height/2};b.dispatchEvent(new PointerEvent('pointerdown',p));b.dispatchEvent(new PointerEvent('pointerup',p));return !!document.querySelector('.galleryAlbumsRoot')})()")=="true")
            waitFor("two non-cover thumbnails prepared ahead of navigation"){NativePhotoMessages.fastSpeculativeThumbnailHits.get()>=speculativeBefore+2}
            check(js("!!document.querySelector('.galleryAlbumsRoot')")=="true")
            check(js("(()=>{window.__hnIntentFrame=null;document.querySelector('[data-folder-key=warm-intent-folder]').click();let tries=0;const frame=()=>{const n=Array.from(document.querySelectorAll('.galleryInsideAlbum [data-media-key^=intent-] img.galleryThumbImage'));if(n.length===6)window.__hnIntentFrame=n.filter(i=>{const r=i.closest('.mediaPreview').getBoundingClientRect();return r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth;}).map(i=>({src:i.getAttribute('src'),decoded:i.complete&&i.naturalWidth>0}));else if(++tries<20)requestAnimationFrame(frame);};requestAnimationFrame(frame);return true})()")=="true")
            waitFor("intent frame captured"){js("!!window.__hnIntentFrame")=="true"}
            check(js("window.__hnIntentFrame.length>0&&window.__hnIntentFrame.every(i=>i.src&&i.src.startsWith('blob:'))")=="true"){"first intended folder frame missing warm source: "+js("JSON.stringify(window.__hnIntentFrame)")}
            waitFor("intent album decoded"){js("Array.from(document.querySelectorAll('.galleryInsideAlbum [data-media-key^=intent-] img')).filter(i=>i.complete&&i.naturalWidth>0).length===6")=="true"}
            android.util.Log.i("OriginalCloudLab","Cold intent: "+js("JSON.stringify(window.__hnIntentFrame.map(i=>i.decoded))"))
            check(NativePhotoLabNetwork.calls.isEmpty())
        }finally{activity.finish();waitForIdleSync()}
    }

    private fun permanent(app:Context) {
        val store=NativePhotoStore.get(app)
        val inventory=store.originals
        val binding=checkNotNull(NativeOfflineAccess.nativeReaderProof(app)).grant.binding
        val audio=app.assets.open("sn10-local-audio.m4a").use{it.readBytes()}
        val video=app.assets.open("sn10-local-video.webm").use{it.readBytes()}
        fun save(kind:NativeOfflineFiles.Kind,key:String,body:ByteArray,mime:String,name:String):NativeOriginalMedia {
            val media=checkNotNull(NativeOriginalMedia.fromCatalog(kind,account,key,"remote-"+key,revision,name,mime,
                body.size.toLong(),NativeOfflineFiles.sha256(body),false))
            val lease=checkNotNull(inventory.reserveOrRecover(media,inventory.generation(),binding))
            check(ByteArrayInputStream(body).use{inventory.writeReserved(lease,it,binding,{true},{true})})
            check(inventory.hasVerifiedCopy(media,binding))
            check(inventory.saved(kind,binding).single{it.id==media.storageId()}.expires==NativeOriginalPolicy.PERMANENT_EXPIRY)
            return media
        }
        val a=save(NativeOfflineFiles.Kind.AUDIO,"retention-audio",audio,"audio/mp4","retention.m4a")
        val v=save(NativeOfflineFiles.Kind.VIDEO,"retention-video",video,"video/webm","retention.webm")
        val revoked=save(NativeOfflineFiles.Kind.AUDIO,"retention-revoked",audio,"audio/mp4","revoked.m4a")
        val now=System.currentTimeMillis()
        fun expiry(media:NativeOriginalMedia,expires:Long) {
            val db=store.writableDatabase
            check(db.update("original_copies",android.content.ContentValues().apply {
                put("verified_at",now);put("expires_at",expires)
            },"id=?",arrayOf(media.storageId()))==1)
        }
        expiry(a,now+86400000L);expiry(v,now+172800000L);expiry(revoked,0L)
        store.close()
        check(inventory.hasVerifiedCopy(a,binding)&&inventory.hasVerifiedCopy(v,binding))
        check(!inventory.hasVerifiedCopy(revoked,binding))
        for(media in listOf(a,v)) {
            check(inventory.saved(media.kind,binding).single{it.id==media.storageId()}.expires==NativeOriginalPolicy.PERMANENT_EXPIRY)
            check(!inventory.hasVerifiedCopy(media,"f".repeat(64)))
        }
        check(NativeOriginalLocalMaintenance.run(inventory))
        check(inventory.hasVerifiedCopy(a,binding)&&inventory.hasVerifiedCopy(v,binding))
        check(NativePhotoLabNetwork.calls.isEmpty())
    }
    /** Actual original profile control, native authenticated synthetic
     * response, pause before commit, resume missing receipts, local reopen. */
    private fun sync(app:Context) {
        val store=NativePhotoStore.get(app)
        val before=checkNotNull(store.photoCatalog())
        val proof=checkNotNull(NativeOfflineAccess.nativeReaderProof(app))
        val bytesBefore=store.photoUsage().used
        val image=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888)
        image.eraseColor(android.graphics.Color.GREEN)
        val jpeg=ByteArrayOutputStream().use{check(image.compress(Bitmap.CompressFormat.JPEG,90,it));it.toByteArray()}
        image.recycle()
        val old=ByteArrayOutputStream().apply{for(i in 0 until before.parts)write(checkNotNull(store.photoCatalogPart(i)))}.toByteArray()
        val catalog=JSONObject(old.toString(Charsets.UTF_8))
        catalog.getJSONArray("items").put(JSONObject().put("key","g-lab").put("remoteId","gremote").put("accountId",account)
            .put("accountEmail","lab@example.invalid").put("storageProvider","google-drive").put("name","SN10-new.jpg")
            .put("size",jpeg.size).put("mimeType","image/jpeg").put("eventName","").put("folderKey","sn10-folder")
            .put("uploadedAt",revision).put("driveModifiedAt","r2").put("source","app"))
        catalog.getJSONObject("catalogIntegrity").put("revision","sn10-sync").put("items",4)
        val activity=startActivitySync(Intent(app,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
        val arrived=CountDownLatch(1)
        val release=CountDownLatch(1)
        fun js(script:String):String {
            val done=CountDownLatch(1)
            var value:String?=null
            runOnMainSync{
                val view=activity.findViewById<ViewGroup>(android.R.id.content).getChildAt(0) as WebView
                view.evaluateJavascript(script){value=it;done.countDown()}
            }
            check(done.await(5,TimeUnit.SECONDS))
            return checkNotNull(value)
        }
        fun waitUntil(label:String,checkReady:()->Boolean){
            val deadline=SystemClock.elapsedRealtime()+30000
            do{if(checkReady())return;Thread.sleep(100)}while(SystemClock.elapsedRealtime()<deadline)
            error(label+": "+js("JSON.stringify({body:document.body.innerText.slice(0,1200),online:navigator.onLine})")+" proof="+(NativeOfflineAccess.nativeReaderProof(app)!=null)+" queue="+NativePhotoQueueController.deviceStatus(NativePhotoQueueController.deviceTicket().orEmpty())+" calls="+NativePhotoLabNetwork.calls)
        }
        fun button(label:String,click:Boolean=false):String=js("(()=>{const b=Array.from(document.querySelectorAll('.hnOfflineActions button')).find(x=>!x.disabled&&x.textContent.trim().startsWith("+JSONObject.quote(label)+"));if(!b)return false;"+(if(click)"b.click();" else "")+"return true})()")
        fun status():JSONObject?=NativePhotoQueueController.deviceTicketFor(proof.credentialWitness)?.let(NativePhotoQueueController::deviceStatus)
        try{
            waitUntil("original profile entry missing"){js("!!document.querySelector('button[aria-label=\"Perfil y almacenamiento\"]')")=="true"}
            check(js("document.querySelector('button[aria-label=\"Perfil y almacenamiento\"]').click();true")=="true")
            waitUntil("Smart Offline sync button unavailable"){button("SINCRONIZAR")=="true"}
            NativePhotoLabNetwork.protocol=true
            NativePhotoLabNetwork.jpeg=jpeg
            NativePhotoLabNetwork.catalogTag="\"hn-catalog-sn10-sync\""
            NativePhotoLabNetwork.catalogExpectedTag=before.etag
            NativePhotoLabNetwork.catalogStatus=200
            NativePhotoLabNetwork.catalogBody=catalog.toString().toByteArray(Charsets.UTF_8)
            NativePhotoLabNetwork.catalogArrived=arrived
            NativePhotoLabNetwork.catalogRelease=release
            NativePhotoLabNetwork.forbidCookie=true
            NativePhotoLabNetwork.enabled=true
            check(button("SINCRONIZAR",true)=="true")
            check(arrived.await(20,TimeUnit.SECONDS)){"original sync did not reach native bootstrap"}
            check(status()?.getString("state")=="running")
            waitUntil("pause button unavailable"){button("PAUSAR")=="true"}
            check(button("PAUSAR",true)=="true")
            waitUntil("native pause was not requested"){status()?.optBoolean("pauseRequested")==true}
            release.countDown()
            waitUntil("native queue did not pause"){status()?.optString("state")=="paused"}
            check(store.photoCatalog()==before&&store.photoUsage().used==bytesBefore)
            NativePhotoLabNetwork.catalogArrived=null
            NativePhotoLabNetwork.catalogRelease=null
            waitUntil("resume sync button unavailable"){button("SINCRONIZAR")=="true"}
            check(button("SINCRONIZAR",true)=="true")
            waitUntil("native catalog and new photo did not commit"){
                val p=status()
                p?.optString("state")=="complete"&&store.photoCatalog()?.etag==NativePhotoLabNetwork.catalogTag
            }
            val updated=checkNotNull(store.photoCatalog())
            check(NativeOfflineAccess.nativeReaderProof(app)?.grant?.etag==updated.etag)
            val plan=NativePhotoPlanner.plan(store,updated){true}
            check(plan.photos==3&&plan.thumbnailsReady==3&&plan.previewsReady==3&&plan.pending.isEmpty())
            check(NativePhotoLabNetwork.calls.count{it=="g-lab/thumbnail"}==1)
            check(NativePhotoLabNetwork.calls.count{it=="g-lab/preview"}==1)
            check(NativePhotoLabNetwork.calls.none{it.startsWith("SN10-photo/")})
            // The same original one-button action hands video sync to the
            // device-scoped WorkManager job. No real network may execute here.
            waitUntil("native video batch was not scheduled"){NativeOriginalScheduler.deviceStatus(app,null).id!=null}
            if(button("PAUSAR")=="true")check(button("PAUSAR",true)=="true")
            waitUntil("video sync still running after pause"){!NativeOriginalScheduler.deviceStatus(app,null).active()}
            check(store.photoUsage().used>=bytesBefore)
            check(NativeOfflineAccess.nativeReaderProof(app)?.grant?.etag==updated.etag)
        }finally{
            release.countDown()
            NativePhotoLabNetwork.catalogRelease=null
            NativePhotoLabNetwork.catalogArrived=null
            NativePhotoQueueController.cancelAndAwait()
            NativePhotoLabNetwork.forbidCookie=false
            NativePhotoLabNetwork.enabled=false
            runOnMainSync{activity.finish()}
        }
    }
    private fun syncRecovery(app:Context) {
        val store=NativePhotoStore.get(app)
        val before=checkNotNull(store.photoCatalog())
        val proof=checkNotNull(NativeOfflineAccess.nativeReaderProof(app))
        val beforeBytes=store.photoUsage().used
        val old=ByteArrayOutputStream().apply{for(i in 0 until before.parts)write(checkNotNull(store.photoCatalogPart(i)))}.toByteArray()
        val catalog=JSONObject(old.toString(Charsets.UTF_8))
        val items=catalog.getJSONArray("items")
        val original=(0 until items.length()).map{items.getJSONObject(it)}.first{it.getString("key")=="g-lab"}
        for(i in 0..12)items.put(JSONObject(original.toString()).put("key","g-missing-$i").put("remoteId","missing-$i"))
        items.put(JSONObject(original.toString()).put("key","g-next").put("remoteId","gnext"))
        val drime=(0 until items.length()).map{items.getJSONObject(it)}.first{it.getString("key")=="drime:1"}
        items.put(JSONObject(drime.toString()).put("key","drime:3").put("remoteId","3").put("remoteHash","original_3").put("size",1000)
            .put("drimeThumbnail",JSONObject().put("remoteId","4").put("remoteHash","missing_thumb_4").put("size",100).put("sha256","a".repeat(64))))
        catalog.getJSONObject("catalogIntegrity").put("revision","sn10-sync-recovery").put("items",items.length())
        val image=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888)
        image.eraseColor(android.graphics.Color.GREEN)
        NativePhotoLabNetwork.jpeg=ByteArrayOutputStream().use{check(image.compress(Bitmap.CompressFormat.JPEG,90,it));it.toByteArray()}
        image.recycle()
        NativePhotoLabNetwork.protocol=true
        NativePhotoLabNetwork.enabled=true
        NativePhotoLabNetwork.forbidCookie=true
        NativePhotoLabNetwork.catalogTag="\"hn-catalog-sn10-sync-recovery\""
        NativePhotoLabNetwork.catalogExpectedTag=before.etag
        NativePhotoLabNetwork.catalogStatus=200
        NativePhotoLabNetwork.catalogBody=catalog.toString().toByteArray(Charsets.UTF_8)
        fun run():JSONObject {
            val ticket=java.util.UUID.randomUUID().toString()
            check(NativePhotoQueueController.startDevice(app,ticket,false))
            repeat(600){
                val state=NativePhotoQueueController.deviceStatus(ticket)
                if(state!=null&&state.optString("state")!="running")return state
                Thread.sleep(50)
            }
            error("recovery queue timeout")
        }
        try {
            val result=run()
            check(result.getString("state")=="partial"&&result.getString("reason")=="pending")
            check(result.getInt("confirmed")==2&&result.getInt("missing")==27&&result.getInt("unverified")==1)
            val updated=checkNotNull(store.photoCatalog())
            val plan=NativePhotoPlanner.plan(store,updated){true}
            check(plan.pending.size==28&&plan.thumbnailsReady==4&&plan.previewsReady==4)
            val grid=checkNotNull(NativeThumbnailRetentionPolicy.gridIdentity(plan.rows.getValue("drime:3")))
            check(store.openVerified(grid)?.use{true}==true)
            check(NativePhotoLabNetwork.calls.count{it=="drime:3/thumbnail"}==2)
            check(store.photoUsage().used>=beforeBytes)
            check(NativePhotoLabNetwork.calls.count{it.startsWith("g-missing-")}==26)
            check(NativePhotoLabNetwork.calls.count{it.startsWith("g-next/")}==2)
            NativePhotoLabNetwork.catalogExpectedTag=updated.etag
            NativePhotoLabNetwork.catalogStatus=304
            val offset=NativePhotoLabNetwork.calls.size
            val resumed=run()
            check(resumed.getInt("confirmed")==0&&resumed.getInt("attempted")==28)
            check(NativePhotoLabNetwork.calls.drop(offset).none{it.startsWith("g-missing-")||it.startsWith("g-next/")||it.startsWith("drime:3/")})
            check(NativeOfflineAccess.nativeReaderProof(app)?.credentialWitness==proof.credentialWitness)
        }finally{
            NativePhotoQueueController.cancelAndAwait()
            NativePhotoLabNetwork.enabled=false
            NativePhotoLabNetwork.forbidCookie=false
        }
    }
    private fun open(app:Context) {
        val store=NativePhotoStore.get(app)
        val before=store.photoUsage()
        check(NativeOfflineAccess.nativeReaderProof(app)?.deviceOwned==true)
        check(NativePhotoLabNetwork.cookie()==null)
        val started=SystemClock.elapsedRealtime()
        val activity=startActivitySync(Intent(app,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
        try {
            fun js(script:String):String {
                val done=CountDownLatch(1)
                var reply:String?=null
                runOnMainSync{
                    val view=activity.findViewById<ViewGroup>(android.R.id.content).getChildAt(0) as WebView
                    view.evaluateJavascript(script){reply=it;done.countDown()}
                }
                check(done.await(5,TimeUnit.SECONDS)){"JS callback timed out"}
                return checkNotNull(reply)
            }
            fun waitFor(label:String, script:String) {
                val deadline=SystemClock.elapsedRealtime()+25000
                do{
                    if(js(script)=="true")return
                    Thread.sleep(100)
                }while(SystemClock.elapsedRealtime()<deadline)
                error("$label: "+js("JSON.stringify({url:location.href,secure:isSecureContext,online:navigator.onLine,bridge:typeof HavanaNativePhotos,body:document.body?.innerText?.slice(0,300),tiles:Array.from(document.querySelectorAll('[data-media-key]')).map(x=>x.getAttribute('data-media-key')),images:Array.from(document.images).map(i=>({src:i.getAttribute('src')?.slice(0,50),class:i.className,complete:i.complete,width:i.naturalWidth,loading:i.loading,rect:i.getBoundingClientRect().toJSON(),parent:i.parentElement?.getBoundingClientRect().toJSON()}))})"))
            }
            waitFor("original gallery, tabs and album","!!document.querySelector('.galleryAlbumsRoot') && document.body.innerText.includes('Álbumes') && document.body.innerText.includes('Book') && document.body.innerText.includes('$folder')")
            check(activity.isTrustedNativePage())
            waitFor("decoded native album thumbnail","Array.from(document.images).some(i=>i.complete&&i.naturalWidth===96&&i.src.startsWith('blob:'))")
            check(NativePhotoMessages.fastThumbnailHits.get()>0){"native fast thumbnail lane did not deliver the decoded album"}
            if(androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER))
                check(NativePhotoMessages.fastBinaryThumbnailHits.get()>0){"supported binary fast lane did not deliver album thumbnails"}
            check(NativePhotoMessages.catalogBatchReads.get()>=2){"native catalog was not delivered through multiple bounded batches"}
            android.util.Log.i("OriginalCloudLab","Local album rendered in "+(SystemClock.elapsedRealtime()-started)+"ms; fast hits="+NativePhotoMessages.fastThumbnailHits.get())
            check(js("(()=>{const el=Array.from(document.querySelectorAll('button,[role=button]')).find(e=>e.innerText.includes('$folder')); if(!el)return false;el.click();return true})()")=="true")
            waitFor("original folder view and local media tile","!!document.querySelector('.galleryInsideAlbum [data-media-key=SN10-photo]')")
            waitFor("decoded native photo thumbnail","Array.from(document.querySelectorAll('[data-media-key=SN10-photo] img')).some(i=>i.complete&&i.naturalWidth===96&&i.src.startsWith('blob:'))")
            waitFor("decoded Drime tile","Array.from(document.querySelectorAll('[data-media-key=\\\"drime:1\\\"] img')).some(i=>i.complete&&i.naturalWidth===96&&i.src.startsWith('blob:'))")
            // Actual mounted original gallery, exact local bytes, no network.
            // Force the session/catalog inputs that previously restarted reads.
            check(js("(()=>{const keys=['SN10-photo','drime:1'];window.__hnGalleryFrames=keys.map(key=>{const node=document.querySelector('[data-media-key='+JSON.stringify(key)+'] img.galleryThumbImage');return {node,src:node.getAttribute('src')};});window.__hnGalleryChanges=0;window.__hnGalleryObserver=new MutationObserver(records=>{window.__hnGalleryChanges+=records.length});for(const f of window.__hnGalleryFrames)window.__hnGalleryObserver.observe(f.node,{attributes:true,attributeFilter:['src','class']});return window.__hnGalleryFrames.every(f=>f.node.classList.contains('is-ready'));})()")=="true")
            for(next in listOf("confirmed","online","offline","confirmed","offline")){
                js("window.dispatchEvent(new CustomEvent('hn-lab-gallery-phase',{detail:"+JSONObject.quote(next)+"}));true")
                Thread.sleep(350)
                check(js("window.__hnGalleryChanges===0&&window.__hnGalleryFrames.every(f=>f.node.isConnected&&f.node.getAttribute('src')===f.src&&f.node.complete&&f.node.naturalWidth===96&&f.node.classList.contains('is-ready'))")=="true"){
                    "gallery frame changed during "+next+": "+js("JSON.stringify({changes:window.__hnGalleryChanges,frames:window.__hnGalleryFrames.map(f=>({same:f.node.getAttribute('src')===f.src,ready:f.node.className,width:f.node.naturalWidth}))})")
                }
            }
            js("window.__hnGalleryObserver.disconnect();window.dispatchEvent(new CustomEvent('hn-lab-gallery-phase',{detail:'pending'}));true")
            waitFor("revoked gallery permission hides both local frames","window.__hnGalleryFrames.every(f=>!f.node.getAttribute('src')&&!f.node.classList.contains('is-ready'))")
            js("window.dispatchEvent(new CustomEvent('hn-lab-gallery-phase',{detail:''}));true")
            waitFor("permitted native frames return","window.__hnGalleryFrames.every(f=>f.node.complete&&f.node.naturalWidth===96&&f.node.classList.contains('is-ready'))")
            android.util.Log.i("OriginalCloudLab","Native gallery frames stable through five session/catalog transitions; revoked access hides them")
            if(phase=="synced-reopen")waitFor("synced image before warm revisit","Array.from(document.querySelectorAll('[data-media-key=g-lab] img')).some(i=>i.complete&&i.naturalWidth===96&&i.src.startsWith('blob:'))")
            val warmHits=NativePhotoMessages.fastThumbnailHits.get()
            val warmSources=js("[\"SN10-photo\",\"drime:1\"].map(k=>document.querySelector(\'[data-media-key=\'+JSON.stringify(k)+\'] img.galleryThumbImage\').getAttribute(\'src\'))")
            repeat(3){
                check(js("document.querySelector('button.galleryBack').click();true")=="true")
                waitFor("revisit root album with decoded cover","!!document.querySelector('.galleryAlbumsRoot') && Array.from(document.querySelectorAll('[data-folder-key=sn10-folder] img')).some(i=>i.complete&&i.naturalWidth===96&&i.classList.contains('is-ready'))")
                check(js("(()=>{window.__hnFirstWarmFrame=null;document.querySelector('[data-folder-key=sn10-folder]').click();let tries=0;const frame=()=>{const nodes=['SN10-photo','drime:1'].map(k=>document.querySelector('[data-media-key='+JSON.stringify(k)+'] img.galleryThumbImage'));if(nodes.every(Boolean)){window.__hnFirstWarmFrame={src:nodes.map(n=>n.getAttribute('src')),decoded:nodes.map(n=>n.complete&&n.naturalWidth>0)};}else if(++tries<15)requestAnimationFrame(frame);};requestAnimationFrame(frame);return true;})()")=="true")
                waitFor("reopened folder decoded Google and Drime tiles","['SN10-photo','drime:1'].every(k=>{const i=document.querySelector('[data-media-key='+JSON.stringify(k)+'] img.galleryThumbImage');return i&&i.complete&&i.naturalWidth===96&&i.classList.contains('is-ready')})")
                check(js("[\"SN10-photo\",\"drime:1\"].map(k=>document.querySelector(\'[data-media-key=\'+JSON.stringify(k)+\'] img.galleryThumbImage\').getAttribute(\'src\'))")==warmSources){"warm revisit replaced stable display URLs"}
                waitFor("first rendered warm frame captured","!!window.__hnFirstWarmFrame")
                check(js("window.__hnFirstWarmFrame.src")==warmSources){"first warm frame lacked exact display URLs: "+js("JSON.stringify(window.__hnFirstWarmFrame)")}
                android.util.Log.i("OriginalCloudLab","First warm frame: "+js("JSON.stringify(window.__hnFirstWarmFrame.decoded)"))
            }
            check(NativePhotoMessages.fastThumbnailHits.get()==warmHits){"Revisiting a folder reread already verified Android thumbnails: "+warmHits+" -> "+NativePhotoMessages.fastThumbnailHits.get()}
            android.util.Log.i("OriginalCloudLab","Three root/folder revisits reused Android thumbnails without another native body read")
            // Open the actual full-screen viewer, not merely the tile.
            for((key,name) in listOf(photo to "SN10-local.jpg","drime:1" to "SN10-drime.jpg")){
                val selector="[data-media-key="+JSONObject.quote(key)+"] button.mediaOpenButton"
                check(js("(()=>{const b=document.querySelector("+JSONObject.quote(selector)+");if(!b)return false;b.click();return true})()")=="true")
                val slide=".mediaViewerScreen .mediaViewerSlide[aria-label="+JSONObject.quote(name)+"]"
                waitFor("decoded full local photo "+name,
                    "Array.from(document.querySelectorAll("+JSONObject.quote(slide+" .viewerImageDisplay.is-ready")+")).some(i=>i.complete&&i.naturalWidth===96&&i.src.startsWith('blob:'))")
                check(js("Array.from(document.querySelectorAll("+JSONObject.quote(slide+" img[src]")+")).every(i=>i.src.startsWith('blob:'))")=="true")
                check(js("document.querySelector('.mediaViewerScreen button.viewerClose').click();true")=="true")
                waitFor("return to original album","!document.querySelector('.mediaViewerScreen')&&!!document.querySelector('.galleryInsideAlbum')")
            }
            if(phase=="synced-reopen") {
                waitFor("new synchronized photo survived process restart","Array.from(document.querySelectorAll('[data-media-key=g-lab] img')).some(i=>i.complete&&i.naturalWidth===96&&i.src.startsWith('blob:'))")
            }
            waitFor("original gallery video tile","!!document.querySelector('.galleryInsideAlbum [data-media-key=SN10-video]')")
            val monitor=addMonitor(NativeVideoActivity::class.java.name,null,false)
            val player=try {
                check(js("(()=>{const el=document.querySelector('[data-media-key=SN10-video] button.mediaOpenButton');if(!el||el.disabled)return false;el.click();return true})()")=="true")
                checkNotNull(waitForMonitorWithTimeout(monitor,25000)){
                    "native local player not launched: "+js("JSON.stringify({body:document.body.innerText.slice(0,1000),shell:document.documentElement.dataset.hnAndroidShell,media:window.HavanaNativeMedia?.isAvailable?.(),compressed:window.HavanaNativeUploads?.supportsNativeCompressedOffline?.()})")
                } as NativeVideoActivity
            }finally{removeMonitor(monitor)}
            try {
                val deadline=SystemClock.elapsedRealtime()+25000
                var ready=false
                fun views(view:android.view.View):Sequence<android.view.View> = sequence {
                    yield(view)
                    if(view is ViewGroup)for(i in 0 until view.childCount)yieldAll(views(view.getChildAt(i)))
                }
                do {
                    runOnMainSync {
                        val mediaPlayer=views(player.window.decorView).filterIsInstance<androidx.media3.ui.PlayerView>().singleOrNull()?.player
                        check(mediaPlayer?.playerError==null)
                        ready=mediaPlayer!=null&&mediaPlayer.videoSize.width==96&&mediaPlayer.videoSize.height==64&&
                            VideoDiagnostics.playbackMetrics().contains(" / local / first-frame:")
                    }
                    if(!ready)Thread.sleep(100)
                }while(!ready&&SystemClock.elapsedRealtime()<deadline)
                check(ready){"native local video first frame not rendered"}
                check(player.intent.getStringExtra(NativeVideoActivity.EXTRA_ORIGINAL_GRANT)!=null)
                check(player.intent.getStringExtra(NativeVideoActivity.EXTRA_PAYLOAD)==null)
            }finally{runOnMainSync{player.finish()}}
            check(store.photoUsage().used==before.used&&NativePhotoLabNetwork.calls.isEmpty())
            check(NativeOfflineAccess.nativeReaderProof(app)?.deviceOwned==true)
        }finally{runOnMainSync{activity.finish()}}
    }
}
