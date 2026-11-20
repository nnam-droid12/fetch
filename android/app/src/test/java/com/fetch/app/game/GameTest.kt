package com.fetch.app.game

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Same cases as the web game tests (vote, cadence, helpLadder). */
class GameTest {
    @Test fun oneLuckyFrameDoesNotPass() = assertFalse(StepVote(0.6).push(true, 0.9).passed)

    @Test fun twoOfThreePass() {
        val v = StepVote(0.6)
        v.push(true, 0.9); v.push(false)
        assertTrue(v.push(true, 0.9).passed)
    }

    @Test fun onlyLastThreeCount() {
        val v = StepVote(0.6)
        v.push(true, 0.9); v.push(false); v.push(false)
        assertFalse(v.push(true, 0.9).passed)
    }

    @Test fun lowConfidenceAndInvalidCountAsNotDone() {
        val v = StepVote(0.6)
        v.push(true, 0.3); v.push(null)
        assertEquals(0, v.push(true, 0.3).yes)
    }

    @Test fun flipsTriggerTieBreak() {
        val v = StepVote(0.6)
        listOf(true, false, true, false).forEach { v.push(it, 0.9) }
        assertEquals(3, v.flips)
        assertTrue(v.needsTieBreak(false))
        assertTrue(StepVote(0.6).needsTieBreak(true))
    }

    @Test fun cadence() {
        assertFalse(shouldCheck(10_000, true, 0, 50.0, false))
        assertTrue(shouldCheck(2000, false, 0, 50.0, false))
        assertFalse(shouldCheck(2000, false, 0, 50.0, true))
        assertFalse(shouldCheck(2000, false, 0, 1.0, false))
        assertTrue(shouldCheck(6000, false, 0, 1.0, false))
        assertEquals(0.0, frameDiff(intArrayOf(1, 2), intArrayOf(1, 2)), 0.0)
        assertEquals(255.0, frameDiff(intArrayOf(1), intArrayOf(1, 2)), 0.0)
    }

    @Test fun helpLadder() {
        assertEquals(listOf(0, 0, 1, 2, 2, 3), listOf(0L, 11_999L, 12_000L, 25_000L, 39_999L, 40_000L).map { rungAt(it) })
        assertEquals(Outcome.PROVEN, stepOutcome(transcript = false, translation = false))
        assertEquals(Outcome.SHAKY, stepOutcome(transcript = true, translation = false))
        assertEquals(Outcome.MISSED, stepOutcome(transcript = true, translation = true))
    }
}
