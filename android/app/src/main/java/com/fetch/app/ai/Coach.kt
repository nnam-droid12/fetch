package com.fetch.app.ai

import com.fetch.app.mission.json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.text.Normalizer

/**
 * On-device coach (stage "feedback") — the Kotlin port of web/src/ai/coach.ts. When the camera says
 * "not yet", Gemini Nano writes one short hint in the target language. ONLY_ON_DEVICE: never worth a
 * cloud call. Code verifies every hint: short, no English, and it mustn't give the instruction away.
 */
private val LANGUAGE_NAME = mapOf("es" to "Spanish", "fr" to "French", "de" to "German")
private val ENGLISH = "the to and with put take lift show touch please now your my this that keys key shoe cup book here there under over inside of it is almost try again look".split(" ").toSet()
private const val MAX_WORDS = 10

private fun fold(s: String) = Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{M}"), "")
private fun tokens(s: String) = Regex("[\\p{L}']+").findAll(fold(s)).map { it.value }.toList()

fun coachPrompt(line: String, problem: String, seen: String, language: String, level: String): String {
    val lang = LANGUAGE_NAME[language] ?: language
    return listOf(
        "A $lang learner (CEFR $level) heard this instruction and is trying to do it on camera: \"$line\".",
        "The camera check says it isn't done yet: ${problem.ifBlank { "not done" }}. It sees: ${seen.ifBlank { "unclear" }}.",
        "Write ONE short, warm hint in $lang only (at most $MAX_WORDS words, simple $level words) that helps them fix it.",
        "Do not repeat the instruction word for word and do not use English.",
        "Reply only with JSON: {\"hint\": \"...\"}",
    ).joinToString("\n")
}

/** null if the hint is acceptable, otherwise why not. */
fun hintProblem(hint: String, line: String): String? {
    val words = tokens(hint)
    if (words.isEmpty()) return "empty"
    if (words.size > MAX_WORDS + 2) return "too long"
    val lineWords = tokens(line).toSet()
    if (words.any { it in ENGLISH && it !in lineWords }) return "English mixed in"
    if (words.size >= 3 && words.count { it in lineWords }.toDouble() / words.size > 0.7) return "gives the instruction away"
    return null
}

object Coach {
    suspend fun hint(router: Router, line: String, problem: String, seen: String, language: String, level: String): String? {
        val decision = Live.choose(Stage.FEEDBACK)
        if (decision.mode != Mode.ONLY_ON_DEVICE) return null
        val mode = decision.mode.sdk() ?: return null
        val (text, _) = router.call("feedback", mode.toString(), 0, decision.reason) {
            val r = Models.text(mode, 80).generateContent(coachPrompt(line, problem, seen, language, level))
            r.text to r.inferenceSource.toRanOn()
        }
        val hint = runCatching {
            json.parseToJsonElement(text!!.trim().removePrefix("```json").removeSuffix("```").trim()).jsonObject["hint"]?.jsonPrimitive?.contentOrNull?.trim()
        }.getOrNull() ?: return null
        return hint.takeIf { hintProblem(it, line) == null }
    }
}
