package com.fetch.app.game

import java.text.Normalizer

/**
 * Hands-free play — the Kotlin port of web/src/game/voiceCommands.ts. Spoken commands while your hands are
 * busy, matched in code (no model call), in English or the language you're learning.
 */
enum class VoiceCommand { AGAIN, SLOWER, WORDS, ENGLISH, SKIP }

private fun fold(s: String) = Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD)
    .replace(Regex("\\p{M}"), "")
    .replace(Regex("[^\\p{L}\\s]"), " ")
    .replace(Regex("\\s+"), " ")
    .trim()

private val PHRASES = mapOf(
    VoiceCommand.AGAIN to listOf("again", "repeat", "say it again", "one more time", "otra vez", "repite", "repitelo", "de nuevo", "encore", "repete", "nochmal", "noch einmal", "wiederholen"),
    VoiceCommand.SLOWER to listOf("slower", "slowly", "slow down", "mas despacio", "despacio", "mas lento", "plus lentement", "lentement", "langsamer", "langsam"),
    VoiceCommand.WORDS to listOf("words", "show words", "subtitles", "captions", "palabras", "subtitulos", "les mots", "mots", "sous titres", "worter", "untertitel"),
    VoiceCommand.ENGLISH to listOf("english", "translate", "translation", "ingles", "en ingles", "anglais", "en anglais", "englisch", "auf englisch"),
    VoiceCommand.SKIP to listOf("skip", "skip it", "next", "i don t have it", "saltar", "siguiente", "no lo tengo", "passer", "suivant", "je ne l ai pas", "uberspringen", "weiter", "hab ich nicht"),
)

private val ORDERED = PHRASES.flatMap { (cmd, ps) -> ps.map { cmd to it } }.sortedByDescending { it.second.length }

/** The command in a short utterance (at most 5 words), or null. */
fun parseVoiceCommand(transcript: String): VoiceCommand? {
    val t = fold(transcript)
    if (t.isEmpty() || t.split(" ").size > 5) return null
    val padded = " $t "
    return ORDERED.firstOrNull { padded.contains(" ${it.second} ") }?.first
}

const val COMMAND_HINT = "Say \"again\", \"slower\", \"words\", \"English\" or \"skip\""
