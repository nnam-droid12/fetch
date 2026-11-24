package com.fetch.app.ai

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Same cases as web/src/ai/liveTalk.test.ts: the model proposes, code verifies. */
class LiveTalkTest {
    private fun words(vararg w: Any) = JsonArray(w.map { if (it is Number) JsonPrimitive(it) else JsonPrimitive(it as String) })

    @Test fun acceptsAKnownTopicAndCleansTheWords() {
        val e = LiveTalk.verify("note_answer", mapOf("topic" to JsonPrimitive("name"), "words" to words("Ich", "heiße", "Anna", "Anna", "42!", "<b>", "", 7), "full_sentence" to JsonPrimitive(true)))
        assertEquals(LiveTalk.Event.Answered(LiveTalk.Answer("name", listOf("ich", "heiße", "anna"), true)), e)
        val real = LiveTalk.verify("note_answer", mapOf("topic" to JsonPrimitive("hobby"), "words" to words("Mein", "Hobby ist Musik."), "full_sentence" to JsonPrimitive(true)))
        assertEquals(listOf("mein", "hobby", "ist", "musik"), (real as LiveTalk.Event.Answered).answer.words)
        val many = (0 until 30).map { "wort${"a".repeat(it % 5)}x${'a' + (it % 26)}" }.toTypedArray()
        val r = LiveTalk.verify("note_answer", mapOf("topic" to JsonPrimitive("hobby"), "words" to words(*many)))
        assertEquals(12, (r as LiveTalk.Event.Answered).answer.words.size)
    }

    @Test fun rejectsUnknownTopicsAndFunctionsAndBadTips() {
        assertTrue(LiveTalk.verify("note_answer", mapOf("topic" to JsonPrimitive("passport_number"))) is LiveTalk.Event.Rejected)
        assertTrue(LiveTalk.verify("open_door", emptyMap()) is LiveTalk.Event.Rejected)
        assertEquals(LiveTalk.Event.Finished(""), LiveTalk.verify("finish_rehearsal", mapOf("tip_en" to JsonPrimitive("Visit https://example.com"))))
        assertEquals(LiveTalk.Event.Finished("Try full sentences."), LiveTalk.verify("finish_rehearsal", mapOf("tip_en" to JsonPrimitive(" Try full sentences. "))))
    }

    @Test fun theInstructionCoversEveryTopicAndForbidsRealPersonalData() {
        LiveTalk.TOPICS.forEach { assertTrue(LiveTalk.SYSTEM_INSTRUCTION.contains("($it)")) }
        assertTrue(LiveTalk.SYSTEM_INSTRUCTION.contains("Never ask for real addresses"))
    }
}
