package com.havananice.cloud

import android.content.Context
import okhttp3.Dns
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.json.JSONObject
import java.io.IOException
import java.net.InetAddress
import java.util.concurrent.CopyOnWriteArrayList

/** Only in the disconnected .snlab archive. An interceptor returns synthetic
 * bodies without DNS, sockets, secrets, provider calls or network permission.
 * All production planners, sessions, controller, transfer and storage code
 * remain unchanged (apart from the lab activation flag and reserved origin). */
internal object NativePhotoLabNetwork {
    const val token="d1.4102444800.01234567-89ab-4def-8123-0123456789ab.lab-only"
    private val session="hn_cloud_session=v1.4102444800."+"a".repeat(43)
    private val nativeSession="hn_cloud_session=v1.4102444800."+"b".repeat(43)
    private const val googleProof="%5B%22g-lab%22%2C%22google%3Alab%22%2C%22gremote%22%2C%22r2%22%5D"
    @Volatile var enabled=false
    // Only for legacy WebView/Media3 fixture hosts. Select the online UI
    // route without enabling transport, network cookies, Wi-Fi or DNS.
    @Volatile var routeOnlyOnline=false
    @Volatile var offlineSession=false
    @Volatile var changedSession=false
    @Volatile var connectionTag="snlab-connection"
    @Volatile var originalRows:Map<String,JSONObject> = emptyMap()
    @Volatile var originalStatus=200
    @Volatile var nativeVideoMode=false
    @Volatile var nativeVideoManifest:JSONObject?=null
    @Volatile var nativeVideoBytes=ByteArray(0)
    @Volatile var protocol=false
    @Volatile var googleLimited=false
    @Volatile var jpeg=ByteArray(0)
    @Volatile var display=ByteArray(0)
    @Volatile var displayStatus=200
    @Volatile var forbidCookie=false
    @Volatile var loginStatus=200
    @Volatile var catalogStatus=200
    @Volatile var catalogTag=""
    @Volatile var catalogExpectedTag:String?=null
    @Volatile var catalogBody=ByteArray(0)
    @Volatile var catalogChangeConnection=false
    @Volatile var catalogArrived:java.util.concurrent.CountDownLatch?=null
    @Volatile var catalogRelease:java.util.concurrent.CountDownLatch?=null
    val calls=CopyOnWriteArrayList<String>()

    fun cookie():String? {
        check(!forbidCookie){"WebView cookie must not be read"}
        return (if(changedSession)session.replace("a".repeat(43),"c".repeat(43)) else session)
        .takeIf{enabled||offlineSession}
    }
    fun respond(req:Request):Response {
        check(enabled && req.url.host=="native-photo-lab.invalid" && req.url.isHttps)
        val path=req.url.encodedPath
        val response=Response.Builder().request(req).protocol(Protocol.HTTP_1_1).message("lab")
        if(path=="/api/auth/login"){
            calls.add("login")
            check(req.method=="POST"&&req.header("Cookie")==null&&req.header("Cache-Control")=="no-store")
            val buffer=Buffer()
            checkNotNull(req.body).writeTo(buffer)
            check(JSONObject(buffer.readUtf8()).getString("password")=="lab-password")
            val json=if(loginStatus==200)JSONObject().put("ok",true).put("deviceToken",token)
                else JSONObject().put("error","lab_rejection")
            return response.code(loginStatus).body(json.toString().toResponseBody("application/json".toMediaType())).build()
        }
        if(path=="/api/auth/device") {
            calls.add("auth")
            check(req.method=="POST" && req.header("x-hn-native-photo-queue")=="v1")
            val buffer=Buffer()
            checkNotNull(req.body).writeTo(buffer)
            check(JSONObject(buffer.readUtf8()).getString("token")==token)
            response.code(200).header("Set-Cookie",nativeSession+"; Secure; HttpOnly")
            if(protocol)response.header("x-hn-native-photo-queue","v1")
            return response.body("{}".toResponseBody("application/json".toMediaType())).build()
        }
        if(path=="/api/bootstrap"){
            check(protocol&&req.method=="GET"&&req.header("Cookie")==nativeSession&&
                req.header("Accept-Encoding")=="identity"&&req.header("If-None-Match")==catalogExpectedTag)
            check(req.header("x-hn-catalog-delta")==null)
            calls.add("bootstrap")
            catalogArrived?.countDown()
            catalogRelease?.let{check(it.await(15,java.util.concurrent.TimeUnit.SECONDS))}
            if(catalogChangeConnection)connectionTag="snlab-replaced-connection"
            return response.code(catalogStatus).header("ETag",catalogTag)
                .body((if(catalogStatus==304)ByteArray(0) else catalogBody).toResponseBody("application/json".toMediaType())).build()
        }
        if(path=="/api/catalog/item"){
            check(req.method=="GET"&&req.header("Cookie")== (if(nativeVideoMode)nativeSession else cookie()))
            check(req.header("Accept-Encoding")=="identity")
            val key=checkNotNull(req.url.queryParameter("key"))
            val kind=req.url.queryParameter("kind")
            check(kind=="video"||kind=="audio")
            calls.add("original/$kind/$key")
            if(originalStatus!=200)return response.code(originalStatus).body(ByteArray(0).toResponseBody()).build()
            val item=originalRows[key]
            return response.code(200).body(JSONObject().put("item",item?:JSONObject.NULL).toString()
                .toResponseBody("application/json".toMediaType())).build()
        }
        if(path.startsWith("/api/opfs/video/")){
            check(nativeVideoMode&&protocol&&req.method=="GET"&&req.header("Cookie")==nativeSession&&
                req.header("Accept-Encoding")=="identity")
            val manifest=checkNotNull(nativeVideoManifest)
            val key=manifest.getString("sourceKey")
            return when(path){
                "/api/opfs/video/list"->{
                    calls.add("video/list")
                    response.code(200).body(JSONObject().put("videos",org.json.JSONArray().put(manifest))
                        .toString().toResponseBody("application/json".toMediaType())).build()
                }
                "/api/opfs/video/$key/manifest"->{
                    calls.add("video/manifest")
                    response.code(200).body(manifest.toString().toResponseBody("application/json".toMediaType())).build()
                }
                "/api/opfs/video/$key/content"->{
                    calls.add("video/content")
                    check(req.header("x-hn-native-copy")=="1"&&
                        req.header("x-hn-compressed-sha256")==manifest.getString("compressedSha256"))
                    response.code(200).header("Content-Type","video/webm")
                        .body(nativeVideoBytes.toResponseBody("video/webm".toMediaType())).build()
                }
                else->error("unexpected native video route")
            }
        }
        check(protocol && req.method=="GET" && req.header("Cookie")==nativeSession &&
            req.header("x-hn-offline-sync")=="1" && req.header("Accept-Encoding")=="identity")
        val parts=req.url.pathSegments
        check(parts.size==4 && parts[0]=="api" && parts[1]=="media")
        val key=parts[2];val kind=parts[3]
        check(kind=="thumbnail"||kind=="preview"||kind=="display")
        calls.add("$key/$kind")
        if(key.matches(Regex("g-missing-([0-9]|1[0-2])"))){
            check(kind!="display"&&req.header("x-hn-native-photo")=="1")
            return response.code(404).body(ByteArray(0).toResponseBody()).build()
        }
        when(key){
            "drime:3" -> {
                check(req.url.queryParameter("drimeId")=="3"&&req.url.queryParameter("drimeHash")=="original_3"&&req.url.queryParameter("drimeSize")=="1000")
                if(req.header("x-hn-drime-native-grid")=="1"){
                    check(kind=="thumbnail"&&req.header("x-hn-drime-snapshot")==null)
                    return response.code(200).header("Content-Type","image/jpeg")
                        .header("x-hn-drime-native-grid","%5B%223%22%2C%22original_3%22%2C1000%5D")
                        .header("x-hn-thumbnail-cache","DRIME").body(jpeg.toResponseBody("image/jpeg".toMediaType())).build()
                }
                check(!req.header("x-hn-drime-snapshot").isNullOrEmpty())
                return response.code(404).body(ByteArray(0).toResponseBody()).build()
            }
            "drime:1" -> {
                check(req.url.queryParameter("drimeId")=="1" && req.url.queryParameter("drimeHash")=="original_1")
                check(req.url.queryParameter("drimeSize")=="1000" && !req.header("x-hn-drime-snapshot").isNullOrEmpty())
                check(req.header("x-hn-native-photo")==null)
                if(kind=="display"){
                    check(!display.isEmpty()&&req.header("x-hn-drime-snapshot")!!.contains("%22display%22"))
                    if(displayStatus!=200)return response.code(displayStatus).body(ByteArray(0).toResponseBody()).build()
                    return response.code(200).header("Content-Type","image/jpeg")
                        .body(display.toResponseBody("image/jpeg".toMediaType())).build()
                }
            }
            "g-lab","g-next" -> {
                check(kind!="display")
                check(req.url.queryParameter("v")=="r2" && req.header("x-hn-native-photo")=="1")
                check(req.header("x-hn-drime-snapshot")==null)
                if(googleLimited)return response.code(429).body(ByteArray(0).toResponseBody()).build()
                response.header(if(kind=="thumbnail")"x-hn-google-thumb" else "x-hn-google-preview",if(key=="g-next")googleProof.replace("g-lab","g-next").replace("gremote","gnext") else googleProof)
            }
            else -> error("unexpected lab media")
        }
        check(jpeg.isNotEmpty())
        return response.code(200).header("Content-Type","image/jpeg")
            .body(jpeg.toResponseBody("image/jpeg".toMediaType())).build()
    }
}

/** Exact boundary substituted in the isolated archive, not in the repository
 * production source. No fallback real transport can execute. */
internal class NativeOfflineNetwork(context:Context) {
    init { check(context.applicationContext.packageName=="com.havananice.cloud.snlab") }
    fun connectionIdentity():String?=NativePhotoLabNetwork.connectionTag.takeIf{NativePhotoLabNetwork.enabled||NativePhotoLabNetwork.routeOnlyOnline}
    fun onWifi()=NativePhotoLabNetwork.enabled
    fun cookie()=NativePhotoLabNetwork.cookie()
    fun sessionCookie()=cookie()
    fun client(timeoutSeconds:Long,wifiOnly:Boolean=true):OkHttpClient {
        check(timeoutSeconds>0 && (!wifiOnly||onWifi()) && NativePhotoLabNetwork.enabled)
        return OkHttpClient.Builder().dns(object : Dns {
            override fun lookup(hostname:String):List<InetAddress> = throw IOException("lab DNS forbidden")
        }).addInterceptor { chain->NativePhotoLabNetwork.respond(chain.request()) }.build()
    }
    fun request(url:String,cookie:String):Request.Builder {
        check(NativeUrlPolicy.isCloudOrigin(url))
        return Request.Builder().url(url).header("Cookie",cookie)
            .header("Cache-Control","no-cache").header("Accept-Encoding","identity")
    }
}

