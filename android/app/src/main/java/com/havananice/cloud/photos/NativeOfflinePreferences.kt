package com.havananice.cloud

import android.content.Context
import org.json.JSONObject
import java.time.Instant

/** Private, atomic preferences. Deliberately independent of the photo DB schema. */
internal object NativeOfflinePreferences {
    data class State(val enabled: Boolean, val autoWifi: Boolean, val maxBytes: Long, val lastSyncedAt: String?) {
        init {
            require(NativePhotoFiles.validQuota(maxBytes))
            if (lastSyncedAt != null) Instant.parse(lastSyncedAt)
        }
        fun json() = JSONObject().put("enabled", enabled).put("autoWifi", autoWifi)
            .put("maxBytes", maxBytes).put("lastSyncedAt", lastSyncedAt ?: JSONObject.NULL)
        fun afterClear(release: Boolean) = if (release) copy(lastSyncedAt = null)
            else State(false, false, NativePhotoFiles.DEFAULT_QUOTA_BYTES, null)
    }
    private fun prefs(context: Context) = context.getSharedPreferences("hn_native_offline_preferences_v1", Context.MODE_PRIVATE)
    fun decode(json: JSONObject): State {
        val quota = json.get("maxBytes")
        require(quota is Int || quota is Long)
        val stamp = json.get("lastSyncedAt")
        require(stamp == JSONObject.NULL || stamp is String)
        return State(json.get("enabled") as Boolean, json.get("autoWifi") as Boolean,
            (quota as Number).toLong(), stamp as? String)
    }
    fun read(context: Context): State? = prefs(context).getString("state", null)?.let { decode(JSONObject(it)) }
    private fun commit(context: Context, state: State): State {
        check(prefs(context).edit().putString("state", state.json().toString()).commit())
        return state
    }
    @Synchronized
    fun initialize(context: Context, legacy: State?, fallback: () -> State): State =
        read(context) ?: commit(context, legacy ?: fallback())
    @Synchronized
    fun write(context: Context, state: State): State {
        check(read(context) != null)
        return commit(context, state)
    }
    @Synchronized
    fun markPhotoComplete(context:Context,current:()->Boolean):Boolean {
        val state=read(context)?:return false
        if(!state.enabled||!current())return false
        commit(context,state.copy(lastSyncedAt=Instant.now().toString()))
        return true
    }
    @Synchronized
    fun onClear(context: Context, release: Boolean) {
        if (release) read(context)?.let { commit(context, it.afterClear(true)) }
        else commit(context, State(false, false, NativePhotoFiles.DEFAULT_QUOTA_BYTES, null))
    }
}
