package com.havananice.cloud

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.webkit.CookieManager
import okhttp3.Dns
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException
import java.net.InetAddress
import java.util.concurrent.TimeUnit

/** One Wi-Fi-bound transport policy for derived photos and selected originals.
 * Clients never follow redirects, persist credentials, or use cellular fallback. */
internal class NativeOfflineNetwork(context: Context) {
    private val app = context.applicationContext
    private val base by lazy {
        OkHttpClient.Builder()
            .followRedirects(false).followSslRedirects(false)
            .connectTimeout(15, TimeUnit.SECONDS).readTimeout(25, TimeUnit.SECONDS).build()
    }

    private fun validatedNetwork(): Network? {
        val cm = app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = cm.activeNetwork ?: return null
        return network.takeIf { cm.getNetworkCapabilities(it)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true }
    }

    fun connectionIdentity(): String? = validatedNetwork()?.toString()

    private fun wifiNetwork(): Network? {
        val cm = app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = cm.activeNetwork ?: return null
        val caps = cm.getNetworkCapabilities(network) ?: return null
        return network.takeIf { caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) }
    }

    fun onWifi(): Boolean = wifiNetwork() != null

    fun client(timeoutSeconds: Long, wifiOnly: Boolean = true): OkHttpClient {
        val network = (if (wifiOnly) wifiNetwork() else validatedNetwork()) ?: throw IOException("network_unavailable")
        return base.newBuilder().callTimeout(timeoutSeconds, TimeUnit.SECONDS)
            .proxy(java.net.Proxy.NO_PROXY).socketFactory(network.socketFactory)
            .dns(object : Dns {
                override fun lookup(hostname: String): List<InetAddress> = network.getAllByName(hostname).toList()
            }).build()
    }

    fun cookie(): String? = CookieManager.getInstance().getCookie(AppConfig.BASE_URL)
        ?.takeIf { it.isNotBlank() }

    /** Only the actual Cloud session cookie participates in the binding. */
    fun sessionCookie(): String? = cookie()?.split(';')?.map { it.trim() }
        ?.filter { it.startsWith("hn_cloud_session=") && it.substringAfter('=').isNotBlank() }
        ?.singleOrNull()

    fun request(url: String, cookie: String): Request.Builder {
        require(NativeUrlPolicy.isCloudOrigin(url))
        return Request.Builder().url(url).header("Cookie", cookie)
            .header("Cache-Control", "no-cache").header("Accept-Encoding", "identity")
    }
}
