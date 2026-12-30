package com.havananice.cloud

import android.content.Context
import java.security.MessageDigest

/** Candidate Android catalog acquisition. No WebView, JS bridge, browser
 * cache or provider access. The current catalog is immutable here: a later
 * exclusive native refresh commits staged bytes + access grant.
 * Never call in parallel with the existing WebView catalog synchronizer. */
internal object NativeCatalogBootstrap {
    private const val PART_BYTES=65536
    private const val MAX_PARTS=512
    private val ETAG=Regex("\"hn-catalog-[A-Za-z0-9_-]{1,128}\"")

    internal sealed interface Result {
        data class Unchanged(val catalog:NativePhotoStore.PhotoCatalog):Result
        data class Staged(val catalog:NativePhotoStore.PhotoCatalog,val parts:List<ByteArray>):Result
    }

    fun fetch(context:Context,wifiOnly:Boolean,cancellation:NativePhotoCancellation,
              current:()->Boolean):Result?=acquire(context,wifiOnly,cancellation,current,false)?.result

    /** Explicit native sync entry only. Do not invoke alongside the web
     * bootstrap. No network is used later when reading this admitted grant. */
    fun refresh(context:Context,wifiOnly:Boolean,cancellation:NativePhotoCancellation,
                current:()->Boolean):Result?=acquire(context,wifiOnly,cancellation,current,true)?.result

    // Transfer the same authenticated native session to the queue; no second login.
    internal data class Acquisition(val result:Result,val session:NativePhotoRunSession.Companion.DeviceSession)
    fun refreshForQueue(context:Context,wifiOnly:Boolean,cancellation:NativePhotoCancellation,
                        current:()->Boolean):Acquisition?=acquire(context,wifiOnly,cancellation,current,true)

    private fun acquire(context:Context,wifiOnly:Boolean,cancellation:NativePhotoCancellation,
              current:()->Boolean,commit:Boolean):Acquisition?=runCatching {
        if(!NativePhotoQueueFeature.ENABLED||!current()||!cancellation.running())return null
        val app=context.applicationContext
        val store=NativePhotoStore.get(app)
        val previous=store.photoCatalog()
        val epoch=NativeOfflineAccess.admissionEpoch(app)
        val network=NativeOfflineNetwork(app)
        val connection=network.connectionIdentity()?:return null
        val witness=NativeDeviceCredential.recordWitness(app)?:return null
        fun admitted()=current()&&cancellation.running()&&
            network.connectionIdentity()==connection&&(!wifiOnly||network.onWifi())&&
            NativeDeviceCredential.recordWitness(app)==witness&&store.photoCatalog()==previous&&
            NativeOfflineAccess.admissionEpoch(app)==epoch
        if(!admitted())return null
        val session=NativePhotoRunSession.authenticateDevice(app,network,wifiOnly,cancellation,::admitted)?:return null
        fun valid()=admitted()&&session.current(app,network)
        if(!valid())return null
        var lastCheck=0L
        var stillValid=true
        fun batchedValid():Boolean {
            val now=android.os.SystemClock.elapsedRealtime()
            if(stillValid&&(lastCheck==0L||now-lastCheck>=100L)){
                stillValid=valid();lastCheck=now
            }
            return stillValid
        }
        // A conditional request is legal only if the stored catalog passes
        // SHA and integrity validation. A damaged local body cannot yield 304.
        val base=previous?.takeIf{ETAG.matches(it.etag)&&runCatching{
            NativePhotoPlanner.catalogRows(store,it,::batchedValid)
            valid()
        }.getOrDefault(false)}
        if(!valid())return null
        val url=AppConfig.BASE_URL+"/api/bootstrap"
        val request=network.request(url,session.cookie).apply {
            if(base!=null)header("If-None-Match",base.etag)
        }.get().build()
        val call=network.client(90,wifiOnly).newCall(request)
        if(!cancellation.attach(call))return null
        try {
            call.execute().use { response ->
                if(!valid())return null
                val tag=response.headers("ETag").singleOrNull()?.takeIf{ETAG.matches(it)}?:return null
                if(response.code==304){
                    if(base==null||tag!=base.etag||!valid())return null
                    if(commit&&!NativeOfflineAccess.commitNative(app,epoch,previous,base,null,session,network,::valid))return null
                    return Acquisition(Result.Unchanged(base),session)
                }
                if(response.code!=200)return null
                val body=response.body?:return null
                if(body.contentType()?.let{it.type=="application"&&it.subtype=="json"}!=true)return null
                if(response.headers("Content-Encoding").let{it.isNotEmpty()&&it.singleOrNull()!="identity"})return null
                val declared=body.contentLength()
                if(declared>PART_BYTES.toLong()*MAX_PARTS)return null
                val parts=ArrayList<ByteArray>()
                val digest=MessageDigest.getInstance("SHA-256")
                var total=0L
                body.byteStream().use { input ->
                    var filled=0
                    var chunk=ByteArray(PART_BYTES)
                    while(true){
                        if(!valid())return null
                        val count=input.read(chunk,filled,chunk.size-filled)
                        if(count<0){
                            if(filled>0){if(parts.size>=MAX_PARTS)return null;parts.add(chunk.copyOf(filled))}
                            break
                        }
                        if(count==0)return null
                        total+=count
                        if(total>PART_BYTES.toLong()*MAX_PARTS)return null
                        digest.update(chunk,filled,count)
                        filled+=count
                        if(filled==chunk.size){
                            if(parts.size>=MAX_PARTS)return null
                            parts.add(chunk);chunk=ByteArray(PART_BYTES);filled=0
                        }
                    }
                }
                if(total<=0||(declared>=0&&total!=declared)||!valid())return null
                val sha=digest.digest().joinToString(""){"%02x".format(it)}
                val candidate=NativePhotoStore.PhotoCatalog(tag,sha,parts.size)
                if(!NativePhotoPlanner.validateIncoming(candidate,parts,::batchedValid)||!valid())return null
                if(commit&&!NativeOfflineAccess.commitNative(app,epoch,previous,candidate,parts,session,network,::valid))return null
                Acquisition(Result.Staged(candidate,parts.toList()),session)
            }
        } finally { cancellation.detach(call) }
    }.getOrNull()
}

