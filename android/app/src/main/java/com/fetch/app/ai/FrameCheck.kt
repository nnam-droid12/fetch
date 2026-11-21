package com.fetch.app.ai

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** Mirrors web/src/ai/frameCheck.ts: one frame + one yes/no question → validated JSON. */
data class StepCheck(val done: Boolean, val confidence: Double, val seen: String, val problem: String)

sealed interface ParseResult {
    data class Ok(val value: StepCheck) : ParseResult
    data class Err(val error: String) : ParseResult
}

fun checkPrompt(question: String): String = listOf(
    "You are checking one camera frame for a language-learning game.",
    "Question: $question",
    "Answer \"done\": true only if the answer is clearly yes in this image.",
    "Reply only with JSON: {\"done\": boolean, \"confidence\": number from 0 to 1, \"seen\": what you see in a few words, " +
        "\"problem\": if not done, what is different from the question in a few words, otherwise \"\"}.",
).joinToString("\n")

/**
 * The short form: just the verdict. On a CPU-only laptop it cut an on-device check from 31.6 s to 22.7 s
 * (eval/results/speedlab-2026-11-21.json), so devices measured as slow ask for this.
 */
fun checkPromptShort(question: String): String = listOf(
    "You are checking one camera frame for a language-learning game.",
    "Question: $question",
    "Answer \"done\": true only if the answer is clearly yes in this image.",
    "Reply only with JSON: {\"done\": boolean, \"confidence\": number from 0 to 1}.",
).joinToString("\n")

/** Short answers only where the check may run on a device measured as slow (the cloud and fast devices keep the full answer). */
fun wantShortAnswer(cloudOnly: Boolean, medianMs: Long?, slowMs: Long) = !cloudOnly && (medianMs ?: 0) > slowMs

private val FENCE = Regex("^`{3}(?:json)?\\s*|\\s*`{3}$", RegexOption.IGNORE_CASE)

/** Invalid output is an error, never a silent "yes". */
fun parseStepCheck(text: String): ParseResult {
    val o: JsonObject = try {
        Json.parseToJsonElement(text.trim().replace(FENCE, "")).jsonObject
    } catch (_: Exception) {
        return ParseResult.Err("Model output was not a JSON object")
    }
    val done = (o["done"] as? kotlinx.serialization.json.JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull
        ?: return ParseResult.Err("`done` must be a boolean")
    val conf = (o["confidence"] as? kotlinx.serialization.json.JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull
        ?.takeUnless { it.isNaN() } ?: return ParseResult.Err("`confidence` must be a number")
    val seen = o["seen"]?.jsonPrimitive?.contentOrNull?.take(200) ?: ""
    val problem = o["problem"]?.jsonPrimitive?.contentOrNull?.take(200) ?: ""
    return ParseResult.Ok(StepCheck(done, conf.coerceIn(0.0, 1.0), seen, problem))
}
