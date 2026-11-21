package com.fetch.app.ai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class NameObjectTest {
    private val rules = SafetyRules.parse(File("../../shared/safety.json").readText())
    private fun cup(extra: String = "") =
        """{"object_en":"cup","word":"la taza","command":"Levanta la taza.","command_en":"Lift the cup.","visual_check":"Is the person lifting a cup?","confidence":0.9$extra}"""

    @Test fun acceptsAnEverydayObject() {
        val r = parseNamed(cup(), rules, "A1")
        assertEquals(NameResult.Ok(Named("cup", "la taza", "Levanta la taza.", "Lift the cup.", "Is the person lifting a cup?")), r)
    }

    @Test fun refusesDenyListObjectsAndForbiddenActions() {
        val knife = """{"object_en":"kitchen knife","word":"el cuchillo","command":"Levanta el cuchillo.","command_en":"Lift the knife.","visual_check":"Is the person lifting a knife?","confidence":0.95}"""
        assertTrue(parseNamed(knife, rules, "A1") is NameResult.Refused)
        val climb = cup().replace("Lift the cup.", "Climb on the chair with the cup.")
        assertTrue(parseNamed(climb, rules, "A1") is NameResult.Refused)
    }

    @Test fun unsureOnLowConfidenceEnglishOrABadCheck() {
        assertTrue(parseNamed(cup().replace("0.9", "0.3"), rules, "A1") is NameResult.Unsure)
        assertTrue(parseNamed(cup().replace("la taza", "the cup"), rules, "A1") is NameResult.Unsure)
        assertTrue(parseNamed(cup().replace("Is the person lifting a cup?", "Is the person happy?"), rules, "A1") is NameResult.Unsure)
        assertTrue(parseNamed("a cup", rules, "A1") is NameResult.Unsure)
    }

    @Test fun safetyRulesComeFromTheSharedFile() {
        assertTrue(rules.isDenied("Scissors"))
        assertTrue(!rules.isDenied("teacup"))
        assertEquals(listOf("climb"), rules.forbiddenIn("climb up"))
    }
}
