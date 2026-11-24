package com.fetch.app.ai

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** Where a call ran. Mirrors web/src/ai/router.ts. */
enum class RanOn { ON_DEVICE, IN_CLOUD, UNKNOWN }

data class CallLog(
    val id: Int,
    val stage: String,
    val mode: String,
    val ranOn: RanOn,
    /** "sdk" = response.inferenceSource, "none" = no response. */
    val ranOnFrom: String,
    val latencyMs: Long,
    val ok: Boolean,
    val error: String?,
    val imageBytes: Int,
    /** Why the call ran where it did (from the hybrid policy), shown on the privacy receipt. */
    val reason: String? = null,
    val atMs: Long = System.currentTimeMillis(),
)

data class Summary(
    val onDevice: Int,
    val cloud: Int,
    val failed: Int,
    val avgOnDeviceMs: Long?,
    val avgCloudMs: Long?,
    val imageBytesToCloud: Long,
)

/** A timer for one call (Firebase Performance Monitoring in the app; nothing in unit tests). */
fun interface TraceSink {
    /** Called as the call starts; the returned function is called with the finished log. */
    fun begin(stage: String): (CallLog) -> Unit
}

/** The single wrapper every model call goes through. */
class Router(
    private val clock: () -> Long = { System.nanoTime() / 1_000_000 },
    private val traces: TraceSink? = null,
) {
    private val _logs = MutableStateFlow<List<CallLog>>(emptyList())
    val logs: StateFlow<List<CallLog>> = _logs.asStateFlow()
    private var nextId = 1

    /** [block] returns the result plus where it ran (from the SDK's inferenceSource), or null if unknown. */
    suspend fun <T> call(
        stage: String,
        mode: String,
        imageBytes: Int,
        reason: String? = null,
        block: suspend () -> Pair<T, RanOn?>,
    ): Pair<T?, CallLog> {
        val start = clock()
        // A sink must never break a model call.
        val endTrace = runCatching { traces?.begin(stage) }.getOrNull()
        var result: T? = null
        var ranOn: RanOn? = null
        var error: String? = null
        try {
            val (r, src) = block()
            result = r
            ranOn = src
        } catch (e: Exception) {
            error = e.message ?: e::class.simpleName
            // Out of cloud quota: the hybrid policy stops asking the cloud for a while.
            if (Policy.isQuotaError(error)) Policy.noteQuotaExhausted()
        }
        val log = CallLog(
            id = nextId++,
            stage = stage,
            mode = mode,
            ranOn = ranOn ?: RanOn.UNKNOWN,
            ranOnFrom = if (ranOn != null) "sdk" else "none",
            latencyMs = clock() - start,
            ok = error == null,
            error = error,
            imageBytes = imageBytes,
            reason = reason,
        )
        if (log.ok && log.ranOn == RanOn.ON_DEVICE) Policy.noteOnDeviceLatency(log.latencyMs)
        runCatching { endTrace?.invoke(log) }
        _logs.update { (listOf(log) + it).take(200) }
        return result to log
    }

    companion object {
        fun summarize(logs: List<CallLog>): Summary {
            val dev = logs.filter { it.ranOn == RanOn.ON_DEVICE }
            val cloud = logs.filter { it.ranOn == RanOn.IN_CLOUD }
            fun avg(xs: List<CallLog>) = if (xs.isEmpty()) null else xs.sumOf { it.latencyMs } / xs.size
            return Summary(
                onDevice = dev.size,
                cloud = cloud.size,
                failed = logs.count { !it.ok },
                avgOnDeviceMs = avg(dev),
                avgCloudMs = avg(cloud),
                imageBytesToCloud = cloud.sumOf { it.imageBytes.toLong() },
            )
        }
    }
}
