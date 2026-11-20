package com.fetch.app.coop

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/** One utterance → transcript via Android's SpeechRecognizer. Only the text is used, never audio. */
object Speech {
    fun available(context: Context) = SpeechRecognizer.isRecognitionAvailable(context)

    private val BCP47 = mapOf("es" to "es-ES", "fr" to "fr-FR", "de" to "de-DE")

    /** Must be called from the main thread. Returns "" if nothing was recognised. */
    suspend fun listenOnce(context: Context, language: String, onPartial: (String) -> Unit = {}): String =
        suspendCancellableCoroutine { cont ->
            val rec = SpeechRecognizer.createSpeechRecognizer(context)
            // Recognizers often end at the first pause, or report nothing final after hearing words:
            // keep the best partial transcript and use it if the final one is empty.
            var lastPartial = ""
            fun finish(text: String) {
                rec.destroy()
                if (cont.isActive) cont.resume(text.ifBlank { lastPartial })
            }
            rec.setRecognitionListener(object : RecognitionListener {
                override fun onResults(results: Bundle?) = finish(results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty())
                override fun onPartialResults(partialResults: Bundle?) {
                    partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.takeIf { it.isNotBlank() }?.let {
                        lastPartial = it
                        onPartial(it)
                    }
                }
                override fun onError(error: Int) = finish("")
                override fun onReadyForSpeech(params: Bundle?) = Unit
                override fun onBeginningOfSpeech() = Unit
                override fun onRmsChanged(rmsdB: Float) = Unit
                override fun onBufferReceived(buffer: ByteArray?) = Unit
                override fun onEndOfSpeech() = Unit
                override fun onEvent(eventType: Int, params: Bundle?) = Unit
            })
            rec.startListening(
                Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, BCP47[language] ?: language)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    // Learners pause mid-sentence: wait longer before deciding they've finished.
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 4000L)
                },
            )
            cont.invokeOnCancellation { rec.destroy() }
        }
}
