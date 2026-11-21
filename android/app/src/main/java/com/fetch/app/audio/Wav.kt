package com.fetch.app.audio

import java.nio.ByteBuffer
import java.nio.ByteOrder

/** 16-bit mono PCM → WAV (audio/wav), for short voice recordings sent to Gemini. Mirrors web/src/audio/wav.ts. */
object Wav {
    fun encode(pcm: ShortArray, sampleRate: Int): ByteArray {
        val b = ByteBuffer.allocate(44 + pcm.size * 2).order(ByteOrder.LITTLE_ENDIAN)
        b.put("RIFF".toByteArray()).putInt(36 + pcm.size * 2).put("WAVE".toByteArray())
        b.put("fmt ".toByteArray()).putInt(16).putShort(1).putShort(1).putInt(sampleRate).putInt(sampleRate * 2).putShort(2).putShort(16)
        b.put("data".toByteArray()).putInt(pcm.size * 2)
        pcm.forEach { b.putShort(it) }
        return b.array()
    }

    /** Root-mean-square loudness of a chunk, 0..32767. */
    fun rms(chunk: ShortArray, n: Int = chunk.size): Double {
        if (n == 0) return 0.0
        var sum = 0.0
        for (i in 0 until n) sum += chunk[i].toDouble() * chunk[i]
        return kotlin.math.sqrt(sum / n)
    }
}
