package com.fetch.app.ai

import com.fetch.app.Config
import com.google.firebase.Firebase
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.FunctionCallPart
import com.google.firebase.ai.type.FunctionDeclaration
import com.google.firebase.ai.type.FunctionResponsePart
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.LiveSession
import com.google.firebase.ai.type.ResponseModality
import com.google.firebase.ai.type.Schema
import com.google.firebase.ai.type.SpeechConfig
import com.google.firebase.ai.type.Tool
import com.google.firebase.ai.type.Voice
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.liveGenerationConfig
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull

/**
 * Speaking rehearsal (stage "live_talk"): a live voice conversation with Frau Weber through the Gemini Live
 * API in Firebase AI Logic, practising the first part of the German A1 speaking test (introducing yourself).
 * Cloud only by nature. The Android SDK sends the App Check token as a header on the Live connection, so it
 * works with App Check enforced (the web SDK can't yet; the web app has a turn-based version instead).
 * The model reports each answer through a tool call; code verifies it before the screen shows anything.
 * Same topics, instruction and verification as web/src/ai/liveTalk.ts.
 */
object LiveTalk {
    val TOPICS = listOf("name", "age", "country", "home", "languages", "job", "hobby")
    val LABEL_DE = mapOf("name" to "Name", "age" to "Alter", "country" to "Land", "home" to "Wohnort", "languages" to "Sprachen", "job" to "Beruf", "hobby" to "Hobby")
    val LABEL_EN = mapOf("name" to "your name", "age" to "your age", "country" to "where you're from", "home" to "where you live", "languages" to "languages you speak", "job" to "your job", "hobby" to "your hobby")

    val SYSTEM_INSTRUCTION = listOf(
        "You are Frau Weber, a warm, patient German teacher. You are helping an adult practise the first part of the speaking test of a German A1 exam: introducing yourself.",
        "Speak only simple A1 German, slowly and clearly, in short sentences. One question at a time.",
        "Start by greeting the learner and saying in German that they may invent their answers (Sie können auch etwas erfinden).",
        "Ask about these topics in this order: " + TOPICS.joinToString(", ") { "${LABEL_DE[it]} ($it)" } + ".",
        "After each answer, call note_answer with the topic, the German words the learner actually said, and whether they answered in a full sentence. Do not wait for the function result to keep talking.",
        "If the learner doesn't understand, repeat more slowly or with easier words. Only if they ask for help, give one very short hint in English.",
        "Never ask for real addresses, phone numbers, passwords or documents. Keep everything friendly and light.",
        "When all topics are done, praise the learner briefly in German, call finish_rehearsal with one short, kind tip in English, and say goodbye.",
    ).joinToString("\n")

    data class Answer(val topic: String, val words: List<String>, val fullSentence: Boolean)
    sealed interface Event {
        data class Answered(val answer: Answer) : Event
        data class Finished(val tip: String) : Event
        data class Rejected(val why: String) : Event
    }

    private val WORD = Regex("""^\p{L}[\p{L}'-]{0,23}$""")

    /** Model proposes, code verifies: one tool call → an event, or a rejection. */
    fun verify(name: String, args: Map<String, JsonElement>): Event = when (name) {
        "note_answer" -> {
            val topic = (args["topic"] as? JsonPrimitive)?.contentOrNull
            if (topic == null || topic !in TOPICS) Event.Rejected("unknown topic $topic")
            else {
                val words = ((args["words"] as? JsonArray) ?: JsonArray(emptyList()))
                    .mapNotNull { (it as? JsonPrimitive)?.takeIf { p -> p.isString }?.content }
                    // Models sometimes send "Anna." or "Hobby ist Musik." as one item: split, strip punctuation.
                    .flatMap { it.split(Regex("""\s+""")) }
                    .map { it.replace(Regex("""^["“„«(]+|[.,!?;:"”»)]+$"""), "").lowercase() }
                    .filter { WORD.matches(it) }.distinct().take(12)
                Event.Answered(Answer(topic, words, (args["full_sentence"] as? JsonPrimitive)?.booleanOrNull == true))
            }
        }
        "finish_rehearsal" -> {
            val tip = (args["tip_en"] as? JsonPrimitive)?.contentOrNull?.trim().orEmpty()
            Event.Finished(if (tip.isEmpty() || tip.length > 200 || Regex("""https?:|www\.""", RegexOption.IGNORE_CASE).containsMatchIn(tip)) "" else tip)
        }
        else -> Event.Rejected("unknown function $name")
    }

    private val tools = listOf(
        Tool.functionDeclarations(
            listOf(
                FunctionDeclaration(
                    "note_answer",
                    "Record the learner's answer to one topic of the A1 self-introduction.",
                    mapOf(
                        "topic" to Schema.enumeration(TOPICS),
                        "words" to Schema.array(Schema.string(), "German words the learner actually said, at most 12"),
                        "full_sentence" to Schema.boolean("True if the learner answered in a full German sentence"),
                    ),
                ),
                FunctionDeclaration("finish_rehearsal", "Call once at the end with one short, kind tip in English.", mapOf("tip_en" to Schema.string())),
            ),
        ),
    )

    class Session(private val live: LiveSession) {
        suspend fun stop() {
            runCatching { live.stopAudioConversation() }
            runCatching { live.close() }
        }
    }

    /** Connects and starts two-way audio (needs RECORD_AUDIO). Throws with the policy's reason if the cloud isn't available. */
    suspend fun start(router: Router, onEvent: (Event) -> Unit): Session {
        val decision = Live.choose(Stage.LIVE_TALK)
        if (decision.mode != Mode.ONLY_IN_CLOUD) error(decision.reason)
        val model = Firebase.ai(backend = GenerativeBackend.googleAI(), useLimitedUseAppCheckTokens = true).liveModel(
            Config.string("model_live"),
            liveGenerationConfig {
                responseModality = ResponseModality.AUDIO
                speechConfig = SpeechConfig(Voice(Config.string("live_voice")))
            },
            tools,
            content { text(SYSTEM_INSTRUCTION) },
        )
        var session: LiveSession? = null
        val (_, log) = router.call("live_talk", "only_in_cloud", 0, decision.reason) {
            val s = model.connect()
            s.startAudioConversation({ call: FunctionCallPart ->
                onEvent(verify(call.name, call.args))
                FunctionResponsePart(call.name, JsonObject(mapOf("ok" to JsonPrimitive(true))), call.id)
            })
            session = s
            Unit to RanOn.IN_CLOUD
        }
        return Session(session ?: error(log.error ?: "Couldn't start the conversation"))
    }
}
