package com.polyforms.shiori.shared.components.organisms

import com.polyforms.shiori.features.book.BookDraft
import com.polyforms.shiori.features.discover.ReleaseFormat
import com.polyforms.shiori.features.discover.components.organisms.wished
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookMedium
import com.polyforms.shiori.shared.L
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** What each format's section of a "+ Ajouter" offers: the iOS `AddMenuSectionTests`. */
class AddMenuSectionTest {
    @Test
    fun `a book whose recording exists offers both sections with their wish`() {
        val sections = AddMenuSection.of(listOf(BookFormat.BOOK, BookFormat.AUDIOBOOK), listOf(ReleaseFormat.BOOK, ReleaseFormat.AUDIOBOOK), emptyList())
        assertEquals(listOf(ReleaseFormat.BOOK, ReleaseFormat.AUDIOBOOK), sections.map { it.format })
        assertTrue(sections.all { it.wishes && !it.awaits })
        assertEquals(listOf(BookFormat.BOOK, BookFormat.AUDIOBOOK), sections.map { it.taken })
    }

    @Test
    fun `a recording to come is awaited in its section with no wish`() {
        val sections = AddMenuSection.of(listOf(BookFormat.BOOK), listOf(ReleaseFormat.BOOK), listOf(ReleaseFormat.AUDIOBOOK))
        assertEquals(
            listOf(
                AddMenuSection(ReleaseFormat.BOOK, taken = BookFormat.BOOK, wishes = true),
                AddMenuSection(ReleaseFormat.AUDIOBOOK, awaits = true),
            ),
            sections,
        )
    }

    @Test
    fun `a manga is taken as a manga from the book section`() {
        val sections = AddMenuSection.of(listOf(BookFormat.MANGA, BookFormat.AUDIOBOOK), listOf(ReleaseFormat.BOOK), emptyList())
        assertEquals(BookFormat.MANGA, sections.first().taken)
        assertEquals(AddMenuSection(ReleaseFormat.AUDIOBOOK, taken = BookFormat.AUDIOBOOK), sections.last())
    }

    @Test
    fun `a recording to come is wished for by awaiting it`() {
        val sections = AddMenuSection.of(listOf(BookFormat.BOOK), listOf(ReleaseFormat.BOOK), listOf(ReleaseFormat.AUDIOBOOK))
        assertEquals(listOf(AddMenuRow.WISH, AddMenuRow.AWAIT), sections.map { it.wishRow })
    }

    @Test
    fun `where every format may be taken a recording to come is taken too`() {
        val sections = AddMenuSection.of(listOf(BookFormat.BOOK), listOf(ReleaseFormat.BOOK), listOf(ReleaseFormat.AUDIOBOOK), takesEveryFormat = true)
        assertEquals(AddMenuSection(ReleaseFormat.AUDIOBOOK, taken = BookFormat.AUDIOBOOK, awaits = true), sections.last())
    }

    @Test
    fun `an edition out is wished for rather than awaited`() {
        assertEquals(AddMenuRow.WISH, AddMenuSection(ReleaseFormat.BOOK, taken = BookFormat.BOOK, wishes = true, awaits = true).wishRow)
        assertEquals(null, AddMenuSection(ReleaseFormat.AUDIOBOOK, taken = BookFormat.AUDIOBOOK).wishRow)
    }

    @Test
    fun `a format with nothing to offer has no section`() {
        assertTrue(AddMenuSection.of(emptyList(), emptyList(), emptyList()).isEmpty())
    }

    @Test
    fun `await labels say the format outside a section`() {
        assertEquals(L("Guetter la sortie audio"), ReleaseFormat.AUDIOBOOK.awaitLabel)
        assertEquals(L("Ne plus guetter la sortie audio"), ReleaseFormat.AUDIOBOOK.stopAwaitLabel)
    }

    @Test
    fun `a wish from the audio section is the recording`() {
        val draft = BookDraft(title = "La Compagnie noire", authors = listOf("Glen Cook"), format = BookFormat.BOOK, media = listOf(BookMedium.PRINT))
        val heard = draft.wished(ReleaseFormat.AUDIOBOOK)
        assertEquals(BookFormat.AUDIOBOOK, heard.format)
        assertTrue(heard.media.isEmpty())
        assertEquals(BookFormat.BOOK, heard.wished(ReleaseFormat.BOOK).format)
    }
}
