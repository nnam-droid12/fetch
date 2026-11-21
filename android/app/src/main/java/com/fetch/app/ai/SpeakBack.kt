package com.fetch.app.ai

import com.fetch.app.mission.json
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.text.Normalizer

/**
 * "Say what you did" (stage "speak_back") — the Kotlin port of web/src/ai/speakBack.ts. After some steps
 * the player says what they just did; a text model judges the meaning and suggests a natural sentence
 * (Gemini Nano where available, the cloud otherwise, a word match when neither is possible).
 */
val ASK = mapOf("es" to "¿Qué has hecho?", "fr" to "Qu'est-ce que tu as fait ?", "de" to "Was hast du gemacht?")
private val LANGUAGE_NAME = mapOf("es" to "Spanish", "fr" to "French", "de" to "German")
private val STOP = setOf("el", "la", "los", "las", "un", "una", "de", "del", "al", "le", "les", "du", "des", "der", "die", "das", "den", "dem", "ein", "eine", "y", "et", "und")
private val ENGLISH = "the to and with put take lift show touch please now your my this that keys key shoe cup book here there under over inside of it is i did".split(" ").toSet()

private fun fold(s: String) = Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{M}"), "")
private fun tokens(s: String) = Regex("[\\p{L}']+").findAll(fold(s)).map { it.value }.toList()

/** Every Nth step and the last one (0 = never). */
fun asksAfter(stepIndex: Int, total: Int, every: Int) = every > 0 && (stepIndex == total - 1 || (stepIndex + 1) % every == 0)

/** Share of the instruction's content words (stem match) that appear in what the player said. */
fun wordMatch(instruction: String, heard: String): Double {
    val want = tokens(instruction).filter { it.length > 2 && it !in STOP }
    if (want.isEmpty()) return 0.0
    val got = tokens(heard).filter { it.length > 2 && it !in STOP }
    fun stem(w: String) = w.take(maxOf(3, w.length - 3))
    return want.count { w -> got.any { g -> stem(g) == stem(w) || g.startsWith(stem(w)) } }.toDouble() / want.size
}

data class SpeakBackVerdict(val understood: Boolean, val better: String?, val tip: String?, val byModel: Boolean)

fun speakBackPrompt(line: String, lineEn: String, heard: String, language: String, level: String): String {
    val lang = LANGUAGE_NAME[language] ?: language
    return listOf(
        "A $lang learner (CEFR $level) was told: \"$line\" (meaning: \"$lineEn\"). They did it.",
        "Then they were asked what they did, and speech recognition heard them say: \"$heard\".",
        "Does what they said describe the action they did? Ignore small grammar mistakes and recognition errors.",
        "Give one short, natural $lang sentence (simple $level words, past tense, first person) saying what they did, and one short tip in English if their sentence could be better.",
        "Reply only with JSON: {\"understood\": boolean, \"better\": \"...\", \"tip\": \"...\"}",
    ).joinToString("\n")
}

/** Code verifies the suggestion; anything doubtful is dropped (the verdict still stands). */
fun parseSpeakBack(text: String): SpeakBackVerdict? = runCatching {
    val o = json.parseToJsonElement(text.trim().removePrefix("```json").removeSuffix("```").trim()).jsonObject
    val understood = o["understood"]?.jsonPrimitive?.booleanOrNull ?: return null
    val better = o["better"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { b -> tokens(b).let { it.isNotEmpty() && it.size <= 14 && it.none { w -> w in ENGLISH } } }
    val tip = o["tip"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }?.take(140)
    SpeakBackVerdict(understood, better, tip, byModel = true)
}.getOrNull()

object SpeakBackJudge {
    suspend fun judge(router: Router, line: String, lineEn: String, heard: String, language: String, level: String): SpeakBackVerdict {
        val match = wordMatch(line, heard)
        val byWords = SpeakBackVerdict(match >= 0.5, null, null, byModel = false)
        if (heard.isBlank()) return byWords.copy(understood = false)
        val decision = Live.choose(Stage.SPEAK_BACK)
        val mode = decision.mode.sdk() ?: return byWords
        val (text, _) = router.call("speak_back", mode.toString(), 0, decision.reason) {
            val r = Models.text(mode, 160).generateContent(speakBackPrompt(line, lineEn, heard, language, level))
            r.text to r.inferenceSource.toRanOn()
        }
        val parsed = text?.let(::parseSpeakBack) ?: return byWords
        // A model can't call unrelated speech "understood": some of the instruction's words must be there.
        return parsed.copy(understood = parsed.understood && match >= 0.25)
    }
}
