package com.fetch.app.ai

import android.graphics.Bitmap
import com.fetch.app.mission.json
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.type.content
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Point and learn (stage "name_object") — the Kotlin port of web/src/ai/nameObject.ts. A camera stage:
 * PREFER_ON_DEVICE, ONLY_ON_DEVICE in private camera mode, one cloud retry if Nano's answer is unusable.
 * Model proposes, code verifies with the shared safety rules (shared/safety.json).
 */
data class Named(val objectEn: String, val word: String, val command: String, val commandEn: String, val visualCheck: String)

sealed interface NameResult {
    data class Ok(val named: Named) : NameResult
    data class Refused(val message: String) : NameResult
    data class Unsure(val message: String) : NameResult
}

/** The deny list, forbidden actions and per-level word limits from shared/safety.json. */
class SafetyRules(private val denied: List<String>, private val forbidden: List<String>, val maxWords: Map<String, Int>) {
    private fun word(s: String) = Regex("(^|[^\\p{L}])${Regex.escape(s)}([^\\p{L}]|$)", RegexOption.IGNORE_CASE)
    fun isDenied(name: String) = denied.any { word(it).containsMatchIn(name) }
    fun forbiddenIn(text: String) = forbidden.filter { word(it).containsMatchIn(text) }

    companion object {
        fun parse(text: String): SafetyRules {
            val o = json.parseToJsonElement(text).jsonObject
            fun list(k: String) = o[k]!!.jsonArray.map { it.jsonPrimitive.content }
            val levels = o["level_limits"]!!.jsonObject.mapValues { it.value.jsonObject["max_words"]!!.jsonPrimitive.int }
            return SafetyRules(list("denied_objects"), list("forbidden_actions"), levels)
        }
    }
}

private val LANGUAGE_NAME = mapOf("es" to "Spanish", "fr" to "French", "de" to "German")
private val ENGLISH = "the to and with put take lift show touch please now your my this that cup book shoe pen phone keys here".split(" ").toSet()
private fun tokens(s: String) = Regex("[\\p{L}']+").findAll(s.lowercase()).map { it.value }.toList()

fun nameObjectPrompt(language: String, level: String): String {
    val lang = LANGUAGE_NAME[language] ?: language
    return listOf(
        "The person in this photo is holding up or pointing at one everyday object.",
        "Name that object for a $lang learner (CEFR $level).",
        "Then write one short, simple $lang command that uses it (lift it, show it to the camera, touch it, or put it down), its English meaning, and an English yes/no question a camera could answer once the command is done.",
        "If you can't tell which object it is, use confidence below 0.5.",
        "Reply only with JSON: {\"object_en\": \"cup\", \"word\": \"la taza\", \"command\": \"Levanta la taza.\", \"command_en\": \"Lift the cup.\", \"visual_check\": \"Is the person lifting a cup?\", \"confidence\": 0.9}",
    ).joinToString("\n")
}

fun parseNamed(text: String, rules: SafetyRules, level: String): NameResult {
    val o = runCatching { json.parseToJsonElement(text.trim().removePrefix("```json").removeSuffix("```").trim()).jsonObject }.getOrNull()
        ?: return NameResult.Unsure("I couldn't read the answer. Try again.")
    fun str(k: String) = o[k]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
    val n = Named(str("object_en").lowercase(), str("word"), str("command"), str("command_en"), str("visual_check"))
    val confidence = o["confidence"]?.jsonPrimitive?.doubleOrNull ?: 0.0
    if (n.objectEn.isEmpty() || n.word.isEmpty()) return NameResult.Unsure("I can't tell what that is. Hold it closer, in good light.")
    if (rules.isDenied(n.objectEn) || rules.isDenied(n.commandEn)) return NameResult.Refused("That's not something we play with (${n.objectEn}). Try something everyday, like a cup or a book.")
    if (confidence < 0.5) return NameResult.Unsure("I'm not sure what that is. Hold it closer, in good light.")
    val wordTokens = tokens(n.word)
    if (wordTokens.size > 4 || wordTokens.any { it in ENGLISH }) return NameResult.Unsure("That name didn't look right. Try again.")
    val cmd = tokens(n.command)
    if (cmd.isEmpty() || cmd.size > (rules.maxWords[level] ?: 10) || cmd.any { it in ENGLISH && it !in wordTokens }) return NameResult.Unsure("That command didn't look right. Try again.")
    if (rules.forbiddenIn("${n.commandEn} ${n.visualCheck}").isNotEmpty()) return NameResult.Refused("Let's pick a calmer action. Try again.")
    val head = n.objectEn.split(" ").last()
    if (!n.visualCheck.endsWith("?") || !n.visualCheck.lowercase().contains(head)) return NameResult.Unsure("I couldn't make a check for that. Try again.")
    return NameResult.Ok(n)
}

object NameObject {
    suspend fun name(router: Router, frame: Bitmap, jpegBytes: Int, language: String, level: String, rules: SafetyRules): Pair<NameResult, CallLog?> {
        val decision = Live.choose(Stage.NAME_OBJECT)
        val mode = decision.mode.sdk() ?: return NameResult.Unsure("Can't look right now: ${decision.reason}.") to null
        suspend fun ask(m: InferenceMode, reason: String) = router.call("name_object", m.toString(), jpegBytes, reason) {
            val r = Models.text(m, 200).generateContent(
                content {
                    image(frame)
                    text(nameObjectPrompt(language, level))
                },
            )
            r.text to r.inferenceSource.toRanOn()
        }
        var (text, log) = ask(mode, decision.reason)
        var result = text?.let { parseNamed(it, rules, level) }
        // Unusable on-device output: ask the cloud once, unless the player chose on-device only.
        val unusable = text == null || (result is NameResult.Unsure && log.ranOn == RanOn.ON_DEVICE)
        if (unusable && mode == InferenceMode.PREFER_ON_DEVICE) {
            val retry = ask(InferenceMode.ONLY_IN_CLOUD, "the on-device answer was unusable: asked the cloud once")
            text = retry.first
            log = retry.second
            result = text?.let { parseNamed(it, rules, level) }
        }
        return (result ?: NameResult.Unsure("The AI didn't answer. Try again.")) to log
    }
}
