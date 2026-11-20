package com.fetch.app.audio

import android.content.Context
import android.media.MediaPlayer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import kotlinx.coroutines.suspendCancellableCoroutine
import java.util.Locale
import kotlin.coroutines.resume

/**
 * Voice lines: the mission's pre-generated Gemini TTS clips (bundled assets, so play works offline);
 * if a clip is missing, the device's own TextToSpeech says the same line (lower quality, still playable).
 */
class Voice(private val context: Context) {
    private var player: MediaPlayer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false

    init {
        tts = TextToSpeech(context) { status -> ttsReady = status == TextToSpeech.SUCCESS }
    }

    /** Plays the clip (or falls back to device speech). Returns true if the recorded clip played. */
    suspend fun play(assetPath: String, text: String, language: String, rate: Float = 1f): Boolean {
        stop()
        val fd = runCatching { context.assets.openFd(assetPath) }.getOrNull()
        if (fd == null) {
            speakWithDevice(text, language, rate)
            return false
        }
        suspendCancellableCoroutine { cont ->
            val mp = MediaPlayer()
            player = mp
            runCatching {
                mp.setDataSource(fd.fileDescriptor, fd.startOffset, fd.length)
                fd.close()
                mp.prepare()
                mp.playbackParams = mp.playbackParams.setSpeed(rate)
                mp.setOnCompletionListener { if (cont.isActive) cont.resume(Unit) }
                mp.start()
            }.onFailure { if (cont.isActive) cont.resume(Unit) }
            cont.invokeOnCancellation { stop() }
        }
        return true
    }

    private suspend fun speakWithDevice(text: String, language: String, rate: Float) {
        val engine = tts ?: return
        if (!ttsReady) return
        engine.language = Locale.forLanguageTag(language)
        engine.setSpeechRate(0.95f * rate)
        suspendCancellableCoroutine { cont ->
            engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) = Unit
                override fun onDone(utteranceId: String?) { if (cont.isActive) cont.resume(Unit) }
                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) { if (cont.isActive) cont.resume(Unit) }
            })
            engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "line")
            cont.invokeOnCancellation { engine.stop() }
        }
    }

    fun stop() {
        player?.runCatching { stop(); release() }
        player = null
        tts?.stop()
    }

    fun release() {
        stop()
        tts?.shutdown()
        tts = null
    }
}
