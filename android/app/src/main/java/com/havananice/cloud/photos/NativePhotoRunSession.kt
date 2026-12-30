package com.havananice.cloud

import android.content.Context
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

/** Native, run-scoped session. The device credential is exchanged on the
 * existing Cloud auth route once, not passed to media routes. Do not persist
 * the returned cookie, install it in WebView, or return it through the bridge. */
internal class NativePhotoRunSession private constructor(
    val cookie:String, private val grant:NativeOfflineAccess.Grant,
    private val connection:String, private val expires:Long,private val device:Companion.DeviceSession,
    private val nativeProof:NativeOfflineAccess.ReaderProof?=null
) {
    fun isCurrent(app:Context, catalog:NativePhotoStore.PhotoCatalog, network:NativeOfflineNetwork):Boolean =
        expires > System.currentTimeMillis()/1000 &&
            network.connectionIdentity()==connection && device.current(app,network) &&
            (if(nativeProof!=null) NativeOfflineAccess.nativeReaderProof(app)==nativeProof
             else NativeOfflineAccess.read(app)==grant) && grant.allows(catalog,grant.binding)

    companion object {
        private const val COOKIE="hn_cloud_session"
        private const val PROTOCOL_HEADER="x-hn-native-photo-queue"
        private const val PROTOCOL="v1"
        internal fun acceptsProtocol(headers:List<String>):Boolean=headers.singleOrNull()==PROTOCOL
        private val tokenPattern=Regex("v1\\.([0-9]{1,12})\\.[A-Za-z0-9_-]{43}")
        /** Only the known server-issued session header; no ambiguous cookies,
         * malformed values, injection, or expiry. No client-side signature
         * claim: the Cloud verifies the signature on subsequent requests. */
        internal fun parseCookie(headers:List<String>,now:Long):Pair<String,Long>? {
            val matching=headers.map{it.substringBefore(';').trim()}
                .filter{it.substringBefore('=').trim()==COOKIE}
            val value=matching.singleOrNull()?.substringAfter('=',"")?:return null
            val expiry=tokenPattern.matchEntire(value)?.groupValues?.get(1)?.toLongOrNull()?:return null
            if(expiry<=now)return null
            return "$COOKIE=$value" to expiry
        }

        /** A short-lived process-only session obtained from the device token.
         * Never use a WebView cookie or expose this object through a bridge. */
        internal class DeviceSession internal constructor(internal val cookie:String,
            private val connection:String,private val expires:Long,private val witness:String) {
            internal fun current(app:Context,network:NativeOfflineNetwork):Boolean =
                expires>System.currentTimeMillis()/1000&&network.connectionIdentity()==connection&&
                    NativeDeviceCredential.recordWitness(app)==witness
        }

        internal fun authenticateDevice(app:Context,network:NativeOfflineNetwork,wifiOnly:Boolean,
            cancellation:NativePhotoCancellation,current:()->Boolean):DeviceSession? {
            val connection=network.connectionIdentity()?:return null
            val witness=NativeDeviceCredential.recordWitness(app)?:return null
            fun admitted()=cancellation.running()&&current()&&network.connectionIdentity()==connection&&
                NativeDeviceCredential.recordWitness(app)==witness&&(!wifiOnly||network.onWifi())
            if(!admitted())return null
            val token=NativeDeviceCredential.read(app).token?:return null
            if(!admitted())return null
            val url=AppConfig.BASE_URL+"/api/auth/device"
            check(NativeUrlPolicy.isCloudOrigin(url))
            val body=JSONObject().put("token",token).toString().toRequestBody("application/json".toMediaType())
            val request=Request.Builder().url(url).header("Cache-Control","no-store")
                .header("Accept-Encoding","identity").header(PROTOCOL_HEADER,PROTOCOL).post(body).build()
            val call=network.client(25,wifiOnly).newCall(request)
            if(!cancellation.attach(call))return null
            try {
                return call.execute().use { response ->
                    if(response.code!=200||!admitted())return@use null
                    if(!acceptsProtocol(response.headers(PROTOCOL_HEADER)))return@use null
                    val parsed=parseCookie(response.headers("Set-Cookie"),System.currentTimeMillis()/1000)
                        ?:return@use null
                    DeviceSession(parsed.first,connection,parsed.second,witness).takeIf{admitted()}
                }
            } finally { cancellation.detach(call) }
        }

        /** The exclusive native catalog refresh already authenticated once.
         * Adopt that exact session and proof without reading the browser. */
        fun fromDevice(app:Context,catalog:NativePhotoStore.PhotoCatalog,
                       proof:NativeOfflineAccess.ReaderProof,network:NativeOfflineNetwork,
                       session:DeviceSession,wifiOnly:Boolean):NativePhotoRunSession? {
            val connection=network.connectionIdentity()?:return null
            if(!proof.deviceOwned||NativeOfflineAccess.nativeReaderProof(app)!=proof||
                !proof.grant.allows(catalog,null)||!session.current(app,network)||
                (wifiOnly&&!network.onWifi()))return null
            val parsed=parseCookie(listOf(session.cookie),System.currentTimeMillis()/1000)?:return null
            return NativePhotoRunSession(session.cookie,proof.grant,connection,parsed.second,session,proof)
        }

        fun open(app:Context,catalog:NativePhotoStore.PhotoCatalog,grant:NativeOfflineAccess.Grant,
                 network:NativeOfflineNetwork,wifiOnly:Boolean,cancellation:NativePhotoCancellation,
                 current:()->Boolean):NativePhotoRunSession? {
            val connection=network.connectionIdentity()?:return null
            fun admitted()=cancellation.running()&&current()&&network.connectionIdentity()==connection&&
                (!wifiOnly||network.onWifi())&&NativeOfflineAccess.read(app)==grant&&grant.allows(catalog,grant.binding)
            if(!admitted())return null
            val session=authenticateDevice(app,network,wifiOnly,cancellation,::admitted)?:return null
            if(!admitted()||!session.current(app,network))return null
            val parsed=parseCookie(listOf(session.cookie),System.currentTimeMillis()/1000)?:return null
            return NativePhotoRunSession(parsed.first,grant,connection,parsed.second,session)
        }
    }
}

