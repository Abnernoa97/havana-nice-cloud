package com.havananice.cloud

import android.content.Context
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import java.io.File

/** Network source construction only; Activity retains cache ownership and release. */
@UnstableApi
internal object NativeVideoSources {
    fun network(context: Context, mediaCookie: String, onCacheOpened: (SimpleCache) -> Unit): DefaultMediaSourceFactory {
        val httpFactory = DefaultHttpDataSource.Factory()
            .setUserAgent("HAVANA NICE CLOUD Android")
            .setConnectTimeoutMs(15_000)
            .setReadTimeoutMs(45_000)
            .setAllowCrossProtocolRedirects(true)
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
