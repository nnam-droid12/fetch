package com.fetch.app.mission

import android.content.Context
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Same JSON as web/src/mission/types.ts (files are shared from /shared, bundled as assets). */
@Serializable
data class CastMember(
    val id: String,
    val name: String,
    val role: String,
    val personality: String = "",
    val voice: String = "",
    val director_notes: String = "",
    val tts_tag: String = "",
)

@Serializable
data class Step(
    val id: String = "",
    val speaker: String,
    val line: String,
    val line_simple: String,
    val line_en: String,
    val visual_check: String,
    val objects: List<String> = emptyList(),
    val verb: String,
    val new_words: List<String> = emptyList(),
    val cefr: String = "A1",
)

@Serializable
data class Line(val id: String = "", val speaker: String, val line: String)

@Serializable
data class Mission(
    val id: String,
    val version: Int = 1,
    val title: String,
    val theme: String,
    val language: String,
    val level: String,
    val cast: List<CastMember>,
    val steps: List<Step>,
    val praise: List<Line>,
    val finale: Line,
) {
    fun speaker(id: String): CastMember = cast.firstOrNull { it.id == id } ?: cast.first()

    /** Asset path of a voice clip; built-in missions ship their audio under missions/<id>/. */
    fun clipAsset(clipId: String) = "missions/$id/$clipId.mp3"
}

val json = Json { ignoreUnknownKeys = true }

@Serializable
data class FallbackDraft(val title: String, val steps: List<Step>, val praise: List<Line>, val finale: Line)

@Serializable
data class Theme(val id: String, val title: String, val cast: List<CastMember>)

/** "Mission complete" in the mission's language (the scorecard heading). Mirrors web missionDone. */
fun missionDone(language: String) = when (language) {
    "fr" -> "Mission accomplie."
    "de" -> "Mission erfüllt."
    else -> "Misión cumplida."
}

object Missions {
    fun parse(text: String): Mission = json.decodeFromString(Mission.serializer(), text)

    private fun asset(context: Context, path: String) = context.assets.open(path).bufferedReader().use { it.readText() }

    fun demo(context: Context): Mission = parse(asset(context, "missions/demo-heist-es.json"))

    /** Exam Ready: German A1 — listening practice for the A1 exam (shared/missions/visa-a1-de.json). */
    fun exam(context: Context): Mission = parse(asset(context, "missions/visa-a1-de.json"))
    const val EXAM_ID = "visa-a1-de"

    /** The safe gesture missions (shared/missions/fallback-gestures.json), voiced by the Heist cast. */
    fun fallbacks(context: Context): List<Mission> = fallbacks(asset(context, "missions/fallback-gestures.json"), asset(context, "themes.json"))

    fun fallbacks(fallbackJson: String, themesJson: String): List<Mission> {
        val theme = json.decodeFromString(kotlinx.serialization.builtins.ListSerializer(Theme.serializer()), themesJson).first { it.id == "heist" }
        val root = json.parseToJsonElement(fallbackJson) as kotlinx.serialization.json.JsonObject
        val cast = { s: String -> if (s == "a") theme.cast[0].id else theme.cast[1].id }
        return listOf("es", "fr", "de").mapNotNull { lang ->
            val d = root[lang]?.let { json.decodeFromJsonElement(FallbackDraft.serializer(), it) } ?: return@mapNotNull null
            Mission(
                id = "fallback-gestures-$lang",
                title = "Warm-up drill",
                theme = theme.id,
                language = lang,
                level = "A1",
                cast = theme.cast,
                steps = d.steps.mapIndexed { i, st -> st.copy(id = "s${i + 1}", speaker = cast(st.speaker)) },
                praise = d.praise.mapIndexed { i, p -> p.copy(id = "p${i + 1}", speaker = cast(p.speaker)) },
                finale = d.finale.copy(id = "fin", speaker = cast(d.finale.speaker)),
            )
        }
    }
}
