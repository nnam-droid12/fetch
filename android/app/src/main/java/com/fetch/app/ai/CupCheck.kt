package com.fetch.app.ai

import org.json.JSONException
import org.json.JSONObject

/** Mirrors web/src/ai/frameCheck.ts. Model proposes, code verifies. */
data class CupCheck(val cup: Boolean, val confidence: Double, val seen: String)

sealed interface ParseResult {
    data class Ok(val value: CupCheck) : ParseResult
    data class Err(val error: String) : ParseResult
}

const val CUP_PROMPT =
    "Is there a cup in this image? Reply only with JSON: " +
        "{\"cup\": boolean, \"confidence\": number from 0 to 1, \"seen\": short description of what you see}."

private val FENCE = Regex("^`{3}(?:json)?\\s*|\\s*`{3}$", RegexOption.IGNORE_CASE)

/** Invalid output is an error, never a silent "yes". */
fun parseCupCheck(text: String): ParseResult {
    val trimmed = text.trim().replace(FENCE, "")
    val o = try {
        JSONObject(trimmed)
    } catch (_: JSONException) {
        return ParseResult.Err("Model output was not valid JSON")
    }
    val cup = o.opt("cup") as? Boolean ?: return ParseResult.Err("`cup` must be a boolean")
    val conf = (o.opt("confidence") as? Number)?.toDouble()
        ?.takeUnless { it.isNaN() } ?: return ParseResult.Err("`confidence` must be a number")
    val seen = (o.opt("seen") as? String)?.take(200) ?: ""
    return ParseResult.Ok(CupCheck(cup, conf.coerceIn(0.0, 1.0), seen))
}
