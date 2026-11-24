package com.fetch.app.ai

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class PolicyTest {
    /** Same decisions as the web policy, for every stage × situation (shared/policy-cases.json). */
    @Test fun matchesTheWebPolicyCaseForCase() {
        val cases = Json.parseToJsonElement(File("../../shared/policy-cases.json").readText()).jsonArray
        assertEquals(1600, cases.size)
        for (c in cases) {
            val o = c.jsonObject
            val s = o["situation"]!!.jsonObject
            val situation = Situation(
                online = s["online"]!!.jsonPrimitive.boolean,
                device = DeviceModel.entries.first { it.id == s["device"]!!.jsonPrimitive.content },
                deviceDistrusted = s["deviceDistrusted"]!!.jsonPrimitive.boolean,
                cloudQuotaExhausted = s["cloudQuotaExhausted"]!!.jsonPrimitive.boolean,
                privateCamera = s["privateCamera"]!!.jsonPrimitive.boolean,
                deviceSlow = s["deviceSlow"]!!.jsonPrimitive.boolean,
            )
            val stage = Stage.entries.first { it.id == o["stage"]!!.jsonPrimitive.content }
            assertEquals("$stage $situation", o["mode"]!!.jsonPrimitive.content, Policy.decide(stage, situation).mode.id)
        }
    }

    @Test fun privateCameraBeatsOverridesAndNeverUsesTheCloud() {
        val s = Situation(online = true, device = DeviceModel.UNAVAILABLE, deviceDistrusted = false, cloudQuotaExhausted = false, privateCamera = true)
        for (stage in listOf(Stage.FRAME_CHECK, Stage.TIE_BREAK, Stage.NAME_OBJECT)) {
            assertEquals(Mode.SKIP, Policy.decide(stage, s, override = "only_in_cloud").mode)
        }
        assertEquals(Mode.ONLY_ON_DEVICE, Policy.decide(Stage.FRAME_CHECK, s.copy(device = DeviceModel.AVAILABLE), override = "only_in_cloud").mode)
    }

    @Test fun measuredSpeedIsTheMedianOfTheLastFive() {
        listOf(46755L, 64761L, 900L, 50000L, 52000L, 48000L).forEach(Policy::noteOnDeviceLatency)
        assertEquals(50000L, Policy.nanoMedianMs())
    }

    @Test fun overridesAndQuotaBackoff() {
        val s = Situation(online = true, device = DeviceModel.AVAILABLE, deviceDistrusted = false, cloudQuotaExhausted = false)
        assertEquals(Mode.ONLY_IN_CLOUD, Policy.decide(Stage.FRAME_CHECK, s, "only_in_cloud").mode)
        assertEquals(Mode.PREFER_ON_DEVICE, Policy.decide(Stage.FRAME_CHECK, s, "bogus").mode)
        assertTrue(Policy.isQuotaError("[429] You exceeded your current quota"))
        assertFalse(Policy.isQuotaError("500 high demand"))
        Policy.noteQuotaExhausted(1000)
        assertTrue(Policy.cloudQuotaExhausted(1000 + 5 * 60_000))
        assertFalse(Policy.cloudQuotaExhausted(1000 + 11 * 60_000))
        Policy.resetQuotaBackoff()
    }
}
