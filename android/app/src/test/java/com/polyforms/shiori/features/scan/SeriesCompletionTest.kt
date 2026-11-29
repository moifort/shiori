package com.polyforms.shiori.features.scan

import com.polyforms.shiori.features.book.BookDraft
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.SeriesStripItem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SeriesCompletionTest {
    private fun lacking(number: Int, forthcoming: Boolean = false) = SeriesStripItem.Missing("v$number", number, "Tome $number", forthcoming)

    @Test
    fun `the volumes out, once each, in order, beside the one scanned`() {
        val row = listOf(lacking(3), lacking(1), lacking(2), lacking(1), lacking(4, forthcoming = true))
        assertEquals(listOf(1, 3), row.volumesToComplete(2).map { it.number })
    }

    @Test
    fun `nothing once the reader holds a volume of the saga`() {
        val held = com.polyforms.shiori.shared.Book(id = "b", title = "T", authors = emptyList(), status = com.polyforms.shiori.shared.ReadingStatus.READ)
        assertTrue(listOf(lacking(1), SeriesStripItem.Owned(held)).volumesToComplete(null).isEmpty())
    }

    @Test
    fun `another edition names its own catalogue`() {
        val audio = SeriesEdition(BookLanguage.FR, BookFormat.AUDIOBOOK)
        assertEquals("sun-eater--christopher-ruocchio--audio~fr", audio.seriesId("sun-eater--christopher-ruocchio~en"))
        val print = SeriesEdition(BookLanguage.EN, BookFormat.BOOK)
        assertEquals("sun-eater--christopher-ruocchio~en", print.seriesId("sun-eater--christopher-ruocchio--audio~fr"))
    }

    @Test
    fun `the scanned edition first, then the app's language, then the recording in it`() {
        val draft = BookDraft("Kingdoms of Death", language = BookLanguage.EN, format = BookFormat.BOOK)
        val offered = SeriesEdition.offered(draft, appLanguage = BookLanguage.FR)
        assertEquals(
            listOf(SeriesEdition(BookLanguage.EN, BookFormat.BOOK), SeriesEdition(BookLanguage.FR, BookFormat.BOOK), SeriesEdition(BookLanguage.FR, BookFormat.AUDIOBOOK)),
            offered,
        )
    }
}
