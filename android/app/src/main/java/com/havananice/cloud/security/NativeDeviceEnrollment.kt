package com.havananice.cloud

import android.content.Context
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.ByteArrayOutputStream

/** Explicit first Android enrollment. Uses the deployed password route
 * and then the existing native device/bootstrap protocol. No WebView or
 * browser cookie, no password persistence, no automatic credential rotation.
 * A temporarily unavailable catalog leaves the encrypted credential available
 * for a later password-free recovery. Local access requires an exact proof. */
internal object NativeDeviceEnrollment {
    enum class Outcome { READY, NEED_PASSWORD, REJECTED, RATE_LIMITED, OFFLINE, DISABLED, BUSY, RETRY }
    private const val MAX_LOGIN_RESPONSE=4096

    /** Ownership of the supplied password array transfers to this method. */
    fun enroll(context:Context,password:CharArray,stop:NativePhotoCancellation,
               current:()->Boolean):Outcome=try{
        run(context,password,stop,current)
    }finally{password.fill('\u0000')}

    fun recover(context:Context,stop:NativePhotoCancellation,current:()->Boolean):Outcome=
        run(context,null,stop,current)

    private fun run(context:Context,password:CharArray?,stop:NativePhotoCancellation,
                    current:()->Boolean):Outcome=runCatching {
        val app=context.applicationContext
        if(!NativePhotoQueueFeature.ENABLED||!current()||!stop.running())return Outcome.RETRY
        val prefs=NativeOfflinePreferences.read(app)
        if(prefs?.enabled==false)return Outcome.DISABLED
        if(prefs?.enabled==true&&NativeOfflineAccess.nativeReaderProof(app)!=null)return Outcome.READY
        val network=NativeOfflineNetwork(app)
        val connection=network.connectionIdentity()?:return Outcome.OFFLINE
        if(!NativePhotoQueueController.beginExternalCatalog(stop))return Outcome.BUSY
        try{
            val epoch=NativeOfflineAccess.admissionEpoch(app)
            fun admitted()=current()&&stop.running()&&network.connectionIdentity()==connection&&
                NativeOfflineAccess.admissionEpoch(app)==epoch&&NativeOfflinePreferences.read(app)?.enabled!=false
            if(!admitted())return Outcome.RETRY
            val revision=NativeDeviceCredential.revision(app)
            val existing=NativeDeviceCredential.read(app).token
            if(existing==null){
                if(password==null||password.isEmpty())return Outcome.NEED_PASSWORD
                if(password.size>1024)return Outcome.REJECTED
                val url=AppConfig.BASE_URL+"/api/auth/login"
                check(NativeUrlPolicy.isCloudOrigin(url))
                val request=Request.Builder().url(url).header("Cache-Control","no-store")
                    .header("Accept-Encoding","identity")
                    .post(JSONObject().put("password",String(password)).toString()
                        .toRequestBody("application/json".toMediaType())).build()
                val call=network.client(25,false).newCall(request)
                if(!stop.attach(call))return Outcome.RETRY
                val token=try{
                    call.execute().use{response->
                        if(!admitted())return Outcome.RETRY
                        when(response.code){
                            401,403->return Outcome.REJECTED
                            429->return Outcome.RATE_LIMITED
                            200->Unit
                            else->return Outcome.RETRY
                        }
                        val body=response.body?:return Outcome.RETRY
                        if(body.contentType()?.let{it.type=="application"&&it.subtype=="json"}!=true||
                            body.contentLength()>MAX_LOGIN_RESPONSE)return Outcome.RETRY
                        val bytes=ByteArrayOutputStream()
                        body.byteStream().use{stream->
                            val buffer=ByteArray(1024)
                            while(true){
                                if(!admitted())return Outcome.RETRY
                                val n=stream.read(buffer)
                                if(n<0)break
                                if(n==0||bytes.size()+n>MAX_LOGIN_RESPONSE)return Outcome.RETRY
                                bytes.write(buffer,0,n)
                            }
                        }
                        val json=JSONObject(bytes.toString("UTF-8"))
                        if(json.opt("ok")!=true)return Outcome.RETRY
                        json.optString("deviceToken").takeIf(NativeDeviceCredential::valid)?:return Outcome.RETRY
                    }
                }finally{stop.detach(call)}
                if(!NativeDeviceCredential.installFirst(app,token,revision,::admitted))return Outcome.RETRY
            }
            // Existing disabled settings are never overwritten. Fresh opt-in
            // is initialized only via explicit native enrollment/recovery.
            if(!admitted())return Outcome.RETRY
            val witness=NativeDeviceCredential.recordWitness(app)?:return Outcome.RETRY
            val enabled=NativeOfflinePreferences.initialize(app,null){
                NativeOfflinePreferences.State(true,false,NativePhotoStore.get(app).photoUsage().quota,null)
            }.enabled
            if(!enabled)return Outcome.DISABLED
            NativeCatalogBootstrap.refreshForQueue(app,false,stop){
                admitted()&&NativeDeviceCredential.recordWitness(app)==witness
            }?:return Outcome.RETRY
            if(NativeOfflineAccess.nativeReaderProof(app)?.credentialWitness==witness&&current())
                Outcome.READY else Outcome.RETRY
        }finally{NativePhotoQueueController.endExternalCatalog(stop)}
    }.getOrDefault(Outcome.RETRY)
}
