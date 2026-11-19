package com.fetch.app.ai

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

class RouterTest {
    private fun clock(vararg t: Long): () -> Long {
        val q = ArrayDeque(t.toList())
        return { q.removeFirstOrNull() ?: 0L }
    }

    @Test fun logsSourceAndLatency() = runBlocking {
        val r = Router(clock(100, 340))
        val (_, log) = r.call("frame_check", "PREFER_ON_DEVICE", 30_000) { "ok" to RanOn.ON_DEVICE }
        assertEquals(RanOn.ON_DEVICE, log.ranOn)
        assertEquals("sdk", log.ranOnFrom)
        assertEquals(240L, log.latencyMs)
    }

    @Test fun recordsFailures() = runBlocking {
        val r = Router(clock(0, 5))
        val (res, log) = r.call<String>("frame_check", "ONLY_ON_DEVICE", 0) { error("model unavailable") }
        assertEquals(null, res)
        assertEquals(false, log.ok)
        assertEquals(RanOn.UNKNOWN, log.ranOn)
        assertEquals("model unavailable", log.error)
    }

    @Test fun countsCloudBytesOnly() = runBlocking {
        val r = Router(clock(0, 10, 0, 50))
        r.call("a", "m", 1000) { Unit to RanOn.ON_DEVICE }
        r.call("b", "m", 2000) { Unit to RanOn.IN_CLOUD }
        assertEquals(Summary(1, 1, 0, 10, 50, 2000), Router.summarize(r.logs.value))
    }
}
