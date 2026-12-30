package com.havananice.cloud

import android.content.Context
import org.json.JSONObject

/** Local grant for a previously authenticated, exact native catalog. It is
 * not a server session or a new principal. Missing/corrupt/revoked is denied.
 * A missing WebView cookie is permitted only for a previously confirmed grant;
 * a different present cookie requires live re-verification.
 */
internal object NativeOfflineAccess {
    data class Grant(val etag:String, val sha:String, val binding:String) {
        init {
            require(etag.startsWith("\"hn-catalog-") && etag.length <= 256)
            require(NativeOfflineFiles.validDigest(sha) && NativeOfflineFiles.validDigest(binding))
        }
        fun allows(catalog:NativePhotoStore.PhotoCatalog?, currentBinding:String?):Boolean =
            catalog != null && catalog.etag == etag && catalog.sha == sha &&
                (currentBinding == null || currentBinding == binding)
    }
    private fun prefs(context:Context) = context.getSharedPreferences("hn_native_offline_access_v1",Context.MODE_PRIVATE)
    fun read(context:Context):Grant? = prefs(context).getString("grant",null)?.takeIf { it.isNotEmpty() }?.let {
        val json=JSONObject(it)
        Grant(json.getString("etag"),json.getString("sha"),json.getString("binding"))
    }
    fun currentBinding(context:Context):String? =
        NativeOfflineNetwork(context).sessionCookie()?.let { NativeOriginalSelection.fingerprint(it) }
    /** Separate reader admission: old grants remain valid for the existing
     * WebView flow, but cannot silently become native standalone grants. */
    data class ReaderProof(val grant:Grant,val issuance:String,val credentialWitness:String) {
        init {
            require(issuance.matches(Regex("[a-f0-9-]{36}")))
            require(NativeOfflineFiles.validDigest(credentialWitness))
        }
        fun allows(catalog:NativePhotoStore.PhotoCatalog?,binding:String?,witness:String?,
                   offline:Boolean,enabled:Boolean):Boolean =
            offline && enabled && witness==credentialWitness && grant.allows(catalog,binding)
    }
    /** No cookie is different from conflicting/malformed session cookies. */
    fun readerBinding(context:Context):String? {
        val entries=NativeOfflineNetwork(context).cookie()?.split(';')?.map{it.trim()}
            ?.filter{it.substringBefore('=').trim()=="hn_cloud_session"}.orEmpty()
        if(entries.isEmpty())return null
        val cookie=entries.single()
        check(cookie.startsWith("hn_cloud_session=")&&cookie.substringAfter('=').isNotBlank())
        return NativeOriginalSelection.fingerprint(cookie)
    }
    @Synchronized
    fun readerProof(context:Context):ReaderProof? {
        val raw=prefs(context).getString("grant",null)?.takeIf{it.isNotEmpty()}?:return null
        val json=JSONObject(raw)
        if(!json.has("issuance")||!json.has("credentialWitness"))return null
        return ReaderProof(Grant(json.getString("etag"),json.getString("sha"),json.getString("binding")),
            json.getString("issuance"),json.getString("credentialWitness"))
    }
    @Synchronized
    fun authorize(context:Context,catalog:NativePhotoStore.PhotoCatalog):Grant {
        val grant=Grant(catalog.etag,catalog.sha,checkNotNull(currentBinding(context)))
        val json=JSONObject().put("etag",grant.etag).put("sha",grant.sha).put("binding",grant.binding)
        val witness=if(!NativePhotoQueueFeature.ENABLED)null else runCatching {
            val network=NativeOfflineNetwork(context)
            val connection=network.connectionIdentity()
            if(connection==null)null else {
                val observed=NativeDeviceCredential.recordWitness(context)
                if(observed!=null&&NativeDeviceCredential.read(context).token!=null&&
                    NativeDeviceCredential.recordWitness(context)==observed&&
                    network.connectionIdentity()==connection&&currentBinding(context)==grant.binding)observed
                else null
            }
        }.getOrNull()
        if(witness!=null)json.put("issuance",java.util.UUID.randomUUID().toString())
            .put("credentialWitness",witness)
        check(prefs(context).edit().putString("grant",json.toString()).commit())
        return grant
    }
    @Synchronized
    fun revoke(context:Context) {
        check(prefs(context).edit().putString("grant","").commit())
    }
}
