package com.fetch.app.ai

import com.google.firebase.Firebase
import com.google.firebase.perf.performance

/**
 * Firebase Performance Monitoring: one custom code trace per AI call (`ai_<stage>`), mirroring
 * web/src/ai/perf.ts — where it actually ran, whether the SDK fell back, the result, and Gemini Nano's
 * status on this phone. Numbers and categories only: no prompts, images, words or user ids.
 */
object PerfTraces {
    fun fallbackOf(mode: String, ranOn: RanOn): String = when {
        mode == "prefer_on_device" && ranOn == RanOn.IN_CLOUD -> "to_cloud"
        mode == "prefer_in_cloud" && ranOn == RanOn.ON_DEVICE -> "to_device"
        else -> "none"
    }

    fun resultOf(log: CallLog): String = when {
        log.ok -> "ok"
        Policy.isQuotaError(log.error) -> "quota"
        Regex("""app.?check|attestation|403""", RegexOption.IGNORE_CASE).containsMatchIn(log.error ?: "") -> "app_check"
        else -> "error"
    }

    /** The five attributes of a finished call (same names and values as the web app). */
    fun attributes(log: CallLog, nano: String): Map<String, String> = mapOf(
        "mode" to log.mode,
        "ran_on" to when (log.ranOn) { RanOn.ON_DEVICE -> "on_device"; RanOn.IN_CLOUD -> "in_cloud"; RanOn.UNKNOWN -> "unknown" },
        "result" to resultOf(log),
        "fallback" to fallbackOf(log.mode, log.ranOn),
        "nano" to nano,
    )

    fun traceName(stage: String) = "ai_$stage".replace(Regex("[^A-Za-z0-9_]"), "_").take(100)

    val sink = TraceSink { stage ->
        val trace = Firebase.performance.newTrace(traceName(stage)).also { it.start() }
        val end: (CallLog) -> Unit = { log ->
            attributes(log, Live.device.id).forEach { (k, v) -> trace.putAttribute(k, v) }
            trace.putMetric("image_kb", (log.imageBytes / 1024).toLong())
            trace.stop()
        }
        end
    }
}
