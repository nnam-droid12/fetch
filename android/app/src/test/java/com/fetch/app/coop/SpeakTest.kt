package com.fetch.app.coop

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Same cases as web/src/coop/speakCheck.test.ts. */
class SpeakTest {
    @Test fun fullOverlapIgnoresAccentsCaseAndFiller() {
        assertEquals(1.0, phraseOverlap("Pon las llaves dentro del zapato.", "pon llaves dentro zapato"), 0.0)
        assertEquals(1.0, phraseOverlap("Muestra dos dedos.", "MUESTRA DOS DEDOS"), 0.0)
        assertEquals(1.0, phraseOverlap("Toca tu cabeza.", "toca tu cabeza por favor"), 0.0)
        assertEquals(1.0, phraseOverlap("Levanta los brazos.", "levantad los brazos"), 0.0)
    }

    @Test fun missingWordsLowerTheScore() {
        assertEquals(0.5, phraseOverlap("Pon las llaves dentro del zapato.", "pon las llaves"), 0.01)
        assertEquals(0.0, phraseOverlap("Pon las llaves dentro del zapato.", "hola qué tal"), 0.0)
    }

    @Test fun verdictRules() {
        val yes = ModelVerdict(true, 0.9, "")
        assertTrue(verdict(0.8, null, 0.6).pass)
        assertTrue(verdict(0.5, yes, 0.6).pass)
        assertFalse(verdict(0.2, yes, 0.6).pass)
        assertFalse(verdict(0.5, yes.copy(confidence = 0.3), 0.6).pass)
        assertEquals("said cup, not shoe", verdict(0.5, ModelVerdict(false, 0.9, "said cup, not shoe"), 0.6).reason)
    }
}
