package com.fetch.app.progress

import com.fetch.app.game.Outcome
import org.junit.Assert.assertEquals
import org.junit.Test

/** Same cases as web/src/progress/srs.test.ts. */
class ProgressTest {
    private val t0 = 1_800_000_000_000L
    private val day = 86_400_000L

    @Test fun firstProvenGoesToBox2() {
        val w = review(null, "taza", "es", Outcome.PROVEN, t0)
        assertEquals(2, w.box)
        assertEquals(t0 + day, w.due)
    }

    @Test fun capsAtFiveAndMissedResets() {
        var w = review(null, "taza", "es", Outcome.PROVEN, t0)
        repeat(6) { w = review(w, "taza", "es", Outcome.PROVEN, t0) }
        assertEquals(5, w.box)
        w = review(w, "taza", "es", Outcome.MISSED, t0)
        assertEquals(1, w.box)
        assertEquals(t0, w.due)
    }

    @Test fun shakyKeepsBox() = assertEquals(2, review(review(null, "mesa", "es", Outcome.PROVEN, t0), "mesa", "es", Outcome.SHAKY, t0).box)
}
