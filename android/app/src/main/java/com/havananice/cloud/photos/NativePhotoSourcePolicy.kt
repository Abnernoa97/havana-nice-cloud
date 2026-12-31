package com.havananice.cloud

import okhttp3.HttpUrl.Companion.toHttpUrl
import java.net.URLEncoder

/** Source addresses are derived from the authenticated native catalog, never
 * supplied by WebView or by a redirect. Match the existing derivative routes.
 */
internal object NativePhotoSourcePolicy {
    private const val MAX_SAFE = 9_007_199_254_740_991L
    data class Derivative(val remoteId:String?,val remoteHash:String?,val size:Long?,
        val sha256:String?,val width:Int?=null,val height:Int?=null)
    data class Metadata(val provider:String?=null,val remoteId:String?=null,val remoteHash:String?=null,
        val size:Long?=null,val originalSha:String?=null,val thumbnail:Derivative?=null,val display:Derivative?=null,val driveRevision:String?=null)
    data class Expected(val bytes:Long,val sha:String)
    data class GoogleProof(val header:String,val value:String,val limit:Long)
    data class LegacyGrid(val target:NativePhotoIdentity,val witness:String)
    data class Source(val url:String,val hint:String?=null,val expected:Expected?=null,val fallback:Source?=null,
        val google:GoogleProof?=null,val legacyGrid:LegacyGrid?=null) {
        fun hasProof()=expected!=null||google!=null
        fun acceptsGoogle(actual:String?):Boolean=google?.let{actual==it.value}==true
    }

    data class PreviewUpgrade(val from:Expected,val to:Expected)

    /** Only a catalog-attested small derivative may be upgraded to its
     * independent screen derivative. Never infer quality from size alone. */
    fun previewUpgrade(row:NativePhotoPendingPlan.Row,identity:NativePhotoIdentity):PreviewUpgrade? {
        if(identity.kind!="preview")return null
        val source=runCatching{resolve(row,identity)}.getOrNull()?:return null
        val before=source.fallback?.expected?:return null
        val after=source.expected?:return null
        if(before.sha==after.sha)return null
        return PreviewUpgrade(before,after)
    }

    private fun locator(metadata:Metadata):Boolean =
        metadata.remoteId?.matches(Regex("[1-9][0-9]{0,15}"))==true &&
            (metadata.remoteId?.toLongOrNull()?:0) in 1..MAX_SAFE &&
            metadata.remoteHash?.matches(Regex("[A-Za-z0-9_-]{1,512}"))==true &&
            metadata.size?.let{it in 1..MAX_SAFE}==true

    // JSON.stringify-compatible strings: all identity fields are validated and
    // control-free; do not use Android JSON's optional slash escaping.
    private fun json(value:String):String = "\"" + value.replace("\\","\\\\").replace("\"","\\\"") + "\""
    private fun encode(value:String):String = URLEncoder.encode(value,"UTF-8")
        .replace("+","%20").replace("%21","!").replace("%27","'").replace("%28","(")
        .replace("%29",")").replace("%7E","~")
    private fun descriptor(row:NativePhotoPendingPlan.Row,metadata:Metadata,display:Boolean):Pair<String,Expected>?{
        val t=(if(display)metadata.display else metadata.thumbnail)?:return null
        val max=if(display)1024L*1024 else 128L*1024
        val id=t.remoteId?:return null
        val hash=t.remoteHash?:return null
        val size=t.size?:return null
        val sha=t.sha256?:return null
        if(!id.matches(Regex("[1-9][0-9]*"))||id==metadata.remoteId||hash==metadata.remoteHash||
            !hash.matches(Regex("[A-Za-z0-9_-]{1,512}"))||size !in 4..max||!NativeOfflineFiles.validDigest(sha)||
            row.revision.length>128)return null
        if(display&&(metadata.originalSha?.let{NativeOfflineFiles.validDigest(it)}!=true||
            (t.width?:0) !in 1..1600||(t.height?:0) !in 1..1600||metadata.thumbnail?.remoteId==id||
            metadata.thumbnail?.remoteHash==hash))return null
        val fields=mutableListOf(json(row.key),json(checkNotNull(row.accountId)),json(checkNotNull(metadata.remoteId)),
            json(checkNotNull(metadata.remoteHash)),checkNotNull(metadata.size).toString(),json(row.revision),
            json(id),json(hash),size.toString(),json(sha))
        if(display)fields.addAll(listOf(json("display"),json(checkNotNull(metadata.originalSha)),t.width.toString(),t.height.toString()))
        val hint=encode(fields.joinToString(",",prefix="[",postfix="]"))
        return if(hint.length<=8192)hint to Expected(size,sha) else null
    }
    private fun arrLocator(metadata:Metadata):String =
        listOf(json(checkNotNull(metadata.remoteId)),json(checkNotNull(metadata.remoteHash)),checkNotNull(metadata.size).toString())
            .joinToString(",",prefix="[",postfix="]")
    /** A rejected stored derivative may have a valid original-locator grid.
     * Separate receipt: never substitute these bytes for the declared SHA. */
    fun missingThumbnailGrid(row:NativePhotoPendingPlan.Row,identity:NativePhotoIdentity,source:Source):Source? {
        if(identity.kind!="thumbnail"||!row.mime.startsWith("image/")||
            row.source.provider!="drime"||source.expected==null||source.google!=null||
            source.fallback!=null||!locator(row.source))return null
        val grid=NativeThumbnailRetentionPolicy.gridIdentity(row)?:return null
        return source.copy(hint=null,expected=null,legacyGrid=LegacyGrid(grid,encode(arrLocator(row.source))))
    }
    fun resolve(row:NativePhotoPendingPlan.Row,identity:NativePhotoIdentity):Source{
        require(!row.trashed&&(row.mime.startsWith("image/")||
            identity.kind=="thumbnail"&&row.mime.startsWith("video/"))&&identity.valid()&&
            row.accountId==identity.accountId&&row.key==identity.mediaKey&&row.revision==identity.revision)
        val metadata=row.source
        fun canonical(kind:String,versioned:Boolean=false)=AppConfig.BASE_URL.toHttpUrl().newBuilder().addPathSegments("api/media")
            .addPathSegment(row.key).addPathSegment(kind).apply {
                if(kind=="preview"||versioned)addQueryParameter("v",row.revision)
            }.build().toString()
        if(metadata.provider!="drime"||row.accountId!="drime:primary"||!row.key.startsWith("drime:")||!locator(metadata)){
            // Same proof as existing Google thumbnail retention. A real Drive
            // modifiedTime is mandatory; uploadedAt is not remote evidence.
            val remote=metadata.remoteId
            val google=(metadata.provider==null||metadata.provider=="google-drive") &&
                !row.key.startsWith("drime:") && row.accountId!="drime:primary" &&
                remote!=null && remote.isNotBlank() && remote.length<=512 && remote.none{it.isISOControl()} &&
                metadata.driveRevision==row.revision && row.revision.matches(Regex("[A-Za-z0-9_:.+\\-]{1,128}"))
            if(!google)return Source(canonical(identity.kind))
            val thumb=identity.kind=="thumbnail"
            val proof=encode(listOf(row.key,checkNotNull(row.accountId),checkNotNull(remote),row.revision)
                .joinToString(",",prefix="[",postfix="]",transform=::json))
            return Source(canonical(identity.kind,true),google=GoogleProof(
                if(thumb)"x-hn-google-thumb" else "x-hn-google-preview",proof,
                if(thumb)128L*1024 else NativePhotoFiles.MAX_IMAGE_BYTES))
        }
        fun direct(kind:String)=AppConfig.BASE_URL.toHttpUrl().newBuilder().addPathSegments("api/media")
            .addPathSegment(row.key).addPathSegment(kind).addQueryParameter("drimeId",metadata.remoteId)
            .addQueryParameter("drimeHash",metadata.remoteHash).addQueryParameter("drimeSize",metadata.size.toString()).build().toString()
        val small=descriptor(row,metadata,false)
        // A legacy private original locator can authorize only an independent
        // grid view. Never turn that witness into an official photo receipt.
        val grid=if(identity.kind=="thumbnail"&&metadata.thumbnail==null&&row.mime.startsWith("image/"))
            NativeThumbnailRetentionPolicy.gridIdentity(row)?.let{
                LegacyGrid(it,encode(arrLocator(metadata)))
            } else null
        val fallback=Source(direct(identity.kind),small?.first,small?.second,legacyGrid=grid)
        if(identity.kind=="preview"){
            val hd=descriptor(row,metadata,true)
            if(hd!=null)return Source(direct("display"),hd.first,hd.second,fallback)
        }
        return fallback
    }
}
