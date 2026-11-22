package com.fetch.app.coop

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import com.fetch.app.ai.Router
import com.fetch.app.ai.Transcribe
import com.fetch.app.audio.Wav
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume

/**
 * Speech to text, the same way as the web app: the phone's on-device recognizer when it has one (Android 12+),
 * otherwise a short recording that Gemini transcribes through Firebase AI Logic — never a third-party speech
 * service. Only the transcript is kept.
 */
object Speech {
    enum class Where { ON_DEVICE, GEMINI }

    fun where(context: Context): Where =
        if (Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) Where.ON_DEVICE else Where.GEMINI

    private val BCP47 = mapOf("es" to "es-ES", "fr" to "fr-FR", "de" to "de-DE")

    /** Must be called from the main thread. Returns "" if nothing was heard. */
    suspend fun listenOnce(context: Context, router: Router, language: String, onPartial: (String) -> Unit = {}): String =
        when (where(context)) {
            Where.ON_DEVICE -> recognize(context, language, onPartial)
            Where.GEMINI -> {
                onPartial("Recording… stop talking to finish")
                val pcm = record()
                if (pcm.isEmpty()) "" else Transcribe.text(router, Wav.encode(pcm, RATE), language)
            }
        }

    private const val RATE = 16_000

    /**
     * Records until ~1.5 s of quiet after speech, or 10 s at most (6 s if nothing is said).
     * Needs RECORD_AUDIO, which the screens request before calling.
     */
    @SuppressLint("MissingPermission")
    private suspend fun record(): ShortArray = withContext(Dispatchers.IO) {
        val min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val rec = runCatching { AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, RATE)) }.getOrNull()
            ?: return@withContext ShortArray(0)
        if (rec.state != AudioRecord.STATE_INITIALIZED) {
            rec.release()
            return@withContext ShortArray(0)
        }
        val out = ArrayList<Short>(RATE * 10)
        val chunk = ShortArray(RATE / 10) // 100 ms
        var heard = false
        var quietMs = 0
        var totalMs = 0
        rec.startRecording()
        try {
            while (totalMs < 10_000 && !(heard && quietMs >= 1_500) && !(!heard && totalMs >= 6_000)) {
                val n = rec.read(chunk, 0, chunk.size)
                if (n <= 0) break
                for (i in 0 until n) out.add(chunk[i])
                totalMs += 100
                if (Wav.rms(chunk, n) > 700) {
                    heard = true
                    quietMs = 0
                } else if (heard) {
                    quietMs += 100
                }
            }
        } finally {
            rec.stop()
            rec.release()
        }
        if (heard) out.toShortArray() else ShortArray(0)
    }

    private suspend fun recognize(context: Context, language: String, onPartial: (String) -> Unit): String =
        suspendCancellableCoroutine { cont ->
            val rec = if (Build.VERSION.SDK_INT >= 31) SpeechRecognizer.createOnDeviceSpeechRecognizer(context) else SpeechRecognizer.createSpeechRecognizer(context)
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
                    putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                    // Learners pause mid-sentence: wait longer before deciding they've finished.
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 4000L)
                },
            )
            cont.invokeOnCancellation { rec.destroy() }
        }

    /**
     * Hands-free commands: keeps the phone's ON-DEVICE recognizer listening (restarting after each phrase)
     * and hands each phrase to [onPhrase]. Returns null when there is no on-device recognizer, so voice
     * commands never send audio anywhere. Call from the main thread; call the returned function to stop.
     */
    fun commandLoop(context: Context, language: String, onPhrase: (String) -> Unit): (() -> Unit)? {
        if (where(context) != Where.ON_DEVICE || Build.VERSION.SDK_INT < 31) return null
        var stopped = false
        var rec: SpeechRecognizer? = null
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, BCP47[language] ?: language)
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        }
        fun begin() {
            if (stopped) return
            rec?.destroy()
            rec = SpeechRecognizer.createOnDeviceSpeechRecognizer(context).also { r ->
                r.setRecognitionListener(object : RecognitionListener {
                    override fun onResults(results: Bundle?) {
                        results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.let(onPhrase)
                        begin()
                    }
                    override fun onError(error: Int) = begin()
                    override fun onPartialResults(partialResults: Bundle?) = Unit
                    override fun onReadyForSpeech(params: Bundle?) = Unit
                    override fun onBeginningOfSpeech() = Unit
                    override fun onRmsChanged(rmsdB: Float) = Unit
                    override fun onBufferReceived(buffer: ByteArray?) = Unit
                    override fun onEndOfSpeech() = Unit
                    override fun onEvent(eventType: Int, params: Bundle?) = Unit
                })
                r.startListening(intent)
            }
        }
        begin()
        return {
            stopped = true
            rec?.destroy()
        }
    }
}
