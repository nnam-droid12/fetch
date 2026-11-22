package com.fetch.app.game

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class VoiceCommandsTest {
    @Test fun understandsCommandsInEnglishAndTargetLanguages() {
        assertEquals(VoiceCommand.AGAIN, parseVoiceCommand("Otra vez, por favor"))
        assertEquals(VoiceCommand.AGAIN, parseVoiceCommand("noch einmal"))
        assertEquals(VoiceCommand.SLOWER, parseVoiceCommand("Más despacio"))
        assertEquals(VoiceCommand.WORDS, parseVoiceCommand("show words"))
        assertEquals(VoiceCommand.ENGLISH, parseVoiceCommand("en inglés"))
        assertEquals(VoiceCommand.SKIP, parseVoiceCommand("I don't have it"))
        assertEquals(VoiceCommand.SKIP, parseVoiceCommand("überspringen"))
    }

    @Test fun ignoresLongSentencesAndPartialWords() {
        assertNull(parseVoiceCommand("I put the keys in the shoe again and again today"))
        assertNull(parseVoiceCommand("nextdoor"))
        assertNull(parseVoiceCommand(""))
    }
}
