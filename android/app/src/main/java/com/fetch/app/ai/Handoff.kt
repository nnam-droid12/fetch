package com.fetch.app.ai

/**
 * The engine bar's logic (mirrors web/src/ai/handoff.ts): the hybrid policy's PLAN for a stage, where the last
 * call actually RAN (the Firebase AI Logic SDK's inferenceSource), and a banner when the plan moves between the
 * device and the cloud.
 */
object Handoff {
    enum class Engine { DEVICE, CLOUD, NONE }

    fun engineOf(mode: Mode?): Engine = when (mode) {
        Mode.PREFER_ON_DEVICE, Mode.ONLY_ON_DEVICE -> Engine.DEVICE
        Mode.PREFER_IN_CLOUD, Mode.ONLY_IN_CLOUD, Mode.TEMPLATE -> Engine.CLOUD
        else -> Engine.NONE
    }

    private val NAMES = mapOf(
        "prefer_on_device" to "PREFER_ON_DEVICE",
        "only_on_device" to "ONLY_ON_DEVICE",
        "prefer_in_cloud" to "PREFER_IN_CLOUD",
        "only_in_cloud" to "ONLY_IN_CLOUD",
        "template" to "SERVER PROMPT TEMPLATE",
        "skip" to "NO MODEL CALL",
    )

    fun modeName(id: String): String = NAMES[id.lowercase()] ?: id.uppercase()

    /** One line about the last call: requested mode → where it ran, how long, image bytes that left the device. */
    fun lastCallLine(log: CallLog?): String? {
        if (log == null) return null
        val mode = modeName(log.mode)
        if (!log.ok) return "$mode → failed · ${log.latencyMs} ms" + (log.error?.let { " · ${it.replace(Regex("\\s+"), " ").take(120)}" } ?: "")
        val where = when (log.ranOn) { RanOn.ON_DEVICE -> "ran on device"; RanOn.IN_CLOUD -> "ran in the cloud"; RanOn.UNKNOWN -> "ran (unknown)" }
        val sent = if (log.ranOn == RanOn.IN_CLOUD) "${log.imageBytes / 1024} KB sent" else "0 KB sent"
        val fellBack = (log.mode.lowercase() == "prefer_on_device" && log.ranOn == RanOn.IN_CLOUD) || (log.mode.lowercase() == "prefer_in_cloud" && log.ranOn == RanOn.ON_DEVICE)
        return "$mode → $where${if (fellBack) " (fallback)" else ""} · ${"%.1f".format(java.util.Locale.ROOT, log.latencyMs / 1000.0)} s · $sent"
    }

    /** The banner when the plan moves between engines, or null when nothing changed. */
    fun message(prev: Decision?, next: Decision?): String? {
        if (prev == null || next == null) return null
        val a = engineOf(prev.mode)
        val b = engineOf(next.mode)
        if (a == b) return null
        return when (b) {
            Engine.DEVICE -> "Switched to on-device: ${next.reason}"
            Engine.CLOUD -> "Switched to the cloud: ${next.reason}"
            Engine.NONE -> "Checks paused: ${next.reason}"
        }
    }
}
