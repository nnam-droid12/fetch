package com.fetch.app.ai

import com.fetch.app.audio.Wav
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder

class SpeakBackTest {
    private val line = "Pon las llaves dentro del zapato."

    @Test fun asksEveryNthStepAndAfterTheLast() {
        assertEquals(listOf(false, false, true, false, true), (0..4).map { asksAfter(it, 5, 3) })
        assertFalse(asksAfter(4, 5, 0))
    }

    @Test fun wordMatchCreditsInflectedForms() {
        assertTrue(wordMatch(line, "he puesto las llaves dentro del zapato") >= 0.75)
        assertEquals(0.0, wordMatch(line, "hola buenos días"), 0.0)
    }

    @Test fun parseKeepsATargetLanguageSuggestionAndDropsEnglish() {
        val ok = parseSpeakBack("""{"understood":true,"better":"He puesto las llaves en el zapato.","tip":"Use he puesto."}""")!!
        assertEquals("He puesto las llaves en el zapato.", ok.better)
        assertNull(parseSpeakBack("""{"understood":true,"better":"I put the keys in the shoe.","tip":""}""")!!.better)
        assertNull(parseSpeakBack("yes"))
        assertNull(parseSpeakBack("""{"understood":"yes"}"""))
    }

    @Test fun transcriptParsingAndPrompt() {
        assertEquals("Hola, agente.", parseTranscript("""{"text": " Hola, agente. "}"""))
        assertNull(parseTranscript("Hola"))
        assertTrue(transcribePrompt("fr").contains("French recording"))
    }

    @Test fun wavHeaderIsValid16BitMono() {
        val w = Wav.encode(shortArrayOf(0, 32767, -32768), 16_000)
        val b = ByteBuffer.wrap(w).order(ByteOrder.LITTLE_ENDIAN)
        assertEquals("RIFF", String(w, 0, 4))
        assertEquals("WAVE", String(w, 8, 4))
        assertEquals(16_000, b.getInt(24))
        assertEquals(6, b.getInt(40))
        assertEquals(32767.toShort(), b.getShort(46))
        assertTrue(Wav.rms(shortArrayOf(1000, -1000)) in 999.0..1001.0)
    }
}
