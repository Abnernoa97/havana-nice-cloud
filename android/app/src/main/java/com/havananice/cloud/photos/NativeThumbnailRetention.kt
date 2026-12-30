package com.havananice.cloud

import android.graphics.BitmapFactory
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayInputStream

/** A narrow intake of already displayed JPEGs. No URL, network request, full
 * image or general import admission. The Android catalog determines identity. */
internal object NativeThumbnailRetentionPolicy {
    const val MAX=131072
    private const val MAX_SAFE=9_007_199_254_740_991L
    data class Accepted(val identity:NativePhotoIdentity,val sha:String)
    private fun q(s:String):String {
        require(s.none{it.isISOControl()})
        return "\""+s.replace("\\","\\\\").replace("\"","\\\"")+"\""
    }
    private fun arr(vararg values:String)=values.joinToString(",",prefix="[",postfix="]")
    internal fun gridProof(row:NativePhotoPendingPlan.Row):String? {
        val source=row.source
        val remote=source.remoteId?:return null
        val hash=source.remoteHash?:return null
        val bytes=source.size?:return null
        val original=source.originalSha.orEmpty()
        if(row.trashed||source.provider!="drime"||row.accountId!="drime:primary"||
            !row.key.startsWith("drime:")||!(row.mime.startsWith("image/")||row.mime.startsWith("video/"))||
            !remote.matches(Regex("[1-9][0-9]{0,15}"))||remote.toLongOrNull()?.let{it in 1..MAX_SAFE}!=true||
            !hash.matches(Regex("[A-Za-z0-9_-]{1,512}"))||bytes !in 1..MAX_SAFE||
            original.isNotEmpty()&&!NativeOfflineFiles.validDigest(original))return null
        val version=arr(q(checkNotNull(row.accountId)),q(remote),q(hash),bytes.toString(),q(row.mime),q(row.revision),q(original))
        return arr(q("grid-preview:"+row.key),q(version))
    }
    fun gridIdentity(row:NativePhotoPendingPlan.Row):NativePhotoIdentity? {
        val proof=gridProof(row)?:return null
        return NativePhotoIdentity(checkNotNull(row.accountId),
            "grid-preview:"+NativePhotoFiles.sha256(proof.toByteArray(Charsets.UTF_8)),"grid-v1","thumbnail")
    }
    fun jpegBounds(body:ByteArray):Boolean {
        val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true}
        BitmapFactory.decodeByteArray(body,0,body.size,bounds)
        return bounds.outMimeType=="image/jpeg"&&bounds.outWidth in 1..4096&&bounds.outHeight in 1..4096
    }
    fun admit(row:NativePhotoPendingPlan.Row,sourceIdentity:NativePhotoIdentity,mode:String,proof:String?,
              body:ByteArray):Accepted? = runCatching {
        if(row.trashed||!sourceIdentity.valid()||sourceIdentity.kind!="thumbnail"||
            row.accountId!=sourceIdentity.accountId||row.key!=sourceIdentity.mediaKey||row.revision!=sourceIdentity.revision||
            !(row.mime.startsWith("image/")||row.mime.startsWith("video/"))||
            body.size !in 4..MAX||body[0]!=(-1).toByte()||body[1]!=(-40).toByte()||
            body[body.size-2]!=(-1).toByte()||body.last()!=(-39).toByte())return null
        val sha=NativePhotoFiles.sha256(body)
        when(mode) {
            "grid" -> {
                val expected=gridProof(row)?:return null
                if(proof!=expected)return null
                Accepted(gridIdentity(row)?:return null,sha)
            }
            "drime" -> {
                if(row.source.provider!="drime"||proof!=null)return null
                val expected=NativePhotoSourcePolicy.resolve(row,sourceIdentity).expected?:return null
                if(expected.bytes!=body.size.toLong()||expected.sha!=sha)return null
                Accepted(sourceIdentity,sha)
            }
            "google" -> {
                val expected=NativePhotoSourcePolicy.resolve(row,sourceIdentity).google?:return null
                // The trusted renderer witnessed the response header. This is
                // not a cryptographic provider digest; do not claim otherwise.
                if(proof!=expected.value||expected.header!="x-hn-google-thumb")return null
                Accepted(sourceIdentity,sha)
            }
            else -> null
        }
    }.getOrNull()
}

/** Bridge executor owns this cache. Parse authenticated native catalog once
 * per exact revision, never scan all photo receipts per retention operation. */
internal class NativeThumbnailRetention {
    private var cachedCatalog:NativePhotoStore.PhotoCatalog?=null
    private var rows:Map<String,NativePhotoPendingPlan.Row> = emptyMap()
    fun reset(){cachedCatalog=null;rows=emptyMap()}
    fun accept(store:NativePhotoStore,catalog:NativePhotoStore.PhotoCatalog,request:JSONObject,
               current:()->Boolean,scanning:()->Boolean):JSONObject {
        fun reply(state:String)=JSONObject().put("ok",state=="stored"||state=="present")
            .put("state",state).put("busy",state=="retry")
        if(!current())return reply("retry")
        val size=request.optInt("bytes",-1)
        val wire=request.optString("data")
        if(size !in 4..131072||wire.length!=4*((size+2)/3)||
            request.optString("mime")!="image/jpeg")return reply("denied")
        val identity=NativePhotoIdentity(request.optString("accountId"),request.optString("key"),
            request.optString("revision"),"thumbnail")
        if(!identity.valid())return reply("denied")
        if(cachedCatalog!=catalog){
            reset()
            val indexed=HashMap<String,NativePhotoPendingPlan.Row>()
            for(row in NativePhotoPlanner.catalogRows(store,catalog,scanning)){
                check(indexed.put(row.key,row)==null)
            }
            check(current())
            rows=indexed;cachedCatalog=catalog
        }
        val row=rows[identity.mediaKey]?:return reply("denied")
        val body=runCatching{Base64.decode(wire,Base64.NO_WRAP)}.getOrNull()?:return reply("denied")
        if(body.size!=size)return reply("denied")
        if(!NativeThumbnailRetentionPolicy.jpegBounds(body))return reply("denied")
        val accepted=NativeThumbnailRetentionPolicy.admit(row,identity,request.optString("mode"),
            request.optString("proof").takeIf{it.isNotEmpty()},body)?:return reply("denied")
        if(!current())return reply("retry")
        if(store.openVerified(accepted.identity)?.use{true}==true)return reply("present")
        var capacity=false
        val saved=ByteArrayInputStream(body).use{store.importVerified(accepted.identity,"image/jpeg",
            body.size.toLong(),accepted.sha,it,stillAuthorized=current,onCapacityDenied={capacity=true})}
        return reply(if(saved)"stored" else if(capacity)"capacity" else "retry")
    }
}
