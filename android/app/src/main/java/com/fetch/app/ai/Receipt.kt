package com.fetch.app.ai

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * "What left your device" — the Kotlin port of web/src/ai/receipt.ts. Built only from the router log
 * (real calls). The comparison with a cloud-only design is an estimate from published prices
 * (shared/pricing.json, the same file the web app and eval/session-cost.mjs read).
 */
@Serializable
data class Pricing(
    val url: String,
    val retrieved: String,
    val flashLiteInPerM: Double,
    val flashLiteOutPerM: Double,
    val imageTokens: Int,
    val checkPromptTokens: Int,
    val checkOutputTokens: Int,
    val frameBytesMeasured: Int,
) {
    val perCheckUsd get() = ((imageTokens + checkPromptTokens) * flashLiteInPerM + checkOutputTokens * flashLiteOutPerM) / 1e6

    companion object {
        private val json = Json { ignoreUnknownKeys = true }
        fun parse(text: String): Pricing = json.decodeFromString(serializer(), text)
    }
}

data class ReceiptLine(val stage: String, val onDevice: Int, val cloud: Int, val failed: Int, val reasons: List<String>)

data class Receipt(
    val lines: List<ReceiptLine>,
    val cameraBytesToCloud: Long,
    val cameraChecksOnDevice: Int,
    val cloudOnlyFrames: Int,
    val cloudOnlyBytes: Long,
    val cloudOnlyUsd: Double,
    val usdThisSession: Double,
)

val STAGE_LABEL = mapOf(
    "frame_check" to "Watching you (frame checks)",
    "tie_break" to "Double-checks",
    "speak_check" to "Speaking checks",
    "debrief" to "Coach's debrief",
    "speak_back" to "Saying what you did",
    "transcribe" to "Your voice, transcribed by Gemini",
    "name_object" to "Naming objects",
)

private val CAMERA = setOf("frame_check", "tie_break", "name_object")

fun buildReceipt(logs: List<CallLog>, sinceMs: Long, seconds: Int, checkIntervalMs: Long, pricing: Pricing): Receipt {
    val mine = logs.filter { it.atMs >= sinceMs }
    val lines = mine.groupBy { it.stage }.map { (stage, ls) ->
        ReceiptLine(
            stage,
            onDevice = ls.count { it.ok && it.ranOn == RanOn.ON_DEVICE },
            cloud = ls.count { it.ok && it.ranOn == RanOn.IN_CLOUD },
            failed = ls.count { !it.ok },
            reasons = ls.filter { it.ok && it.ranOn == RanOn.IN_CLOUD }.mapNotNull { it.reason }.distinct(),
        )
    }.sortedByDescending { it.onDevice + it.cloud }
    val cam = mine.filter { it.stage in CAMERA && it.ok }
    val camCloud = cam.filter { it.ranOn == RanOn.IN_CLOUD }
    val avgFrame = if (cam.isEmpty()) pricing.frameBytesMeasured.toDouble() else cam.sumOf { it.imageBytes }.toDouble() / cam.size
    val frames = maxOf(1, Math.round(seconds * 1000.0 / checkIntervalMs).toInt())
    return Receipt(
        lines = lines,
        cameraBytesToCloud = camCloud.sumOf { it.imageBytes.toLong() },
        cameraChecksOnDevice = cam.count { it.ranOn == RanOn.ON_DEVICE },
        cloudOnlyFrames = frames,
        cloudOnlyBytes = Math.round(frames * avgFrame),
        cloudOnlyUsd = frames * pricing.perCheckUsd,
        usdThisSession = camCloud.size * pricing.perCheckUsd,
    )
}
