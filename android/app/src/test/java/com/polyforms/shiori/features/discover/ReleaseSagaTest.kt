package com.polyforms.shiori.features.discover

import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.SeriesMembership
import com.polyforms.shiori.shared.SeriesStripItem
import com.polyforms.shiori.shared.VolumeKind
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

/** The saga of a book the reader does not hold, as its page draws it: read from the saga the server names on the release, this book in its place. */
class ReleaseSagaTest {
    private val edition = Book(
        id = "awaited-sun-eater-4",
        title = "Kingdoms of Death",
        authors = listOf("Christopher Ruocchio"),
        format = BookFormat.AUDIOBOOK,
        series = SeriesMembership("sun-eater--christopher-ruocchio--audio~fr", "The Sun Eater", 4, VolumeKind.MAIN),
        status = ReadingStatus.TO_READ,
    )

    private fun lacking(number: Int): SeriesStripItem = SeriesStripItem.Missing("v$number", number, "Tome $number", forthcoming = false)

    @Test
    fun `the book takes its place in the row`() {
        val (volumes, currentId) = ReleaseSaga.row(listOf(lacking(1), lacking(2), lacking(3), lacking(4), lacking(5)), edition)
        assertEquals(listOf("missing-v1", "missing-v2", "missing-v3", edition.id, "missing-v5"), volumes.map { it.id })
        assertEquals(edition.id, currentId)
    }

    @Test
    fun `a volume the catalogue does not list yet still has its place`() {
        val (volumes, _) = ReleaseSaga.row(listOf(lacking(1), lacking(2), lacking(7)), edition)
        assertEquals(listOf("missing-v1", "missing-v2", edition.id, "missing-v7"), volumes.map { it.id })
    }

    @Test
    fun `a saga nobody catalogued draws the book alone`() {
        val (volumes, currentId) = ReleaseSaga.row(emptyList(), edition)
        assertEquals(listOf(edition.id), volumes.map { it.id })
        assertEquals(edition.id, currentId)
    }

    @Test
    fun `the reader's own copy of that volume is ringed`() {
        val held = Book(id = "my-copy", title = edition.title, authors = edition.authors, series = edition.series, status = ReadingStatus.READ)
        val (volumes, currentId) = ReleaseSaga.row(listOf(lacking(3), SeriesStripItem.Owned(held), lacking(5)), edition)
        assertEquals(listOf("missing-v3", "my-copy", "missing-v5"), volumes.map { it.id })
        assertEquals("my-copy", currentId)
    }

    @Test
    fun `with no copy the saga is the one named on the release, in its edition`() = runBlocking {
        val asked = mutableListOf<String>()
        val saga = ReleaseSaga(sagaVolumes = { id, language -> asked += "$id $language"; emptyList() })
        saga.load(edition)
        assertEquals(listOf("sun-eater--christopher-ruocchio--audio~fr ${BookLanguage.FR}"), asked)
        assertEquals(listOf(edition.id), saga.volumes.map { it.id })
    }
}
