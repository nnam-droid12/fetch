package com.fetch.app.game

import kotlin.math.abs

/**
 * Game logic shared in spirit with web/src/game (vote.ts, cadence.ts, helpLadder.ts) — same rules,
 * same numbers, tested the same way.
 */

/** "Model proposes, code verifies": a step passes when `need` of the last `window` checks say done. */
class StepVote(private val threshold: Double, private val window: Int = 3, private val need: Int = 2) {
    private val history = mutableListOf<Boolean>()
    var flips = 0
        private set

    data class State(val passed: Boolean, val yes: Int, val recent: List<Boolean>, val flips: Int)

    /** `done == null` means the model's output was invalid or the call failed: counts as not done. */
    fun push(done: Boolean?, confidence: Double = 0.0): State {
        val yes = done == true && confidence >= threshold
        history.lastOrNull()?.let { if (it != yes) flips++ }
        history += yes
        return state()
    }

    fun state(): State {
        val recent = history.takeLast(window)
        val yes = recent.count { it }
        return State(yes >= need, yes, recent, flips)
    }

    fun needsTieBreak(isFinalStep: Boolean) = isFinalStep || flips >= 3

    fun reset() {
        history.clear()
        flips = 0
    }
}

/** Mean absolute difference (0..255) between two equally sized grayscale thumbnails. */
fun frameDiff(a: IntArray, b: IntArray): Double {
    if (a.isEmpty() || a.size != b.size) return 255.0
    var sum = 0L
    for (i in a.indices) sum += abs(a[i] - b[i])
    return sum.toDouble() / a.size
}

data class Cadence(
    val onDeviceIntervalMs: Long = 1500,
    val cloudIntervalMs: Long = 3000,
    val stillThreshold: Double = 4.0,
    val maxIdleMs: Long = 6000,
)

/** Never two checks in flight; respect the interval; skip the model when nothing moved (but not forever). */
fun shouldCheck(nowMs: Long, inFlight: Boolean, lastStartMs: Long, lastDiff: Double, cloud: Boolean, c: Cadence = Cadence()): Boolean {
    if (inFlight) return false
    val since = nowMs - lastStartMs
    if (since < if (cloud) c.cloudIntervalMs else c.onDeviceIntervalMs) return false
    if (lastDiff < c.stillThreshold && since < c.maxIdleMs) return false
    return true
}

/** Help ladder: 0 none, 1 slow line, 2 words offered, 3 English offered (word missed). */
data class Ladder(val slowMs: Long = 12_000, val transcriptMs: Long = 25_000, val translationMs: Long = 40_000)

fun rungAt(elapsedMs: Long, l: Ladder = Ladder()): Int = when {
    elapsedMs >= l.translationMs -> 3
    elapsedMs >= l.transcriptMs -> 2
    elapsedMs >= l.slowMs -> 1
    else -> 0
}

enum class Outcome(val points: Int) { PROVEN(3), SHAKY(1), MISSED(0) }

fun stepOutcome(transcript: Boolean, translation: Boolean): Outcome = when {
    translation -> Outcome.MISSED
    transcript -> Outcome.SHAKY
    else -> Outcome.PROVEN
}
