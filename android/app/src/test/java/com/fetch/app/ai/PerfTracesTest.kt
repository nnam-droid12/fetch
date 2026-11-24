package com.fetch.app.ai

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

class PerfTracesTest {
    private fun log(mode: String, ranOn: RanOn, ok: Boolean = true, error: String? = null) =
        CallLog(1, "frame_check", mode, ranOn, "sdk", 900, ok, error, 36_000)

    @Test fun attributesMatchTheWebApp() {
        assertEquals(
            mapOf("mode" to "prefer_on_device", "ran_on" to "in_cloud", "result" to "ok", "fallback" to "to_cloud", "nano" to "available"),
            PerfTraces.attributes(log("prefer_on_device", RanOn.IN_CLOUD), "available"),
        )
        assertEquals("to_device", PerfTraces.fallbackOf("prefer_in_cloud", RanOn.ON_DEVICE))
        assertEquals("none", PerfTraces.fallbackOf("only_in_cloud", RanOn.IN_CLOUD))
        assertEquals("quota", PerfTraces.resultOf(log("only_in_cloud", RanOn.UNKNOWN, false, "[429] RESOURCE_EXHAUSTED")))
        assertEquals("app_check", PerfTraces.resultOf(log("only_in_cloud", RanOn.UNKNOWN, false, "App Check attestation failed")))
        assertEquals("ai_room_inventory", PerfTraces.traceName("room_inventory"))
    }

    @Test fun theRouterOpensAndClosesOneTracePerCallAndSurvivesABrokenSink() = runBlocking {
        val seen = mutableListOf<String>()
        val r = Router(traces = { stage -> seen += "begin $stage"; { l -> seen += "end ${l.stage} ${l.ok}" } })
        r.call("debrief", "prefer_in_cloud", 0) { "ok" to RanOn.IN_CLOUD }
        assertEquals(listOf("begin debrief", "end debrief true"), seen)
        val broken = Router(traces = { error("perf blew up") })
        val (res, l) = broken.call("feedback", "only_on_device", 0) { "hi" to RanOn.ON_DEVICE }
        assertEquals("hi", res)
        assertEquals(true, l.ok)
    }
}
