package com.polyforms.shiori.features.discover

import com.polyforms.shiori.features.book.BookDraft
import com.polyforms.shiori.features.discover.components.organisms.filled
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.ReadingStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** A suggestion or a prize taken from its page keeps what the page described. The iOS `PageViewModelTests`. */
class DraftFilledTest {
    private val shown = Book(
        id = "circe",
        title = "Circé",
        authors = listOf("Madeline Miller"),
        format = BookFormat.BOOK,
        synopsis = "La fille du soleil.",
        genre = BookGenre.FANTASY,
        pageCount = 528,
        publisher = "Pocket",
        isbn13 = "9782266296434",
        status = ReadingStatus.TO_READ,
    )

    @Test
    fun `a printed book takes the page's description and edition`() {
        val draft = BookDraft(title = "Circé", authors = listOf("Madeline Miller")).filled(shown)
        assertEquals("La fille du soleil.", draft.synopsis)
        assertEquals(BookGenre.FANTASY, draft.genre)
        assertEquals("9782266296434", draft.isbn13)
        assertEquals(528, draft.pageCount)
        assertEquals("Pocket", draft.publisher)
    }

    @Test
    fun `a recording takes the description, never the printed edition's facts`() {
        val draft = BookDraft(title = "Circé", format = BookFormat.AUDIOBOOK, media = emptyList()).filled(shown)
        assertEquals("La fille du soleil.", draft.synopsis)
        assertNull(draft.isbn13)
        assertNull(draft.pageCount)
    }

    @Test
    fun `what the draft says already stands`() {
        val draft = BookDraft(title = "Circé", synopsis = "Le sien.", isbn13 = "9780316556347").filled(shown)
        assertEquals("Le sien.", draft.synopsis)
        assertEquals("9780316556347", draft.isbn13)
    }
}
