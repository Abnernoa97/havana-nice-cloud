package com.havananice.cloud

import android.content.Context
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient

/** Network source construction only; Activity retains cache ownership and release. */
@UnstableApi
internal object NativeVideoSources {
    /** Cloud streams are proxied by the Worker. No client redirect or external host is needed. */
    internal fun httpClient(): OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15_000, TimeUnit.MILLISECONDS)
        .readTimeout(45_000, TimeUnit.MILLISECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .addInterceptor { chain ->
            val request = chain.request()
            if (NativeUrlPolicy.mediaUrl(request.url.toString()) == null) {
                throw IOException("Origen de vídeo no autorizado.")
            }
            chain.proceed(request)
        }
        .build()

    fun network(context: Context, mediaCookie: String, onCacheOpened: (SimpleCache) -> Unit): DefaultMediaSourceFactory {
        val httpFactory = OkHttpDataSource.Factory(httpClient())
            .setUserAgent("HAVANA NICE CLOUD Android")
            .setDefaultRequestProperties(
                buildMap {
                    if (mediaCookie.isNotBlank()) put("Cookie", mediaCookie)
                    put("Accept-Encoding", "identity")
                },
            )

        VideoDiagnostics.mark(context, "video:cache_opening")
        val simpleCache = SimpleCache(
            File(context.cacheDir, "hn_video_cache"),
            LeastRecentlyUsedCacheEvictor(512L * 1024L * 1024L),
            StandaloneDatabaseProvider(context),
        )
        onCacheOpened(simpleCache)
        VideoDiagnostics.mark(context, "video:cache_ready")

        val cacheFactory = CacheDataSource.Factory()
            .setCache(simpleCache)
            .setUpstreamDataSourceFactory(httpFactory)
            .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)

        return DefaultMediaSourceFactory(cacheFactory)
    }
}
