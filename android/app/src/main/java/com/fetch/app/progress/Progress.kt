package com.fetch.app.progress

import android.content.Context
import com.fetch.app.game.Outcome
import com.fetch.app.mission.json
import kotlinx.serialization.Serializable

/** Leitner spaced repetition — same rules as web/src/progress/srs.ts. */
@Serializable
data class WordState(
    val lemma: String,
    val language: String,
    val box: Int,
    val status: String,
    val seen: Int,
    val lastSeen: Long,
    val due: Long,
    val gloss: String? = null,
)

val BOX_DAYS = listOf(0, 1, 3, 7, 14)
private const val DAY = 86_400_000L

fun review(prev: WordState?, lemma: String, language: String, outcome: Outcome, now: Long, gloss: String? = null): WordState {
    val box = when (outcome) {
        Outcome.PROVEN -> if (prev == null) 2 else minOf(5, prev.box + 1)
        Outcome.SHAKY -> maxOf(1, prev?.box ?: 1)
        Outcome.MISSED -> 1
    }
    return WordState(
        lemma = lemma,
        language = language,
        box = box,
        status = outcome.name.lowercase(),
        seen = (prev?.seen ?: 0) + 1,
        lastSeen = now,
        due = now + BOX_DAYS[box - 1] * DAY,
        gloss = gloss ?: prev?.gloss,
    )
}

@Serializable
private data class Stored(val words: Map<String, WordState> = emptyMap())

/** Local word progress (SharedPreferences). */
class ProgressStore(context: Context) {
    private val prefs = context.getSharedPreferences("fetch.progress", Context.MODE_PRIVATE)

    fun words(): Map<String, WordState> = runCatching {
        json.decodeFromString(Stored.serializer(), prefs.getString("v1", null) ?: return emptyMap()).words
    }.getOrDefault(emptyMap())

    fun record(language: String, results: List<Triple<String, Outcome, String>>, now: Long = System.currentTimeMillis()) {
        val words = words().toMutableMap()
        for ((lemma, outcome, gloss) in results) {
            val id = "${language}_${lemma.lowercase()}"
            words[id] = review(words[id], lemma.lowercase(), language, outcome, now, gloss)
        }
        prefs.edit().putString("v1", json.encodeToString(Stored.serializer(), Stored(words))).apply()
    }
}
