package com.havananice.cloud

import android.content.Context
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.io.ByteArrayInputStream
import java.security.MessageDigest
import java.util.UUID
import okhttp3.Call

/** One run's active socket. Cancellation is sticky, including a call
 * registered concurrently with pause. Never holds the store monitor. */
internal class NativePhotoCancellation {
    @Volatile private var stopped=false
    private var active:Call?=null
    fun running()=!stopped
    @Synchronized fun attach(call:Call):Boolean {
        if(stopped){call.cancel();return false}
        check(active==null)
        active=call
        return true
    }
    @Synchronized fun detach(call:Call){if(active===call)active=null}
    @Synchronized fun cancel(){stopped=true;active?.cancel()}
}

/** Run-scoped transport. OkHttp connection reuse is lost when each copy
 * builds a client with a new network-bound DNS object. Never rebind an
 * admitted run to another network or another Wi-Fi policy. */
internal class NativePhotoRunTransport<T>(
    private val connection:()->String?,private val wifiAvailable:()->Boolean,
    private val create:(Boolean)->T
) {
    private data class Bound<T>(val connection:String,val wifiOnly:Boolean,val client:T)
    private var bound:Bound<T>?=null
    @Synchronized fun get(wifiOnly:Boolean):T {
        val current=checkNotNull(connection())
        check(!wifiOnly||wifiAvailable())
        bound?.let{
            check(it.connection==current&&it.wifiOnly==wifiOnly)
            return it.client
        }
        val client=create(wifiOnly)
        check(connection()==current&&(!wifiOnly||wifiAvailable()))
        bound=Bound(current,wifiOnly,client)
        return client
    }
}

/** Candidate only: bounded native transfer, no worker/bridge activation. */
internal class NativePhotoTransfer(context:Context) {
    private val app=context.applicationContext
    private val store=NativePhotoStore.get(app)
    private val network=NativeOfflineNetwork(app)
    private val runTransport=NativePhotoRunTransport(network::connectionIdentity,network::onWifi){wifi->network.client(40,wifi)}
    private val root=File(app.filesDir,"hn_native_photo_stage_v1")
    enum class Outcome { READY, STORED, GRID_READY, GRID_STORED, GRID_UNAVAILABLE, PAUSED, UNAUTHORIZED, LIMITED, MISSING, CAPACITY, UNVERIFIED_SOURCE, FAILED }
    private class Paused:IllegalStateException()
    private class Capacity:IllegalStateException()

    fun copy(plan:NativePhotoPendingPlan.Plan,catalog:NativePhotoStore.PhotoCatalog,
             identity:NativePhotoIdentity,wifiOnly:Boolean,cancellation:NativePhotoCancellation,auth:NativePhotoRunSession,current:()->Boolean,qualityUpgrade:Boolean=false):Outcome {
        if(plan.catalogSha!=catalog.sha)return Outcome.PAUSED
        val row=plan.rows[identity.mediaKey]?:return Outcome.MISSING
        fun authorized():Boolean = runCatching {
            val prefs=NativeOfflinePreferences.read(app)
            cancellation.running() && current() && prefs?.enabled==true && (!wifiOnly||prefs?.autoWifi==true) &&
                auth.isCurrent(app,catalog,network) &&
                (!wifiOnly||network.onWifi()) && store.photoCatalog()==catalog
        }.getOrDefault(false)
        if(!authorized())return Outcome.PAUSED
        return try {
            val resolved=NativePhotoSourcePolicy.resolve(row,identity)
            val upgrade=if(qualityUpgrade)plan.upgrades[identity]?:return Outcome.UNVERIFIED_SOURCE else null
            val source=if(upgrade!=null){
                if(NativePhotoSourcePolicy.previewUpgrade(row,identity)!=upgrade)return Outcome.UNVERIFIED_SOURCE
                // Optional work must not make a network request if both bodies
                // plus staging cannot fit. Never follow the small fallback.
                if(!store.canFit(upgrade.to.bytes,stagingBytes=upgrade.to.bytes))return Outcome.CAPACITY
                resolved.copy(fallback=null)
            } else resolved
            if(upgrade==null&&store.openVerified(identity)?.use { true }==true) return Outcome.READY
            if(upgrade==null&&!plan.isPending(identity))return Outcome.MISSING
            source.legacyGrid?.let { return copyLegacyGrid(source,row,identity,it,wifiOnly,cancellation,auth,::authorized) }
            if(!source.hasProof())return Outcome.UNVERIFIED_SOURCE
            fun persist(input:InputStream,mime:String,budget:Long,declared:Long,expected:NativePhotoSourcePolicy.Expected?):Outcome {
                if(!NativePhotoFiles.validMetadata(mime,budget,"0".repeat(64))||
                    (declared>=0&&declared!=budget))return Outcome.FAILED
                if(!store.canFit(budget,stagingBytes=budget))return Outcome.CAPACITY
                check(root.isDirectory||root.mkdirs())
                val temp=File(root,UUID.randomUUID().toString()+".tmp")
                check(temp.createNewFile())
                try {
                    val receipt=stage(temp,input,budget,declared,mime,expected,
                        { cancellation.running() && current() && auth.isCurrent(app,catalog,network) && (!wifiOnly||network.onWifi()) },
                        {received->root.usableSpace>=NativePhotoFiles.FREE_RESERVE_BYTES+2*budget-received})
                    if(!authorized())return Outcome.PAUSED
                    var capacityDenied=false
                    val saved=temp.inputStream().use { stream->
                        if(upgrade!=null)store.upgradeVerifiedPreview(plan,catalog,identity,stream,
                            ::authorized,onCapacityDenied={capacityDenied=true})
                        else store.importVerified(identity,mime,receipt.bytes,receipt.sha,stream,
                            stillAuthorized=::authorized,onCapacityDenied={capacityDenied=true})
                    }
                    if(upgrade!=null)return when{
                        saved->Outcome.STORED
                        !authorized()->Outcome.PAUSED
                        capacityDenied->Outcome.CAPACITY
                        else->Outcome.FAILED
                    }
                    return when {
                        saved->Outcome.STORED
                        !authorized()->Outcome.PAUSED
                        // A thumbnail retained by the gallery while this call
                        // was streaming is already a physically verified copy.
                        store.openVerified(identity)?.use { true }==true->Outcome.READY
                        capacityDenied->Outcome.CAPACITY
                        else->Outcome.FAILED
                    }
                } finally { temp.delete() }
            }
            fun reuse(candidate:NativePhotoSourcePolicy.Source):Outcome? {
                val expected=candidate.expected?:return null
                if(upgrade!=null || identity.kind!="preview" || candidate.fallback!=null)return null
                val small=store.openChunkRead(identity.copy(kind="thumbnail"))?:return null
                return small.third.use { input ->
                    if(small.first!="image/jpeg"||small.second!=expected.bytes)return@use null
                    // Exact authenticated derivative digest, not merely equal lengths.
                    try { persist(input,small.first,small.second,small.second,expected) }
                    catch(_:Paused){Outcome.PAUSED}
                    catch(_:Capacity){Outcome.CAPACITY}
                    catch(_:Exception){null}
                }
            }
            val client by lazy { runTransport.get(wifiOnly) }
            var storedThumbnailMissing=false
            fun fetch(candidate:NativePhotoSourcePolicy.Source):Outcome {
                if(!authorized())return Outcome.PAUSED
                if(!candidate.hasProof())return Outcome.UNVERIFIED_SOURCE
                reuse(candidate)?.let{if(it!=Outcome.FAILED)return it}
                val request=network.request(candidate.url,auth.cookie).header("x-hn-offline-sync","1")
                candidate.hint?.let { request.header("x-hn-drime-snapshot",it) }
                if(candidate.google!=null)request.header("x-hn-native-photo","1")
                val call=client.newCall(request.build())
                if(!cancellation.attach(call))return Outcome.PAUSED
                var fallback=false
                val result=try {
                    call.execute().use { response ->
                        if(!authorized())return Outcome.PAUSED
                        when(response.code){
                            401,403->return Outcome.UNAUTHORIZED
                            429,503->return Outcome.LIMITED
                            404->{
                                fallback=candidate.fallback!=null
                                if(!qualityUpgrade&&identity.kind=="thumbnail"&&candidate.expected!=null&&row.source.provider=="drime")
                                    storedThumbnailMissing=true
                                return@use Outcome.MISSING
                            }
                            410,415->return Outcome.MISSING
                            412->return Outcome.UNVERIFIED_SOURCE
                            200->Unit
                            else->return Outcome.FAILED
                        }
                        if(response.header("x-hn-thumbnail-cache")=="LEGACY-ORIGINAL")return Outcome.MISSING
                        if(candidate.google!=null&&!candidate.acceptsGoogle(response.header(candidate.google.header)))
                            return Outcome.UNVERIFIED_SOURCE
                        if(response.header("Content-Encoding")?.lowercase()?.let{it!="identity"}==true)return Outcome.FAILED
                        val mime=response.header("Content-Type")?.substringBefore(';')?.trim()?.lowercase()
                            ?:return Outcome.FAILED
                        val body=response.body?:return Outcome.FAILED
                        if(upgrade==null&&store.openVerified(identity)?.use { true }==true)return Outcome.READY
                        val declared=body.contentLength()
                        val limit=candidate.google?.limit ?: NativePhotoFiles.MAX_IMAGE_BYTES
                        val budget=candidate.expected?.bytes ?: if(declared>=0)declared else limit
                        if(budget>limit)return Outcome.FAILED
                        persist(body.byteStream(),mime,budget,declared,candidate.expected)
                    }
                } finally { cancellation.detach(call) }
                return if(fallback)fetch(checkNotNull(candidate.fallback)) else result
            }
            val result=fetch(source)
            if(result==Outcome.MISSING&&storedThumbnailMissing){
                val gridSource=NativePhotoSourcePolicy.missingThumbnailGrid(row,identity,source)
                val grid=gridSource?.legacyGrid
                if(gridSource!=null&&grid!=null)
                    copyLegacyGrid(gridSource,row,identity,grid,wifiOnly,cancellation,auth,::authorized)
                else result
            } else result
        } catch(_:Paused){Outcome.PAUSED}
        catch(_:Capacity){Outcome.CAPACITY}
        catch(_:Exception){if(authorized())Outcome.FAILED else Outcome.PAUSED}
    }

    /** Provider legacy thumbnail is a display-only grid derivative. Strict
     * bounded JPEG; no original/preview fallback, no unverified official row. */
    private fun copyLegacyGrid(source:NativePhotoSourcePolicy.Source,row:NativePhotoPendingPlan.Row,
                               original:NativePhotoIdentity,grid:NativePhotoSourcePolicy.LegacyGrid,
                               wifiOnly:Boolean,cancellation:NativePhotoCancellation,auth:NativePhotoRunSession,
                               authorized:()->Boolean):Outcome {
        if(!authorized())return Outcome.PAUSED
        if(store.openVerified(grid.target)?.use{true}==true)return Outcome.GRID_READY
        val request=network.request(source.url,auth.cookie).header("x-hn-offline-sync","1")
            .header("x-hn-drime-native-grid","1").build()
        val call=runTransport.get(wifiOnly).newCall(request)
        if(!cancellation.attach(call))return Outcome.PAUSED
        try {
            return call.execute().use { response ->
                if(!authorized())return Outcome.PAUSED
                when(response.code){
                    401,403->return Outcome.UNAUTHORIZED
                    429,503->return Outcome.LIMITED
                    404,410,415->return Outcome.GRID_UNAVAILABLE
                    412->return Outcome.UNVERIFIED_SOURCE
                    200->Unit
                    else->return Outcome.FAILED
                }
                if(response.header("x-hn-drime-native-grid")!=grid.witness||
                    response.header("x-hn-thumbnail-cache")!="DRIME")return Outcome.UNVERIFIED_SOURCE
                if(store.openVerified(grid.target)?.use{true}==true)return Outcome.GRID_READY
                if(response.header("Content-Encoding")?.lowercase()?.let{it!="identity"}==true)return Outcome.FAILED
                val body=response.body?:return Outcome.FAILED
                val length=body.contentLength()
                // Other raster formats or larger provider images remain
                // pending until a bounded native conversion is validated.
                if(response.header("Content-Type")!="image/jpeg"||length !in 4L..NativeThumbnailRetentionPolicy.MAX.toLong())
                    return Outcome.GRID_UNAVAILABLE
                val jpeg=ByteArray(length.toInt())
                val input=body.byteStream()
                var offset=0
                while(offset<jpeg.size){
                    if(!authorized())return Outcome.PAUSED
                    val read=input.read(jpeg,offset,minOf(32768,jpeg.size-offset))
                    if(read<=0)return Outcome.FAILED
                    offset+=read
                }
                if(input.read()!=-1||!authorized())return Outcome.PAUSED
                val accepted=NativeThumbnailRetentionPolicy.admit(row,original,"grid",
                    NativeThumbnailRetentionPolicy.gridProof(row),jpeg)?:return Outcome.GRID_UNAVAILABLE
                if(accepted.identity!=grid.target||!NativeThumbnailRetentionPolicy.jpegBounds(jpeg))return Outcome.GRID_UNAVAILABLE
                var capacity=false
                val saved=ByteArrayInputStream(jpeg).use{store.importVerified(grid.target,"image/jpeg",length,
                    accepted.sha,it,stillAuthorized=authorized,onCapacityDenied={capacity=true})}
                when {
                    saved->Outcome.GRID_STORED
                    !authorized()->Outcome.PAUSED
                    store.openVerified(grid.target)?.use{true}==true->Outcome.GRID_READY
                    capacity->Outcome.CAPACITY
                    else->Outcome.FAILED
                }
            }
        } finally { cancellation.detach(call) }
    }

    internal data class Receipt(val bytes:Long,val sha:String)
    companion object {
        /** Caller owns the temporary body. Never buffer the entire response. */
        internal fun stage(temp:File,input:InputStream,budget:Long,declared:Long,mime:String,
                           expected:NativePhotoSourcePolicy.Expected?,current:()->Boolean,
                           hasSpace:(Long)->Boolean):Receipt {
            require(NativePhotoFiles.validMetadata(mime,budget,"0".repeat(64)))
            require(declared<0||declared==budget)
            if(expected!=null)require(expected.bytes==budget&&mime=="image/jpeg"&&NativeOfflineFiles.validDigest(expected.sha))
            val digest=MessageDigest.getInstance("SHA-256")
            val buffer=ByteArray(32*1024)
            var received=0L
            var first=-1; var second=-1; var previous=-1; var last=-1
            FileOutputStream(temp).use { output ->
                while(true){
                    if(!current())throw Paused()
                    if(!hasSpace(received))throw Capacity()
                    val read=input.read(buffer)
                    if(read<0)break
                    check(read>0 && received+read<=budget)
                    for(i in 0 until read){
                        val b=buffer[i].toInt() and 255
                        if(received+i==0L)first=b
                        if(received+i==1L)second=b
                        previous=last;last=b
                    }
                    output.write(buffer,0,read);digest.update(buffer,0,read);received+=read
                }
                check(received>0 && (declared<0||received==declared))
                if(expected!=null)check(received==expected.bytes&&first==255&&second==216&&previous==255&&last==217)
                if(!current())throw Paused()
                output.fd.sync()
            }
            val sha=digest.digest().joinToString(""){"%02x".format(it.toInt() and 255)}
            check(expected==null||sha==expected.sha)
            return Receipt(received,sha)
        }
    }
}
