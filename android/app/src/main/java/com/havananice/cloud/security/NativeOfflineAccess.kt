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
    fun authorize(context:Context,catalog:NativePhotoStore.PhotoCatalog):Grant {
        val grant=Grant(catalog.etag,catalog.sha,checkNotNull(currentBinding(context)))
        check(prefs(context).edit().putString("grant",JSONObject().put("etag",grant.etag)
            .put("sha",grant.sha).put("binding",grant.binding).toString()).commit())
        return grant
    }
    fun revoke(context:Context) {
        check(prefs(context).edit().putString("grant","").commit())
    }
}
