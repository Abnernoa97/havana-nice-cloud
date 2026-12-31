package com.havananice.cloud

import android.content.Context
import org.json.JSONObject

/** Private optional-transfer cooldown, never evidence of a saved copy.
 * No network, receipt mutation, SQL or persistent skip cursor. */
internal object NativePhotoQualityRetry {
    const val MISSING_MS=24L*60*60*1000
    const val TEMPORARY_MS=15L*60*1000
    const val MAX_ENTRIES=4096
    private const val HOLD="provider-hold"
    private const val STATE="deferred"

    fun key(row:NativePhotoPendingPlan.Row,identity:NativePhotoIdentity,
            upgrade:NativePhotoSourcePolicy.PreviewUpgrade):String {
        val fields=listOf(identity.storageId(),upgrade.from.sha,upgrade.from.bytes.toString(),
            upgrade.to.sha,upgrade.to.bytes.toString(),row.source.remoteId.orEmpty(),
            row.source.remoteHash.orEmpty(),row.source.display?.remoteId.orEmpty(),
            row.source.display?.remoteHash.orEmpty())
        return NativePhotoFiles.sha256(fields.joinToString(""){it.length.toString()+":"+it}.toByteArray(Charsets.UTF_8))
    }

    data class Snapshot(val until:Map<String,Long>) {
        fun providerHeld(now:Long):Boolean=active(until[HOLD],now)
        fun allows(key:String,now:Long):Boolean =
            !providerHeld(now)&&!active(until[key],now)
    }
    // Expiration uses wall time across process restarts. Ignore implausible
    // future values after a clock change instead of deferring indefinitely.
    private fun active(until:Long?,now:Long):Boolean =
        until!=null&&now>=0&&until>now&&until-now<=MISSING_MS

    private fun prefs(context:Context,pending:Boolean)=context.getSharedPreferences(
        if(pending)"hn_native_photo_pending_retry_v1" else "hn_native_photo_quality_retry_v1",Context.MODE_PRIVATE)
    fun pendingKey(identity:NativePhotoIdentity,source:NativePhotoSourcePolicy.Source):String {
        val fields=listOf(identity.storageId(),source.toString())
        return NativePhotoFiles.sha256(fields.joinToString(""){it.length.toString()+":"+it}.toByteArray(Charsets.UTF_8))
    }

    @Synchronized fun read(context:Context,now:Long=System.currentTimeMillis(),pending:Boolean=false):Snapshot?=runCatching {
        val raw=prefs(context,pending).getString(STATE,null)?:return Snapshot(emptyMap())
        check(raw.length<=512*1024)
        val json=JSONObject(raw)
        check(json.length()<=MAX_ENTRIES+1)
        val entries=LinkedHashMap<String,Long>()
        for(key in json.keys()){
            check(key==HOLD||NativeOfflineFiles.validDigest(key))
            val value=json.get(key)
            check(value is Int||value is Long)
            val until=(value as Number).toLong()
            if(active(until,now))entries[key]=until
        }
        Snapshot(entries)
    }.getOrNull()

    /** Only exact negative results are remembered. Retain most recent
     * unexpired entries if the bounded local table fills. */
    @Synchronized fun defer(context:Context,key:String,delay:Long,
                           providerHold:Boolean=false,now:Long=System.currentTimeMillis(),pending:Boolean=false):Boolean=runCatching {
        check(NativeOfflineFiles.validDigest(key)&&delay in 1..MISSING_MS&&now in 0..Long.MAX_VALUE-MISSING_MS)
        val old=checkNotNull(read(context,now,pending)).until.toMutableMap()
        old[if(providerHold)HOLD else key]=now+delay
        val json=JSONObject()
        old[HOLD]?.let{json.put(HOLD,it)}
        old.entries.filter{it.key!=HOLD}.sortedByDescending{it.value}.take(MAX_ENTRIES)
            .forEach{json.put(it.key,it.value)}
        prefs(context,pending).edit().putString(STATE,json.toString()).commit()
    }.getOrDefault(false)

    /** Ordinary failures are batched to avoid O(n²) SharedPreferences writes.
     * Each record is a retry hint, never a completed transfer. */
    @Synchronized fun deferPending(context:Context,delays:Map<String,Long>,
        now:Long=System.currentTimeMillis()):Boolean=runCatching {
        check(delays.size<=32&&now in 0..Long.MAX_VALUE-MISSING_MS)
        val old=checkNotNull(read(context,now,pending=true)).until.toMutableMap()
        for((key,delay) in delays){
            check(NativeOfflineFiles.validDigest(key)&&delay in 1..MISSING_MS)
            old[key]=now+delay
        }
        val json=JSONObject()
        old.entries.filter{it.key!=HOLD}.sortedByDescending{it.value}.take(MAX_ENTRIES)
            .forEach{json.put(it.key,it.value)}
        prefs(context,true).edit().putString(STATE,json.toString()).commit()
    }.getOrDefault(false)

    @Synchronized fun clear(context:Context) {
        check(prefs(context,false).edit().remove(STATE).commit())
        check(prefs(context,true).edit().remove(STATE).commit())
    }
}
