package com.fetch.app.ai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ReceiptDebriefTest {
    private val pricing = Pricing.parse(File("../../shared/pricing.json").readText())
    private fun log(stage: String = "frame_check", ranOn: RanOn = RanOn.ON_DEVICE, ok: Boolean = true, bytes: Int = 30_000, at: Long = 1000, reason: String? = null) =
        CallLog(1, stage, "PREFER_ON_DEVICE", ranOn, "sdk", 300, ok, null, bytes, reason, at)

    @Test fun receiptCountsThisMissionByStageAndWhereItRan() {
        val r = buildReceipt(
            listOf(
                log(at = 10),
                log(),
                log(),
                log("tie_break", RanOn.IN_CLOUD, reason = "final step: one frame double-checked in the cloud"),
                log(ok = false, ranOn = RanOn.UNKNOWN),
            ),
            sinceMs = 1000, seconds = 60, checkIntervalMs = 1500, pricing = pricing,
        )
        assertEquals(30_000L, r.cameraBytesToCloud)
        assertEquals(2, r.cameraChecksOnDevice)
        val fc = r.lines.first { it.stage == "frame_check" }
        assertEquals(listOf(2, 0, 1), listOf(fc.onDevice, fc.cloud, fc.failed))
        assertEquals(listOf("final step: one frame double-checked in the cloud"), r.lines.first { it.stage == "tie_break" }.reasons)
        assertEquals(40, r.cloudOnlyFrames)
        assertTrue(r.cloudOnlyUsd > r.usdThisSession)
    }

    private val ws = listOf(DebriefWord("taza", "proven"), DebriefWord("llaves", "shaky"), DebriefWord("zapato", "missed"))

    @Test fun debriefKeepsVerifiedPracticeAndMissionFocusWords() {
        val d = parseDebrief("""{"summary":"Great work.","practice":"Las llaves están en el zapato.","practice_en":"The keys are in the shoe.","focus":["zapato","ordenador"]}""", ws)!!
        assertEquals("Las llaves están en el zapato.", d.practice)
        assertEquals(listOf("zapato"), d.focus)
    }

    @Test fun debriefDropsEnglishOrUnrelatedPracticeAndRejectsJunk() {
        assertNull(parseDebrief("""{"summary":"Ok.","practice":"Put the keys in the shoe.","practice_en":"x","focus":[]}""", ws)!!.practice)
        assertNull(parseDebrief("""{"summary":"Ok.","practice":"Hola buenos días.","practice_en":"Hello.","focus":[]}""", ws)!!.practice)
        assertNull(parseDebrief("great job", ws))
        assertNull(parseDebrief("""{"summary":""}""", ws))
    }

    @Test fun debriefPromptListsWordsByOutcome() {
        val p = debriefPrompt("The Heist", "es", "A1", ws)
        assertTrue(p.contains("Understood straight away: taza"))
        assertTrue(p.contains("Needed the English: zapato"))
    }
}
