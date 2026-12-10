package com.polyforms.shiori.features.library

import com.polyforms.shiori.features.discover.AwardMention
import com.polyforms.shiori.features.discover.LiteraryAward
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.BookOrigin
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReadingStatus
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The pile's "Livres" and its row in the library: the iOS `PileShelfTests`. */
class PileShelfTest {
    private val december = Instant.ofEpochSecond(1_796_000_000)
    private val october = Instant.ofEpochSecond(1_791_000_000)

    private fun book(id: String, genre: BookGenre? = null, added: Instant? = null, status: ReadingStatus = ReadingStatus.TO_READ, origin: BookOrigin? = null) =
        Book(id = id, title = id, authors = listOf("Frank Herbert"), status = status, genre = genre, shelvedAt = added, origin = origin)

    private val dune = book("dune", BookGenre.SCIENCE_FICTION, october)
    private val silo = book("silo", BookGenre.SCIENCE_FICTION, december, ReadingStatus.READING)
    private val piranesi = book("piranesi", BookGenre.FANTASY, december)

    private val pile = Pile(
        sections = listOf(
            PileSection(PileSectionKind.TO_FINISH, listOf(PilePick(silo))),
            PileSection(PileSectionKind.RECENTLY_ADDED, listOf(PilePick(piranesi), PilePick(dune))),
            PileSection(PileSectionKind.AWARDED, listOf(PilePick(dune, AwardMention(LiteraryAward.HUGO, 1966)))),
            PileSection(PileSectionKind.NEW_AUTHORS, listOf(PilePick(piranesi))),
        ),
    )

    @Test
    fun `lists every book once with every section holding it`() {
        val entries = pile.shelfEntries
        assertEquals(listOf("silo", "piranesi", "dune"), entries.map { it.id })
        assertEquals(listOf(PileSectionKind.RECENTLY_ADDED, PileSectionKind.AWARDED), entries.first { it.id == "dune" }.kinds)
        assertEquals(LiteraryAward.HUGO, entries.first { it.id == "dune" }.award?.award)
    }

    @Test
    fun `narrows to a reason and a genre`() {
        val entries = pile.shelfEntries
        assertEquals(listOf("dune"), entries.narrowed(PileSectionKind.AWARDED, null).map { it.id })
        assertEquals(listOf("piranesi"), entries.narrowed(null, BookGenre.FANTASY).map { it.id })
        assertTrue(entries.narrowed(PileSectionKind.NEW_AUTHORS, BookGenre.SCIENCE_FICTION).isEmpty())
    }

    @Test
    fun `offers only the reasons held and never recently added`() {
        assertEquals(listOf(PileSectionKind.TO_FINISH, PileSectionKind.AWARDED, PileSectionKind.NEW_AUTHORS), pile.shelfEntries.reasons)
        assertEquals(BookGenre.alphabetical.filter { it == BookGenre.FANTASY || it == BookGenre.SCIENCE_FICTION }, pile.shelfEntries.genres)
    }

    @Test
    fun `cuts the books by the month they were added`() {
        val months = pile.shelfEntries.months()
        assertEquals(2, months.size)
        assertEquals(listOf("silo", "piranesi"), months[0].entries.map { it.id })
        assertEquals(listOf("dune"), months[1].entries.map { it.id })
    }

    @Test
    fun `a cover says where the book came from`() {
        assertEquals(L("Chez %@", "Léa"), PileShelfEntry(book("lent", origin = BookOrigin(BookOrigin.Kind.FRIEND, "Léa")), listOf(PileSectionKind.RECOMMENDED)).originCaption)
        assertEquals("Audible", PileShelfEntry(book("heard", origin = BookOrigin(BookOrigin.Kind.AUDIBLE)), listOf(PileSectionKind.TO_FINISH)).originCaption)
        assertTrue(PileShelfEntry(dune, listOf(PileSectionKind.AWARDED)).originCaption.isEmpty())
    }

    @Test
    fun `the menu calls la suite series to continue`() {
        assertEquals(L("Séries à continuer"), PileSectionKind.NEXT_VOLUME.shelfTitle)
        assertEquals(PileSectionKind.AWARDED.title, PileSectionKind.AWARDED.shelfTitle)
    }

    @Test
    fun `the library offers the pile row only with a book to read or open`() {
        assertFalse(LibraryShelves().offersPile)
        assertTrue(LibraryShelves(toRead = listOf(dune)).offersPile)
        assertTrue(LibraryShelves(recent = listOf(silo)).offersPile)
        assertFalse(LibraryShelves(recent = listOf(book("lu", status = ReadingStatus.READ))).offersPile)
    }
}
