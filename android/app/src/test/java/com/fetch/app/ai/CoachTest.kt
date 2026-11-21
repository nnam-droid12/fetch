package com.fetch.app.ai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CoachTest {
    private val line = "Pon las llaves dentro del zapato."

    @Test fun acceptsAShortTargetLanguageHint() {
        assertNull(hintProblem("¡Casi! Eso es un calcetín, no un zapato.", line))
    }

    @Test fun rejectsEnglishLongOrGivingTheAnswerAway() {
        assertEquals("English mixed in", hintProblem("Almost! That is a sock, not a shoe.", line))
        assertEquals("too long", hintProblem("Mira bien porque creo que todavía no has puesto nada en el sitio correcto de la casa hoy", line))
        assertEquals("gives the instruction away", hintProblem("Pon las llaves dentro del zapato", line))
        assertEquals("empty", hintProblem("", line))
    }

    @Test fun promptStatesLanguageLevelAndTheCamerasNote() {
        val p = coachPrompt(line, "that is a sock", "a sock", "es", "A1")
        assertTrue(p.contains("Spanish learner (CEFR A1)"))
        assertTrue(p.contains("that is a sock"))
    }
}
