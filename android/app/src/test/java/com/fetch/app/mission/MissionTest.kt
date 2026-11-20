package com.fetch.app.mission

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** The Android app reads the exact JSON the web app uses (shared/missions). */
class MissionTest {
    @Test fun parsesTheSharedDemoMission() {
        val m = Missions.parse(File("../../shared/missions/demo-heist-es.json").readText())
        assertEquals("demo-heist-es", m.id)
        assertEquals(5, m.steps.size)
        assertEquals("Bruno", m.speaker("bruno").name)
        assertEquals("missions/demo-heist-es/s4.mp3", m.clipAsset("s4"))
        m.steps.forEach { s -> assert(File("../../web/public/${m.clipAsset(s.id)}").exists()) { "missing clip for ${s.id}" } }
    }

    @Test fun buildsGestureFallbacksForAllThreeLanguages() {
        val list = Missions.fallbacks(File("../../shared/missions/fallback-gestures.json").readText(), File("../../shared/themes.json").readText())
        assertEquals(listOf("es", "fr", "de"), list.map { it.language })
        list.forEach { m ->
            assertEquals(listOf("s1", "s2", "s3", "s4", "s5"), m.steps.map { it.id })
            assert(m.steps.all { it.verb == "gesture" && it.objects.isEmpty() })
            assert(m.steps.all { s -> m.cast.any { it.id == s.speaker } })
        }
    }
}
