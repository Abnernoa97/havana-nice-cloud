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
    data class ReaderProof(val grant:Grant,val issuance:String,val credentialWitness:String,val deviceOwned:Boolean=false) {
        init {
            require(issuance.matches(Regex("[a-f0-9-]{36}")))
            require(NativeOfflineFiles.validDigest(credentialWitness))
        }
        fun allows(catalog:NativePhotoStore.PhotoCatalog?,binding:String?,witness:String?,
                   offline:Boolean,enabled:Boolean):Boolean =
            (offline||deviceOwned) && enabled && witness==credentialWitness && grant.allows(catalog,if(deviceOwned)null else binding)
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
    private fun decodeProof(raw:String?):ReaderProof? {
        if(raw.isNullOrEmpty())return null
        val json=JSONObject(raw)
        if(!json.has("issuance")||!json.has("credentialWitness"))return null
        return ReaderProof(Grant(json.getString("etag"),json.getString("sha"),json.getString("binding")),
            json.getString("issuance"),json.getString("credentialWitness"),json.optBoolean("deviceOwned",false))
    }
    private fun encodeProof(proof:ReaderProof)=JSONObject().put("etag",proof.grant.etag)
        .put("sha",proof.grant.sha).put("binding",proof.grant.binding).put("issuance",proof.issuance)
        .put("credentialWitness",proof.credentialWitness).put("deviceOwned",proof.deviceOwned).toString()

    /** Independently committed device proof; a pending exact proof is safe
     * after a crash between SQLite commit and preference promotion. Neither
     * read nor validation asks CookieManager, DNS or a server. */
    fun nativeReaderProof(context:Context):ReaderProof? {
        val snapshot=prefs(context).all
        val pending=snapshot["nativePending"] as? String
        val saved=snapshot["nativeGrant"] as? String
        if(pending.isNullOrEmpty()&&saved.isNullOrEmpty())return null
        val catalog=NativePhotoStore.get(context).photoCatalog()
        val witness=NativeDeviceCredential.recordWitness(context)
        return sequenceOf(pending,saved)
            .mapNotNull(::decodeProof)
            .firstOrNull{it.deviceOwned&&it.credentialWitness==witness&&it.grant.allows(catalog,null)}
    }
    fun readerProof(context:Context):ReaderProof? =
        nativeReaderProof(context)?:decodeProof(prefs(context).getString("grant",null))
    fun bindingForReader(context:Context,proof:ReaderProof):String? =
        if(proof.deviceOwned)null else readerBinding(context)

    fun admissionEpoch(context:Context):Long=prefs(context).getLong("admissionEpoch",0L)

    /** Upgrade a previously admitted local grant once, without a network
     * request. Legacy cookie consistency is checked only at migration; the
     * new device proof is subsequently read without browser state. */
    @Synchronized
    fun promoteLegacy(context:Context):Boolean=runCatching {
        if(!NativePhotoQueueFeature.ENABLED)return false
        if(nativeReaderProof(context)!=null)return true
        val p=prefs(context)
        val old=decodeProof(p.getString("grant",null))?:return false
        val catalog=NativePhotoStore.get(context).photoCatalog()?:return false
        val witness=NativeDeviceCredential.recordWitness(context)
        if(!old.allows(catalog,readerBinding(context),witness,true,
                NativeOfflinePreferences.read(context)?.enabled==true)||
            NativeDeviceCredential.read(context).token==null||
            NativeDeviceCredential.recordWitness(context)!=witness)return false
        p.edit().putString("nativeGrant",encodeProof(old.copy(deviceOwned=true)))
            .remove("nativePending").putLong("admissionEpoch",admissionEpoch(context)+1).commit()
    }.getOrDefault(false)

    /** Only native authenticated bootstrap invokes this method. A pending
     * journal is durable BEFORE the catalog transaction; revocation clears
     * both grants in one preference transaction. No receipt is rewritten. */
    @Synchronized
    fun commitNative(context:Context,epoch:Long,expected:NativePhotoStore.PhotoCatalog?,
        candidate:NativePhotoStore.PhotoCatalog,parts:List<ByteArray>?,
        session:NativePhotoRunSession.Companion.DeviceSession,network:NativeOfflineNetwork,
        current:()->Boolean):Boolean=runCatching {
        val p=prefs(context)
        val store=NativePhotoStore.get(context)
        val witness=NativeDeviceCredential.recordWitness(context)?:return false
        fun admitted()=admissionEpoch(context)==epoch&&current()&&session.current(context,network)&&
            NativeDeviceCredential.recordWitness(context)==witness&&
            NativeOfflinePreferences.read(context)?.enabled==true
        synchronized(store){
            if(!admitted()||store.photoCatalog()!=expected)return false
            if(parts==null&&candidate!=expected)return false
            val previousNative=nativeReaderProof(context)
            // A verified unchanged catalog keeps its exact local admission;
            // refreshing in place must not interrupt an already open gallery.
            if(parts==null&&previousNative!=null&&previousNative.grant.allows(candidate,null))return true
            val old=previousNative?:decodeProof(p.getString("grant",null))
            // Keep the receipt binding only for the same admitted device and
            // exact previous catalog. A new credential cannot inherit it.
            val binding=old?.takeIf{it.credentialWitness==witness&&it.grant.allows(expected,null)}
                ?.grant?.binding?:NativeOriginalSelection.fingerprint(session.cookie)
            val proof=ReaderProof(Grant(candidate.etag,candidate.sha,binding),
                java.util.UUID.randomUUID().toString(),witness,true)
            val journal=p.edit()
            if(previousNative!=null)journal.putString("nativeGrant",encodeProof(previousNative))
            check(journal.putString("nativePending",encodeProof(proof)).commit())
            if(!admitted()||parts!=null&&!store.savePhotoCatalog(parts,candidate.etag,candidate.sha)){
                p.edit().remove("nativePending").commit()
                return false
            }
            // Commit already linearized. If promotion fails the exact
            // pending proof remains recoverable without Internet.
            check(store.photoCatalog()==candidate)
            p.edit().putString("nativeGrant",encodeProof(proof)).remove("nativePending")
                .putLong("admissionEpoch",epoch+1).commit()
            nativeReaderProof(context)==proof
        }
    }.getOrDefault(false)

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
        check(prefs(context).edit().putString("grant",json.toString()).putLong("admissionEpoch",admissionEpoch(context)+1).commit())
        return grant
    }
    @Synchronized
    fun revoke(context:Context) {
        check(prefs(context).edit().putString("grant","").remove("nativeGrant").remove("nativePending")
            .putLong("admissionEpoch",admissionEpoch(context)+1).commit())
    }
}

