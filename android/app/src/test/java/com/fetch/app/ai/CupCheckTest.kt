package com.fetch.app.ai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CupCheckTest {
    @Test fun acceptsValidJson() {
        assertEquals(
            ParseResult.Ok(CupCheck(true, 0.9, "a mug")),
            parseCupCheck("""{"cup":true,"confidence":0.9,"seen":"a mug"}"""),
        )
    }

    @Test fun stripsFencesAndClamps() {
        val r = parseCupCheck("```json\n{\"cup\":false,\"confidence\":4,\"seen\":\"desk\"}\n```")
        assertEquals(ParseResult.Ok(CupCheck(false, 1.0, "desk")), r)
    }

    @Test fun rejectsBadOutput() {
        listOf(
            "Yes there is a cup",
            """{"cup":"yes","confidence":0.9}""",
            """{"cup":true,"seen":"x"}""",
        ).forEach { assertTrue(it, parseCupCheck(it) is ParseResult.Err) }
    }
}
