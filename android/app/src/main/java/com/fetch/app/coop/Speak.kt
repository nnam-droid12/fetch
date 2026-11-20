package com.fetch.app.coop

import com.fetch.app.Config
import com.fetch.app.ai.CallLog
import com.fetch.app.ai.Router
import com.fetch.app.ai.toRanOn
import com.fetch.app.mission.json
import com.google.firebase.Firebase
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerativeBackend
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.text.Normalizer

/** Mirrors web/src/coop/speakCheck.ts: word overlap in code + a text-only PREFER_ON_DEVICE check. */
private val FILLER = setOf(
    "el", "la", "los", "las", "un", "una", "de", "del", "a", "al", "y", "le", "les", "du", "des", "et", "der", "die", "das",
    "den", "dem", "und", "ein", "eine", "por", "favor", "s", "il", "vous", "plait", "bitte", "ahora", "maintenant", "jetzt",
)

private fun fold(s: String) = Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{M}"), "")

private fun content(s: String) = fold(s).replace(Regex("[’']"), " ").replace(Regex("[^\\p{L}\\p{N}\\s-]"), " ")
    .split(Regex("\\s+")).filter { it.length > 1 && it !in FILLER }

fun phraseOverlap(expected: String, heard: String): Double {
    val want = content(expected)
    if (want.isEmpty()) return 0.0
    val got = content(heard)
    val hit = want.count { w -> got.any { g -> g == w || (w.length > 4 && g.length > 4 && g.take(w.length - 2) == w.take(w.length - 2)) } }
    return hit.toDouble() / want.size
}

data class ModelVerdict(val match: Boolean, val confidence: Double, val note: String)
data class SpeakVerdict(val pass: Boolean, val overlap: Double, val model: ModelVerdict?, val reason: String)

fun verdict(overlap: Double, model: ModelVerdict?, threshold: Double): SpeakVerdict = when {
    overlap >= 0.75 -> SpeakVerdict(true, overlap, model, "said the key words")
    model != null && model.match && model.confidence >= threshold && overlap >= 0.35 -> SpeakVerdict(true, overlap, model, "same instruction, different words")
    else -> SpeakVerdict(false, overlap, model, model?.note?.ifBlank { null } ?: "missing key words")
}

fun speakPrompt(expected: String, heard: String) = listOf(
    "A language learner was asked to give their partner this instruction:",
    "\"$expected\"",
    "Speech recognition heard them say:",
    "\"$heard\"",
    "Would the partner understand the same instruction? Ignore small grammar mistakes, accents and recognition errors.",
    "Reply only with JSON: {\"match\": boolean, \"confidence\": number from 0 to 1, \"note\": if not a match, what was missing in a few English words, otherwise \"\"}.",
).joinToString("\n")

object SpeakCheck {
    private val model: GenerativeModel by lazy {
        Firebase.ai(backend = GenerativeBackend.googleAI(), useLimitedUseAppCheckTokens = true)
            .generativeModel(modelName = Config.string("model_cloud_check"), onDeviceConfig = OnDeviceConfig(mode = InferenceMode.PREFER_ON_DEVICE, maxOutputTokens = 120))
    }

    suspend fun check(router: Router, expected: String, heard: String): Pair<SpeakVerdict, CallLog?> {
        val overlap = phraseOverlap(expected, heard)
        val threshold = Config.double("check_confidence_threshold")
        if (overlap >= 0.75 || overlap == 0.0) return verdict(overlap, null, threshold) to null
        val (text, log) = router.call("speak_check", "PREFER_ON_DEVICE", 0) {
            val r = model.generateContent(speakPrompt(expected, heard))
            r.text to r.inferenceSource.toRanOn()
        }
        val parsed = runCatching {
            val o = json.parseToJsonElement(text!!.trim().removePrefix("```json").removeSuffix("```")).jsonObject
            ModelVerdict(
                o["match"]!!.jsonPrimitive.booleanOrNull!!,
                o["confidence"]!!.jsonPrimitive.doubleOrNull!!.coerceIn(0.0, 1.0),
                o["note"]?.jsonPrimitive?.contentOrNull ?: "",
            )
        }.getOrNull()
        return verdict(overlap, parsed, threshold) to log
    }
}
