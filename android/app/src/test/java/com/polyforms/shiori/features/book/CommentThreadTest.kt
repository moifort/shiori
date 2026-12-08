package com.polyforms.shiori.features.book

import com.polyforms.shiori.shared.L
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

/** A book's comments as a conversation: notes before verdicts, the reader's note in its place, a month written once. */
class CommentThreadTest {
    private val zone = ZoneId.of("Europe/Paris")

    private fun day(month: Int, day: Int): Instant = LocalDateTime.of(2026, month, day, 12, 0).atZone(zone).toInstant()

    private fun friend(id: String, rating: Double? = null, favorite: Boolean = false, note: String? = null, on: Instant) =
        FriendOpinion(id, id.replaceFirstChar { it.uppercase() }, bookId = "$id-1", rating = rating, favorite = favorite, note = note, saidAt = on)

    @Test
    fun `a friend's note comes before their verdict and signs only the last line`() {
        val guillaume = friend("guillaume", rating = 4.0, note = "Le meilleur.", on = day(10, 12))

        val lines = CommentThread.lines(listOf(guillaume), null, null, zone)

        assertEquals(3, lines.size)
        assertTrue(lines[0] is CommentThread.Line.Month)
        val note = lines[1] as CommentThread.Line.Friend
        val verdict = lines[2] as CommentThread.Line.Friend
        assertEquals("Le meilleur.", note.text)
        assertTrue(note.showsName && !note.showsAvatar && !note.isVerdict)
        assertEquals(CommentThread.verdict(guillaume), verdict.text)
        assertTrue(!verdict.showsName && verdict.showsAvatar && verdict.isVerdict)
    }

    @Test
    fun `the reader's note takes its place and a month is written once`() {
        val october = friend("guillaume", rating = 4.0, on = day(10, 12))
        val early = friend("camille", favorite = true, on = day(12, 2))
        val later = friend("sophie", rating = 3.0, on = day(12, 4))

        val lines = CommentThread.lines(listOf(later, october, early), "À moi.", day(12, 3), zone)

        assertEquals(2, lines.count { it is CommentThread.Line.Month })
        assertEquals(
            listOf(lines[0].id, "guillaume-verdict", lines[2].id, "camille-verdict", "mine", "sophie-verdict"),
            lines.map { it.id },
        )
    }

    @Test
    fun `an undated note closes the conversation`() {
        val lines = CommentThread.lines(listOf(friend("camille", rating = 5.0, on = day(12, 2))), "À moi.", null, zone)

        assertEquals(CommentThread.Line.Mine("À moi."), lines.last())
    }

    @Test
    fun `a heart reads as loved without a score`() {
        assertEquals(L("J'ai adoré ❤️"), CommentThread.verdict(friend("c", rating = 5.0, favorite = true, on = Instant.now())))
        assertNull(CommentThread.verdict(friend("c", on = Instant.now())))
    }
}
