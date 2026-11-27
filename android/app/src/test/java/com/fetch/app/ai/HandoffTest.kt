package com.fetch.app.ai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Same cases as web/src/ai/handoff.test.ts. */
class HandoffTest {
    private fun log(mode: String, ranOn: RanOn, ok: Boolean = true, ms: Long = 1400) = CallLog(1, "frame_check", mode, ranOn, "sdk", ms, ok, null, 36_000)

    @Test fun announcesOnlyRealHandoffsWithTheReason() {
        assertEquals("Switched to on-device: offline: Gemini Nano takes over", Handoff.message(Decision(Mode.ONLY_IN_CLOUD, "x"), Decision(Mode.PREFER_ON_DEVICE, "offline: Gemini Nano takes over")))
        assertEquals("Switched to the cloud: too slow", Handoff.message(Decision(Mode.PREFER_ON_DEVICE, "x"), Decision(Mode.ONLY_IN_CLOUD, "too slow")))
        assertEquals("Checks paused: no model", Handoff.message(Decision(Mode.PREFER_ON_DEVICE, "x"), Decision(Mode.SKIP, "no model")))
        assertNull(Handoff.message(Decision(Mode.PREFER_ON_DEVICE, "x"), Decision(Mode.ONLY_ON_DEVICE, "y")))
        assertNull(Handoff.message(null, Decision(Mode.ONLY_IN_CLOUD, "y")))
    }

    @Test fun describesTheLastCallFromTheSdkReport() {
        assertEquals("PREFER_ON_DEVICE → ran on device · 1.4 s · 0 KB sent", Handoff.lastCallLine(log("prefer_on_device", RanOn.ON_DEVICE)))
        assertEquals("PREFER_ON_DEVICE → ran in the cloud (fallback) · 1.4 s · 35 KB sent", Handoff.lastCallLine(log("prefer_on_device", RanOn.IN_CLOUD)))
        assertEquals("ONLY_IN_CLOUD → failed · 900 ms", Handoff.lastCallLine(log("only_in_cloud", RanOn.UNKNOWN, ok = false, ms = 900)))
        assertNull(Handoff.lastCallLine(null))
    }

    @Test fun inferenceModesHaveReadableIds() {
        assertEquals("prefer_on_device", com.google.firebase.ai.InferenceMode.PREFER_ON_DEVICE.id())
        assertEquals("only_in_cloud", com.google.firebase.ai.InferenceMode.ONLY_IN_CLOUD.id())
    }
}
