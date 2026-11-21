package com.fetch.app.ai

import com.fetch.app.mission.json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.text.Normalizer

/**
 * Coach's debrief (stage "debrief") — the Kotlin port of web/src/ai/debrief.ts. PREFER_IN_CLOUD: writing
 * quality matters more than speed and the input is only a word list; Gemini Nano writes it offline.
 * Model proposes, code verifies: focus words must come from this mission, and the practice sentence must
 * use one of the player's words and contain no common English words.
 */
data class DebriefWord(val lemma: String, val outcome: String)
data class Debrief(val summary: String, val practice: String?, val practiceEn: String?, val focus: List<String>)

private val LANGUAGE_NAME = mapOf("es" to "Spanish", "fr" to "French", "de" to "German")
private val ENGLISH = "the to and with next put take please now your my this that show lift touch open close keys key shoe cup book here there under over inside of it is".split(" ").toSet()

private fun fold(s: String) = Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{M}"), "")
private fun words(s: String) = Regex("[\\p{L}']+").findAll(fold(s)).map { it.value }.toList()

fun debriefPrompt(title: String, language: String, level: String, ws: List<DebriefWord>): String {
    fun list(k: String) = ws.filter { it.outcome == k }.joinToString(", ") { it.lemma }.ifBlank { "none" }
    val lang = LANGUAGE_NAME[language] ?: language
    return listOf(
        "A $lang learner (CEFR $level) just finished a listening mission called \"$title\", acting out spoken instructions.",
        "Understood straight away: ${list("proven")}. Needed to read the words: ${list("shaky")}. Needed the English: ${list("missed")}.",
        "Write a short, warm, specific debrief in English (at most 2 sentences) that mentions what went well and what to practise.",
        "Then one short $lang sentence (simple $level words) that uses one of the words to practise, with its English meaning.",
        "Finally list up to 3 of the words above to focus on next time.",
        "Reply only with JSON: {\"summary\": \"...\", \"practice\": \"...\", \"practice_en\": \"...\", \"focus\": [\"...\"]}",
    ).joinToString("\n")
}

fun parseDebrief(text: String, ws: List<DebriefWord>): Debrief? = runCatching {
    val o = json.parseToJsonElement(text.trim().removePrefix("```json").removeSuffix("```")).jsonObject
    val summary = o["summary"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
    if (summary.isEmpty()) return null
    val lemmas = ws.map { fold(it.lemma) }
    val focus = (o["focus"]?.jsonArray ?: emptyList()).mapNotNull { it.jsonPrimitive.contentOrNull?.trim()?.lowercase() }.filter { fold(it) in lemmas }.take(3)
    val practice = o["practice"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
    val practiceEn = o["practice_en"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
    val pw = words(practice)
    val ok = practice.isNotEmpty() && practiceEn.isNotEmpty() && pw.size in 1..14 && pw.none { it in ENGLISH && it !in lemmas } &&
        lemmas.any { l -> pw.any { it.startsWith(l.take(maxOf(3, l.length - 2))) } }
    Debrief(summary.take(320), practice.takeIf { ok }, practiceEn.take(160).takeIf { ok }, focus)
}.getOrNull()

object DebriefWriter {
    suspend fun write(router: Router, title: String, language: String, level: String, ws: List<DebriefWord>): Pair<Debrief?, CallLog?> {
        if (ws.isEmpty()) return null to null
        val decision = Live.choose(Stage.DEBRIEF)
        val mode = decision.mode.sdk() ?: return null to null
        val (text, log) = router.call("debrief", mode.toString(), 0, decision.reason) {
            val r = Models.text(mode, 256).generateContent(debriefPrompt(title, language, level, ws))
            r.text to r.inferenceSource.toRanOn()
        }
        return text?.let { parseDebrief(it, ws) } to log
    }
}
