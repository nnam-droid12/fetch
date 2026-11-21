package com.fetch.app.ai

import com.fetch.app.mission.json
import com.google.firebase.ai.type.content
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Speech to text when the phone has no on-device recognizer (stage "transcribe") — the Kotlin port of
 * web/src/ai/transcribe.ts. On-device models don't take audio yet, so this is ONLY_IN_CLOUD: the short
 * recording goes to Gemini through Firebase AI Logic, never to a third-party speech service.
 */
private val LANGUAGE_NAME = mapOf("es" to "Spanish", "fr" to "French", "de" to "German")

fun transcribePrompt(language: String) =
    "Transcribe exactly what the speaker says in this ${LANGUAGE_NAME[language] ?: language} recording. Do not translate or correct it. If nothing is said, use \"\". Reply only with JSON: {\"text\": \"...\"}"

fun parseTranscript(text: String): String? = runCatching {
    json.parseToJsonElement(text.trim().removePrefix("```json").removeSuffix("```").trim()).jsonObject["text"]?.jsonPrimitive?.contentOrNull?.trim()?.take(400)
}.getOrNull()

object Transcribe {
    suspend fun text(router: Router, wav: ByteArray, language: String): String {
        val decision = Live.choose(Stage.TRANSCRIBE)
        val mode = decision.mode.sdk() ?: return ""
        val (text, _) = router.call("transcribe", mode.toString(), wav.size, decision.reason) {
            val r = Models.text(mode, 200).generateContent(
                content {
                    inlineData(wav, "audio/wav")
                    text(transcribePrompt(language))
                },
            )
            r.text to r.inferenceSource.toRanOn()
        }
        return text?.let(::parseTranscript).orEmpty()
    }
}
