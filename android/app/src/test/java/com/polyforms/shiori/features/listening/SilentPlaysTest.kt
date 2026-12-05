package com.polyforms.shiori.features.listening

import org.junit.Assert.assertEquals
import org.junit.Test

/** The watchdog's answer to a silent play: one rebuild, then give up, unless sound or the reader intervenes. */
class SilentPlaysTest {
    @Test
    fun `a first silence rebuilds, a second in a row gives up`() {
        val plays = SilentPlays()
        assertEquals(SilentPlays.Answer.REBUILD, plays.silence())
        assertEquals(SilentPlays.Answer.GIVE_UP, plays.silence())
    }

    @Test
    fun `sound coming out counts from zero`() {
        val plays = SilentPlays()
        plays.silence()
        plays.soundCame()
        assertEquals(SilentPlays.Answer.REBUILD, plays.silence())
    }

    @Test
    fun `the reader asking again counts from zero`() {
        val plays = SilentPlays()
        plays.silence()
        plays.readerAskedToPlay()
        assertEquals(SilentPlays.Answer.REBUILD, plays.silence())
    }
}
