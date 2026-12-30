package com.havananice.cloud

import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException

/** A derivative is not an original. Its actual byte length and checksum
 * are separate from the authenticated primary identity. No URL supplied
 * by the browser or Drive account credentials enter this contract. */
internal data class NativeCompressedVideo private constructor(
    val primary: NativeOriginalMedia,
    val remoteId: String,
    val bytes: Long,
    val sha256: String,
    val storedAt: String,
    val legacyRegistered:Boolean=false
) {
    companion object {
        fun fromProof(primary: NativeOriginalMedia, sourceKey: String, sourceAccount: String,
                      sourceRemote: String, sourceRevision: String, sourceMime: String,
                      sourceBytes: Long, sourceSha: String?, remoteId: String,
                      mime: String, originalSize: Long, compressedSize: Long,
                      sha256: String, storedAt: String): NativeCompressedVideo? {
            if (primary.kind != NativeOfflineFiles.Kind.VIDEO ||
                sourceKey != primary.mediaKey || sourceAccount != primary.accountId ||
                sourceRemote != primary.remoteId || sourceRevision != primary.revision ||
                sourceMime.trim().lowercase(java.util.Locale.ROOT) != primary.mime ||
                sourceBytes != primary.bytes || sourceSha != primary.sourceSha ||
                originalSize != primary.bytes || compressedSize <= 4 || compressedSize >= primary.bytes ||
                mime != "video/webm" || !NativeOfflineFiles.validDigest(sha256) ||
                remoteId.isBlank() || remoteId.length > 512 || remoteId.any { it.isISOControl() } ||
                storedAt.isBlank() || storedAt.length > 128 || storedAt.any { it.isISOControl() }) return null
            return NativeCompressedVideo(primary,remoteId,compressedSize,sha256,storedAt)
        }
        fun parse(primary:NativeOriginalMedia,row:JSONObject): NativeCompressedVideo? = runCatching {
            val proof=JSONArray(row.getString("sourceProof"))
            if (proof.length()!=7 || row.getString("sourceKey")!=primary.mediaKey) return null
            fun exactLong(value:Any):Long {
                val number=value as? Number ?: error("invalid_size")
                val n=number.toLong()
                check(n>0 && number.toDouble()==n.toDouble())
                return n
            }
            fromProof(primary,proof.getString(0),proof.getString(1),proof.getString(2),
                proof.getString(3),proof.getString(4),exactLong(proof.get(5)),
                if(proof.isNull(6)) null else proof.getString(6),
                row.getString("remoteId"),row.getString("mimeType"),exactLong(row.get("originalSize")),
                exactLong(row.get("compressedSize")),row.getString("compressedSha256"),row.getString("storedAt"))?.let {
                val provenance=row.optString("provenance")
                if(provenance.isNotEmpty() && provenance!="legacy-registered") null
                else it.copy(legacyRegistered=provenance=="legacy-registered")
            }
        }.getOrNull()
    }
}

/** Read-only manifest resolver. 404/409 means no eligible derivative; an
 * authorization or transient network failure must not silently start a large
 * original download. All requests are pinned to the Cloud origin. */
internal class NativeCompressedVideoResolver(
    private val network:NativeOfflineNetwork,
    private val wifiOnly:Boolean,
    private val authorization:NativeOriginalAuthorization,
    private val shouldContinue:()->Boolean
) {
    constructor(network:NativeOfflineNetwork,wifiOnly:Boolean,shouldContinue:()->Boolean):
        this(network,wifiOnly,NativeOriginalAuthorization(network,wifiOnly,shouldContinue),shouldContinue)
    private fun endpoint(key:String,operation:String)=AppConfig.BASE_URL.toHttpUrl().newBuilder()
        .addPathSegments("api/opfs/video").addPathSegment(key).addPathSegment(operation).build().toString()
    fun resolve(primary:NativeOriginalMedia,binding:String):NativeCompressedVideo? {
        if (primary.kind!=NativeOfflineFiles.Kind.VIDEO) return null
        val auth=authorization
        val cookie=auth.currentSession(binding)
        return network.client(40,wifiOnly).newCall(network.request(endpoint(primary.mediaKey,"manifest"),cookie).build())
            .execute().use { response ->
                if(response.code in listOf(401,403)) throw NativeOriginalUnauthorized()
                if(response.code in listOf(404,409)) return null
                if(response.code!=200) throw IOException("compressed_manifest_unavailable")
                val body=response.body ?: throw IOException("compressed_manifest_missing")
                val data=body.byteStream().use { input ->
                    val out=ByteArrayOutputStream()
                    val buffer=ByteArray(4096)
                    while(true) {
                        if(!shouldContinue()) throw IOException("network_changed")
                        val count=input.read(buffer)
                        if(count<0) break
                        if(count==0 || out.size()+count>16384) throw IOException("compressed_manifest_invalid")
                        out.write(buffer,0,count)
                    }
                    out.toString("UTF-8")
                }
                if(!shouldContinue() || auth.currentSession(binding)!=cookie) throw IOException("session_changed")
                NativeCompressedVideo.parse(primary,JSONObject(data)) ?: throw IOException("compressed_manifest_invalid")
            }
    }
    /** Use the already registered secondary catalogue, then prove every
     * candidate against primary identity. The per-file manifest remains the
     * final gate before a transfer; legacy records are not promoted here. */
    fun candidates(binding:String):List<NativeOriginalMedia> {
        val auth=authorization
        val cookie=auth.currentSession(binding)
        val url=AppConfig.BASE_URL+"/api/opfs/video/list"
        return network.client(40,wifiOnly).newCall(network.request(url,cookie).build())
            .execute().use { response ->
                if(response.code in listOf(401,403)) throw NativeOriginalUnauthorized()
                if(response.code!=200) throw IOException("compressed_catalog_unavailable")
                val body=response.body ?: throw IOException("compressed_catalog_missing")
                val data=body.byteStream().use { input ->
                    val out=ByteArrayOutputStream()
                    val buffer=ByteArray(64*1024)
                    while(true) {
                        if(!shouldContinue()) throw IOException("network_changed")
                        val count=input.read(buffer)
                        if(count<0) break
                        if(count==0 || out.size()+count>16*1024*1024) throw IOException("compressed_catalog_too_large")
                        out.write(buffer,0,count)
                    }
                    out.toString("UTF-8")
                }
                val rows=JSONObject(data).getJSONArray("videos")
                val seen=mutableSetOf<String>()
                val result=mutableListOf<NativeOriginalMedia>()
                for(index in 0 until rows.length()) {
                    val row=rows.getJSONObject(index)
                    val key=row.getString("sourceKey")
                    if(!seen.add(key)) throw IOException("compressed_catalog_duplicate")
                    if(row.optString("mimeType").substringBefore(';').trim().lowercase()!="video/webm") continue
                    // The registered secondary source is only a candidate. Resolve
                    // each current primary video independently, never the photo catalog.
                    val media=auth.readCatalogItem(NativeOfflineFiles.Kind.VIDEO,key,binding) ?: continue
                    row.put("mimeType","video/webm")
                    // Legacy mappings are only candidates; server manifest
                    // checks actual Drive timestamps, size and digest.
                    val legacy=!row.has("sourceProof") && row.optLong("originalSize",-1)==media.bytes &&
                        row.optLong("compressedSize",-1) in 5 until media.bytes
                    if(legacy || NativeCompressedVideo.parse(media,row)!=null) result.add(media)
                }
                if(!shouldContinue() || auth.currentSession(binding)!=cookie) throw IOException("session_changed")
                result
            }
    }

    fun request(copy:NativeCompressedVideo,binding:String):okhttp3.Request {
        val auth=authorization
        return network.request(endpoint(copy.primary.mediaKey,"content"),auth.currentSession(binding))
            .header("x-hn-native-copy","1").header("x-hn-compressed-sha256",copy.sha256).build()
    }
}

