package com.havananice.cloud

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

object VideoDiagnostics {
    private const val PREFS = "hn_video_diagnostics"
    private const val KEY_STAGE = "stage"
    private const val KEY_STAGE_DETAIL = "stage_detail"
    private const val KEY_STAGE_AT = "stage_at"
    private const val KEY_REPORT = "report"
    private const val KEY_REPORT_AT = "report_at"
    private const val KEY_LAST_EXIT_SEEN = "last_exit_seen"

    // Process-only, fixed categories, no device/media identifiers, disk or network.
    private data class FrameBucket(var count: Long = 0, val recent: ArrayDeque<Long> = ArrayDeque())
    private val frames = mutableMapOf<String, FrameBucket>()

    @Synchronized
    fun recordFrameTiming(provider: String, source: String, outcome: String, ms: Long) {
        if (provider !in listOf("google", "drime") || source !in listOf("network-route", "local") ||
            outcome !in listOf("first-frame", "audio-ready", "error", "aborted") || ms < 0) return
        val bucket = frames.getOrPut("$provider / $source / $outcome") { FrameBucket() }
        bucket.count++
        bucket.recent.addLast(ms.coerceAtMost(300_000L))
        if (bucket.recent.size > 128) bucket.recent.removeFirst()
    }

    @Synchronized
    fun playbackMetrics(): String = frames.toSortedMap().entries.joinToString("\n") { (category, bucket) ->
        val values = bucket.recent.sorted()
        fun percentile(p: Double): Long = values[(kotlin.math.ceil(values.size * p).toInt() - 1).coerceAtLeast(0)]
        "$category: ${bucket.count} observaciones; n=${values.size}; P50 ${percentile(0.5)} ms; P95 ${percentile(0.95)} ms; max ${values.last()} ms"
    }

    @Volatile
    private var installed = false

    fun install(context: Context) {
        if (installed) return

        synchronized(this) {
            if (installed) return

            val appContext = context.applicationContext
            val previous = Thread.getDefaultUncaughtExceptionHandler()

            Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
                runCatching {
                    recordThrowable(
                        appContext,
                        phase = "uncaught_exception:${thread.name}",
                        throwable = throwable,
                    )
                }

                if (previous != null) {
                    previous.uncaughtException(thread, throwable)
                } else {
                    android.os.Process.killProcess(android.os.Process.myPid())
                    kotlin.system.exitProcess(10)
                }
            }

            installed = true
        }
    }

    fun mark(context: Context, stage: String, detail: String = "") {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_STAGE, stage)
            .putString(KEY_STAGE_DETAIL, detail.take(1000))
            .putLong(KEY_STAGE_AT, System.currentTimeMillis())
            .commit()
    }

    fun recordThrowable(context: Context, phase: String, throwable: Throwable) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val stage = prefs.getString(KEY_STAGE, "unknown").orEmpty()
        val detail = prefs.getString(KEY_STAGE_DETAIL, "").orEmpty()
        val stageAt = prefs.getLong(KEY_STAGE_AT, 0L)

        val report = buildString {
            appendLine("HAVANA NICE CLOUD — VIDEO DIAGNOSTIC")
            appendLine("APP: ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
            appendLine("DEVICE: ${Build.MANUFACTURER} ${Build.MODEL}")
            appendLine("ANDROID: ${Build.VERSION.RELEASE} / SDK ${Build.VERSION.SDK_INT}")
            appendLine("TIME: ${formatTime(System.currentTimeMillis())}")
            appendLine("PHASE: $phase")
            appendLine("LAST_STAGE: $stage")
            if (detail.isNotBlank()) appendLine("STAGE_DETAIL: $detail")
            if (stageAt > 0L) appendLine("STAGE_TIME: ${formatTime(stageAt)}")
            appendLine("EXCEPTION: ${throwable.javaClass.name}")
            throwable.message?.takeIf { it.isNotBlank() }?.let {
                appendLine("MESSAGE: ${it.take(1500)}")
            }
            appendLine("STACK:")
            append(throwable.stackTraceToString().take(12000))
        }

        saveReport(context, report)
    }

    fun recordPlayerError(context: Context, throwable: Throwable) {
        recordThrowable(context, "media3_player_error", throwable)
    }

    fun capturePreviousProcessExit(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return

        runCatching {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val lastStage = prefs.getString(KEY_STAGE, "").orEmpty()
            val lastDetail = prefs.getString(KEY_STAGE_DETAIL, "").orEmpty()
            val lastStageAt = prefs.getLong(KEY_STAGE_AT, 0L)
            val lastSeen = prefs.getLong(KEY_LAST_EXIT_SEEN, 0L)

            if (!lastStage.startsWith("video:") || lastStageAt <= 0L) return

            val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val exits = manager.getHistoricalProcessExitReasons(context.packageName, 0, 8)

            val exit = exits.firstOrNull { info ->
                info.timestamp > lastSeen &&
                    info.timestamp >= lastStageAt - 15_000L &&
                    info.timestamp <= lastStageAt + 10L * 60L * 1000L &&
                    isDiagnosticReason(info.reason)
            } ?: return

            val report = buildString {
                appendLine("HAVANA NICE CLOUD — ANDROID PROCESS EXIT")
                appendLine("APP: ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
                appendLine("DEVICE: ${Build.MANUFACTURER} ${Build.MODEL}")
                appendLine("ANDROID: ${Build.VERSION.RELEASE} / SDK ${Build.VERSION.SDK_INT}")
                appendLine("EXIT_TIME: ${formatTime(exit.timestamp)}")
                appendLine("EXIT_REASON: ${reasonName(exit.reason)} (${exit.reason})")
                appendLine("STATUS: ${exit.status}")
                appendLine("IMPORTANCE: ${exit.importance}")
                appendLine("PSS_KB: ${exit.pss}")
                appendLine("RSS_KB: ${exit.rss}")
                exit.description?.takeIf { it.isNotBlank() }?.let {
                    appendLine("DESCRIPTION: ${it.take(1800)}")
                }
                appendLine("LAST_VIDEO_STAGE: $lastStage")
                if (lastDetail.isNotBlank()) appendLine("STAGE_DETAIL: $lastDetail")
                appendLine("STAGE_TIME: ${formatTime(lastStageAt)}")
            }

            val existingReport = prefs.getString(KEY_REPORT, "").orEmpty()
            val existingReportAt = prefs.getLong(KEY_REPORT_AT, 0L)

            if (
                existingReport.isNotBlank() &&
                existingReportAt >= lastStageAt - 15_000L &&
                existingReportAt <= exit.timestamp + 60_000L
            ) {
                saveReport(
                    context,
                    existingReport.trimEnd() + "\n\n--- ANDROID PROCESS EXIT ---\n" + report,
                )
            } else {
                saveReport(context, report)
            }

            prefs.edit().putLong(KEY_LAST_EXIT_SEEN, exit.timestamp).commit()
        }
    }

    fun getReport(context: Context): String {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_REPORT, "")
            .orEmpty()
    }

    fun clearReport(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_REPORT)
            .remove(KEY_REPORT_AT)
            .commit()
    }

    private fun saveReport(context: Context, report: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_REPORT, report.take(16000))
            .putLong(KEY_REPORT_AT, System.currentTimeMillis())
            .commit()
    }

    private fun isDiagnosticReason(reason: Int): Boolean {
        return reason == ApplicationExitInfo.REASON_CRASH ||
            reason == ApplicationExitInfo.REASON_CRASH_NATIVE ||
            reason == ApplicationExitInfo.REASON_ANR ||
            reason == ApplicationExitInfo.REASON_LOW_MEMORY ||
            reason == ApplicationExitInfo.REASON_INITIALIZATION_FAILURE ||
            reason == ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE
    }

    private fun reasonName(reason: Int): String {
        return when (reason) {
            ApplicationExitInfo.REASON_CRASH -> "CRASH"
            ApplicationExitInfo.REASON_CRASH_NATIVE -> "CRASH_NATIVE"
            ApplicationExitInfo.REASON_ANR -> "ANR"
            ApplicationExitInfo.REASON_LOW_MEMORY -> "LOW_MEMORY"
            ApplicationExitInfo.REASON_INITIALIZATION_FAILURE -> "INITIALIZATION_FAILURE"
            ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "EXCESSIVE_RESOURCE_USAGE"
            else -> "OTHER"
        }
    }

    private fun formatTime(timestamp: Long): String {
        val formatter = SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS XXX", Locale.US)
        formatter.timeZone = TimeZone.getDefault()
        return formatter.format(Date(timestamp))
    }
}
