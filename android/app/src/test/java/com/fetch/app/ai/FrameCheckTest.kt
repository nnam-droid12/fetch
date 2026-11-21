package com.fetch.app.ai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class FrameCheckTest {
    @Test fun shortAnswersOnlyForDevicesMeasuredAsSlow() {
        org.junit.Assert.assertTrue(wantShortAnswer(cloudOnly = false, medianMs = 31_604, slowMs = 8_000))
        org.junit.Assert.assertFalse(wantShortAnswer(cloudOnly = true, medianMs = 31_604, slowMs = 8_000))
        org.junit.Assert.assertFalse(wantShortAnswer(cloudOnly = false, medianMs = 1_200, slowMs = 8_000))
        org.junit.Assert.assertFalse(wantShortAnswer(cloudOnly = false, medianMs = null, slowMs = 8_000))
        org.junit.Assert.assertTrue(checkPromptShort("Is there a cup?").contains("{\"done\": boolean, \"confidence\": number from 0 to 1}"))
    }

    @Test fun acceptsValidJson() {
        assertEquals(
            ParseResult.Ok(StepCheck(true, 0.9, "keys in a shoe", "")),
            parseStepCheck("""{"done":true,"confidence":0.9,"seen":"keys in a shoe","problem":""}"""),
        )
    }

    @Test fun stripsFencesClampsAndToleratesMissingProblem() {
        assertEquals(
            ParseResult.Ok(StepCheck(false, 1.0, "a sock", "")),
            parseStepCheck("```json\n{\"done\":false,\"confidence\":4,\"seen\":\"a sock\"}\n```"),
        )
    }

    @Test fun rejectsBadOutput() {
        listOf(
            "Yes, the keys are in the shoe",
            "[true]",
            """{"done":"yes","confidence":0.9}""",
            """{"done":true,"seen":"x"}""",
            """{"done":true,"confidence":"high"}""",
        ).forEach { assertTrue(it, parseStepCheck(it) is ParseResult.Err) }
    }

    @Test fun promptEmbedsTheQuestion() {
        assertTrue(checkPrompt("Are there keys inside a shoe?").contains("Question: Are there keys inside a shoe?"))
    }
}
