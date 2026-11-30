package com.fetch.app.ai

/**
 * Hybrid inference policy — the Kotlin port of web/src/ai/policy.ts. Each stage gets the inference mode
 * that fits the live situation (connectivity, on-device model state, distrust, cloud quota, the player's
 * private-camera choice), with a reason the UI can show. PolicyTest checks every (stage × situation)
 * decision against shared/policy-cases.json, which the web policy writes, so both platforms decide alike.
 */
enum class Stage(val id: String) {
    FRAME_CHECK("frame_check"),
    TIE_BREAK("tie_break"),
    NAME_OBJECT("name_object"),
    FEEDBACK("feedback"),
    SPEAK_CHECK("speak_check"),
    SPEAK_BACK("speak_back"),
    TRANSCRIBE("transcribe"),
    DEBRIEF("debrief"),
    MISSION_WRITE("mission_write"),
    ROOM_INVENTORY("room_inventory"),
    LIVE_TALK("live_talk"),
}

/** Firebase AI Logic inference modes, plus "template" (server prompt template) and "skip" (no model call). */
enum class Mode(val id: String) {
    PREFER_ON_DEVICE("prefer_on_device"),
    ONLY_ON_DEVICE("only_on_device"),
    PREFER_IN_CLOUD("prefer_in_cloud"),
    ONLY_IN_CLOUD("only_in_cloud"),
    TEMPLATE("template"),
    SKIP("skip"),
}

enum class DeviceModel(val id: String) { AVAILABLE("available"), DOWNLOADABLE("downloadable"), DOWNLOADING("downloading"), UNAVAILABLE("unavailable"), NO_API("no-api") }

data class Situation(
    val online: Boolean,
    val device: DeviceModel,
    val deviceDistrusted: Boolean,
    val cloudQuotaExhausted: Boolean,
    val privateCamera: Boolean = false,
    /** Gemini Nano works here but was measured too slow for interactive use (Remote Config device_slow_ms). */
    val deviceSlow: Boolean = false,
)

data class Decision(val mode: Mode, val reason: String)

private val CAMERA_STAGES = setOf(Stage.FRAME_CHECK, Stage.TIE_BREAK, Stage.NAME_OBJECT, Stage.ROOM_INVENTORY)
/** Stages where the player waits for the answer; a measured-slow device hands these to the cloud. */
private val INTERACTIVE = setOf(Stage.FRAME_CHECK, Stage.NAME_OBJECT, Stage.SPEAK_CHECK, Stage.SPEAK_BACK)

object Policy {
    private fun deviceReady(s: Situation) = s.device == DeviceModel.AVAILABLE && !s.deviceDistrusted
    private fun cloudReady(s: Situation) = s.online && !s.cloudQuotaExhausted
    private fun lostCloud(s: Situation) = if (s.online) "cloud quota used up" else "offline"

    fun decide(stage: Stage, s: Situation, override: String? = null): Decision {
        // The player's privacy choice beats everything, including Remote Config overrides.
        if (s.privateCamera && stage in CAMERA_STAGES) {
            if (stage == Stage.ROOM_INVENTORY) {
                return if (deviceReady(s)) Decision(Mode.ONLY_ON_DEVICE, "private camera mode: Gemini Nano reads your room photos on this device; they never leave it")
                else Decision(Mode.SKIP, "private camera mode: your room photos stay here, and this device has no on-device AI to read them")
            }
            if ((stage == Stage.FRAME_CHECK || stage == Stage.NAME_OBJECT) && deviceReady(s)) {
                return Decision(Mode.ONLY_ON_DEVICE, "private camera mode: frames are checked on this device and never leave it")
            }
            return Decision(Mode.SKIP, if (stage == Stage.TIE_BREAK) "private camera mode: no cloud double-check" else "private camera mode is on and this device has no on-device AI, so nothing checks the camera")
        }
        if (override != null && override != "auto") {
            Mode.entries.firstOrNull { it.id == override && it != Mode.TEMPLATE && it != Mode.SKIP }?.let { return Decision(it, "Remote Config override ($override)") }
        }
        if (s.deviceSlow && deviceReady(s) && cloudReady(s) && stage in INTERACTIVE) {
            return Decision(Mode.ONLY_IN_CLOUD, "Gemini Nano was measured too slow on this device for live play: the cloud answers while you wait")
        }
        return when (stage) {
            Stage.FRAME_CHECK, Stage.NAME_OBJECT -> when {
                deviceReady(s) -> Decision(Mode.PREFER_ON_DEVICE, if (s.online) "Gemini Nano ready: check on the device, cloud only if it fails" else "offline: Gemini Nano checks on this device, nothing leaves it")
                cloudReady(s) -> Decision(
                    Mode.ONLY_IN_CLOUD,
                    when {
                        s.deviceDistrusted -> "on-device answers were unusable: cloud for this session"
                        s.device == DeviceModel.DOWNLOADING -> "Gemini Nano still downloading: cloud until it's ready"
                        else -> "no on-device model here: cloud"
                    },
                )
                else -> Decision(Mode.SKIP, if (s.online) "cloud quota used up and no on-device model: can't check now" else "offline and no on-device model: can't check now")
            }
            Stage.TIE_BREAK ->
                if (cloudReady(s)) Decision(Mode.ONLY_IN_CLOUD, "a second opinion from the cloud on the final step")
                else Decision(Mode.SKIP, "cloud unavailable: trust the on-device 2-of-3 vote")
            Stage.FEEDBACK ->
                if (deviceReady(s)) Decision(Mode.ONLY_ON_DEVICE, "free and private on the device")
                else Decision(Mode.SKIP, "no on-device model: show the model's short note instead of spending a cloud call")
            Stage.SPEAK_CHECK, Stage.SPEAK_BACK -> when {
                deviceReady(s) -> Decision(Mode.PREFER_ON_DEVICE, "text-only check on the device")
                cloudReady(s) -> Decision(Mode.ONLY_IN_CLOUD, "no on-device model: cloud")
                else -> Decision(Mode.SKIP, "no model available: decide on the word match alone")
            }
            Stage.TRANSCRIBE ->
                if (cloudReady(s)) Decision(Mode.ONLY_IN_CLOUD, "no on-device speech recognizer here: Gemini transcribes your short recording through Firebase AI Logic")
                else Decision(Mode.SKIP, "${lostCloud(s)} and no on-device speech recognizer: speaking practice is skipped")
            Stage.DEBRIEF -> when {
                cloudReady(s) -> Decision(Mode.PREFER_IN_CLOUD, "a better-written debrief from the cloud; Gemini Nano if the network drops")
                deviceReady(s) -> Decision(Mode.ONLY_ON_DEVICE, "${lostCloud(s)}: Gemini Nano writes the debrief")
                else -> Decision(Mode.SKIP, "no model available: the scorecard shows your words without a debrief")
            }
            Stage.MISSION_WRITE -> when {
                cloudReady(s) -> Decision(Mode.TEMPLATE, "online: the cloud prompt template writes the best missions")
                deviceReady(s) -> Decision(Mode.ONLY_ON_DEVICE, "${lostCloud(s)}: Gemini Nano writes a shorter mission, same validator")
                else -> Decision(Mode.SKIP, "${lostCloud(s)} and no on-device model: safe built-in mission")
            }
            Stage.ROOM_INVENTORY -> when {
                cloudReady(s) -> Decision(Mode.PREFER_IN_CLOUD, "your photos are read once in the cloud for the best list; Gemini Nano reads them here if the network drops")
                deviceReady(s) -> Decision(Mode.ONLY_ON_DEVICE, "${lostCloud(s)}: Gemini Nano reads your photos on this device, one at a time")
                else -> Decision(Mode.SKIP, "${lostCloud(s)} and no on-device model: use your last room, or try again online")
            }
            Stage.LIVE_TALK ->
                if (cloudReady(s)) Decision(Mode.ONLY_IN_CLOUD, "a live conversation runs on the Gemini Live API in the cloud; your voice streams only while you talk and isn't stored")
                else Decision(Mode.SKIP, "${lostCloud(s)}: the live conversation needs the cloud. The listening missions still work")
        }
    }

    /** Quota backoff (shared by every stage): after a 429 the cloud isn't asked for 10 minutes. */
    @Volatile private var quotaUntil = 0L
    fun noteQuotaExhausted(now: Long = System.currentTimeMillis()) {
        quotaUntil = now + 10 * 60_000
    }
    fun cloudQuotaExhausted(now: Long = System.currentTimeMillis()) = now < quotaUntil
    fun resetQuotaBackoff() {
        quotaUntil = 0
    }
    /** Measured speed of Gemini Nano here: median of the last five on-device calls. */
    private val recent = ArrayDeque<Long>()
    @Synchronized fun noteOnDeviceLatency(ms: Long) {
        recent.addLast(ms)
        while (recent.size > 5) recent.removeFirst()
    }
    @Synchronized fun nanoMedianMs(): Long? = recent.sorted().let { if (it.isEmpty()) null else it[it.size / 2] }

    fun isQuotaError(error: String?) = error != null && Regex("""\b429\b|RESOURCE_EXHAUSTED|quota""", RegexOption.IGNORE_CASE).containsMatchIn(error)
}
