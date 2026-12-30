package com.havananice.cloud

import android.content.Context
import java.io.ByteArrayOutputStream
import java.io.IOException
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject

internal class NativeOriginalUnauthorized : IOException()

/** A worker-scoped server session, with a persistent LOCAL receipt binding.
 * The remote cookie is never persisted nor used as the local receipt identity.
 * Same-device catalog revisions can advance while a video job is running. */
internal class NativeOriginalDeviceSession private constructor(
    private val app:Context,private val network:NativeOfflineNetwork,
    private val witness:String,private val binding:String,
    private val session:NativePhotoRunSession.Companion.DeviceSession,
    private val wifiOnly:Boolean,private val keepRunning:()->Boolean
) {
    fun current():Boolean=runCatching {
        val proof=NativeOfflineAccess.nativeReaderProof(app)
        keepRunning()&&NativePhotoQueueFeature.ENABLED&&
            NativeOfflinePreferences.read(app)?.enabled==true&&
            proof?.deviceOwned==true&&proof.credentialWitness==witness&&proof.grant.binding==binding&&
            session.current(app,network)&&(!wifiOnly||network.onWifi())
    }.getOrDefault(false)
    fun cookie(expectedBinding:String):String {
        if(expectedBinding!=binding||!current())throw NativeOriginalUnauthorized()
        return session.cookie
    }
    companion object {
        /** Video sync makes newly added videos visible in the same local
         * catalog. One native authentication + ETag request, then reuse
         * that exact session for the video manifests and bodies. */
        fun openWithCatalog(context:Context,network:NativeOfflineNetwork,witness:String,binding:String,
                            wifiOnly:Boolean,current:()->Boolean):NativeOriginalDeviceSession? {
            val app=context.applicationContext
            val stop=NativePhotoCancellation()
            fun admitted():Boolean=runCatching{
                val proof=NativeOfflineAccess.nativeReaderProof(app)
                NativePhotoQueueFeature.ENABLED&&current()&&stop.running()&&
                    NativeOfflinePreferences.read(app)?.enabled==true&&proof?.deviceOwned==true&&
                    proof.credentialWitness==witness&&proof.grant.binding==binding&&
                    network.connectionIdentity()!=null&&(!wifiOnly||network.onWifi())
            }.getOrDefault(false)
            if(!admitted())return null
            if(!NativePhotoQueueController.beginExternalCatalog(stop))throw IOException("catalog_busy")
            try{
                val acquired=NativeCatalogBootstrap.refreshForQueue(app,wifiOnly,stop,::admitted)?:return null
                return NativeOriginalDeviceSession(app,network,witness,binding,acquired.session,wifiOnly,current)
                    .takeIf{it.current()}
            }finally{NativePhotoQueueController.endExternalCatalog(stop)}
        }

        fun open(context:Context,network:NativeOfflineNetwork,witness:String,binding:String,
                 wifiOnly:Boolean,current:()->Boolean):NativeOriginalDeviceSession? {
            val app=context.applicationContext
            fun admitted():Boolean=runCatching {
                val proof=NativeOfflineAccess.nativeReaderProof(app)
                NativePhotoQueueFeature.ENABLED&&current()&&
                    NativeOfflinePreferences.read(app)?.enabled==true&&
                    proof?.deviceOwned==true&&proof.credentialWitness==witness&&proof.grant.binding==binding&&
                    network.connectionIdentity()!=null&&(!wifiOnly||network.onWifi())
            }.getOrDefault(false)
            if(!admitted())return null
            val session=NativePhotoRunSession.authenticateDevice(app,network,wifiOnly,NativePhotoCancellation(),::admitted)
                ?:return null
            return NativeOriginalDeviceSession(app,network,witness,binding,session,wifiOnly,current)
                .takeIf{it.current()}
        }
    }
}

/** Canonical authenticated catalog matcher for download and local open.
 * No stale cached response or client-supplied catalog can authorize playback. */
internal class NativeOriginalAuthorization(
    private val network: NativeOfflineNetwork,
    private val wifiOnly: Boolean,
    private val nativeSession:NativeOriginalDeviceSession?,
    private val shouldContinue: () -> Boolean
) {
    constructor(network:NativeOfflineNetwork,wifiOnly:Boolean,shouldContinue:()->Boolean):
        this(network,wifiOnly,null,shouldContinue)
    fun currentSession(binding: String): String {
        if(nativeSession!=null)return nativeSession.cookie(binding)
        val cookie = network.sessionCookie() ?: throw NativeOriginalUnauthorized()
        if (NativeOriginalSelection.fingerprint(cookie) != binding) throw NativeOriginalUnauthorized()
        return cookie
    }

    fun matchesCatalog(media: NativeOriginalMedia, binding: String): Boolean =
        readCatalogItem(media.kind, media.mediaKey, binding)?.storageId() == media.storageId()

    fun readCatalogItem(mediaKind: NativeOfflineFiles.Kind, mediaKey: String, binding: String): NativeOriginalMedia? {
        val cookie = currentSession(binding)
        val kind = when (mediaKind) {
            NativeOfflineFiles.Kind.VIDEO -> "video"
            NativeOfflineFiles.Kind.AUDIO -> "audio"
            else -> return null
        }
        val url = AppConfig.BASE_URL.toHttpUrl().newBuilder()
            .addPathSegments("api/catalog/item").addQueryParameter("kind",kind)
            .addQueryParameter("key",mediaKey).build()
        network.client(40,wifiOnly).newCall(network.request(url.toString(),cookie).build())
            .execute().use { response ->
                if (response.code in listOf(401,403)) throw NativeOriginalUnauthorized()
                if (response.code != 200) throw IOException("catalog_item_unavailable")
                val body = response.body ?: throw IOException("catalog_item_missing")
                val data = body.byteStream().use { input ->
                    val out = ByteArrayOutputStream()
                    val buffer = ByteArray(4096)
                    while (true) {
                        if (!shouldContinue()) throw IOException("network_changed")
                        val read = input.read(buffer)
                        if (read < 0) break
                        if (read == 0 || out.size() + read > 32768) throw IOException("catalog_item_invalid")
                        out.write(buffer,0,read)
                    }
                    JSONObject(out.toString("UTF-8"))
                }
                if (!shouldContinue() || currentSession(binding) != cookie) throw IOException("catalog_session_changed")
                if (!data.has("item")) throw IOException("catalog_item_invalid")
                if (data.isNull("item")) return null
                val row = data.optJSONObject("item") ?: throw IOException("catalog_item_invalid")
                if (row.optString("key") != mediaKey) throw IOException("catalog_item_invalid")
                return NativeOriginalSelection.parse(mediaKind,row)
            }
    }

    /** Only maintenance uses this route; download, playback, audio and
     * explicit recovery retain their existing authorization paths. */
    fun maintenanceCatalog(keys: List<String>, binding: String): Map<String,String?> {
        val cookie = currentSession(binding)
        val result = NativeOriginalPolicy.maintenanceCatalog(keys) { batch, revision ->
            if (!shouldContinue() || currentSession(binding) != cookie) throw IOException("catalog_session_changed")
            val payload = JSONObject().put("keys",JSONArray(batch)).put("revision",revision ?: JSONObject.NULL)
            val request = network.request(AppConfig.BASE_URL + "/api/catalog/maintenance",cookie)
                .header("Origin",AppConfig.BASE_URL)
                .post(payload.toString().toRequestBody("application/json".toMediaType())).build()
            network.client(40,wifiOnly).newCall(request).execute().use { response ->
                // 403 can reject the request origin, not the existing session.
                if (response.code == 401) throw NativeOriginalUnauthorized()
                if (response.code != 200) throw IOException("maintenance_unavailable")
                val body = response.body ?: throw IOException("maintenance_missing")
                val data = body.byteStream().use { input ->
                    val out = ByteArrayOutputStream()
                    val buffer = ByteArray(8192)
                    while (true) {
                        if (!shouldContinue()) throw IOException("network_changed")
                        val read = input.read(buffer)
                        if (read < 0) break
                        if (read == 0 || out.size() + read > 2 * 1024 * 1024)
                            throw IOException("maintenance_invalid")
                        out.write(buffer,0,read)
                    }
                    JSONObject(out.toString("UTF-8"))
                }
                if (!shouldContinue() || currentSession(binding) != cookie) throw IOException("catalog_session_changed")
                val actualRevision = data.opt("revision") as? String ?: throw IOException("maintenance_invalid")
                val items = data.optJSONArray("items") ?: throw IOException("maintenance_invalid")
                if (items.length() != batch.size) throw IOException("maintenance_invalid")
                val rows = (0 until items.length()).map { index ->
                    val entry = items.optJSONObject(index) ?: throw IOException("maintenance_invalid")
                    val key = entry.opt("key") as? String ?: throw IOException("maintenance_invalid")
                    when (entry.opt("state")) {
                        "absent" -> {
                            if (entry.has("item")) throw IOException("maintenance_invalid")
                            NativeOriginalPolicy.MaintenanceRow(key,false,null)
                        }
                        "present" -> {
                            val item = entry.optJSONObject("item") ?: throw IOException("maintenance_invalid")
                            if (item.opt("key") != key) throw IOException("maintenance_invalid")
                            val identity = NativeOriginalSelection.parse(NativeOfflineFiles.Kind.VIDEO,item)?.storageId()
                            NativeOriginalPolicy.MaintenanceRow(key,true,identity)
                        }
                        else -> throw IOException("maintenance_invalid")
                    }
                }
                NativeOriginalPolicy.MaintenanceBatch(actualRevision,rows)
            }
        }
        if (!shouldContinue() || currentSession(binding) != cookie) throw IOException("catalog_session_changed")
        return result
    }

    /** Only a complete, fresh catalog is evidence of absence. A malformed
     * item or duplicate key makes the snapshot inconclusive, never empty. */
    fun catalog(kind: NativeOfflineFiles.Kind, binding: String): Map<String,String?> =
        catalogMedia(kind,binding).mapValues { it.value?.storageId() }

    fun catalogMedia(kind: NativeOfflineFiles.Kind, binding: String): Map<String,NativeOriginalMedia?> {
        val endpoint = if (kind == NativeOfflineFiles.Kind.AUDIO) "/api/audio" else "/api/bootstrap"
        val cookie = currentSession(binding)
        network.client(40,wifiOnly).newCall(network.request(AppConfig.BASE_URL + endpoint,cookie).build())
            .execute().use { response ->
                if (response.code in listOf(401,403)) throw NativeOriginalUnauthorized()
                if (response.code != 200) throw IOException("catalog_unavailable")
                val body = response.body ?: throw IOException("catalog_missing")
                val raw = body.byteStream().use { input ->
                    val out = ByteArrayOutputStream()
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        if (!shouldContinue()) throw IOException("network_changed")
                        val read = input.read(buffer)
                        if (read < 0) break
                        if (read == 0 || out.size() + read > 16 * 1024 * 1024)
                            throw IOException("catalog_too_large")
                        out.write(buffer,0,read)
                    }
                    out.toString("UTF-8")
                }
                val items = JSONObject(raw).getJSONArray("items")
                val catalog = linkedMapOf<String,NativeOriginalMedia?>()
                for (index in 0 until items.length()) {
                    val item = items.optJSONObject(index) ?: throw IOException("catalog_invalid")
                    val key = item.optString("key").takeIf { it.isNotBlank() && it != "null" }
                        ?: throw IOException("catalog_key_invalid")
                    if (catalog.containsKey(key)) throw IOException("catalog_duplicate_key")
                    catalog[key] = NativeOriginalSelection.parse(kind,item)
                }
                if (!shouldContinue() || currentSession(binding) != cookie) throw IOException("catalog_session_changed")
                return catalog
            }
    }

}

