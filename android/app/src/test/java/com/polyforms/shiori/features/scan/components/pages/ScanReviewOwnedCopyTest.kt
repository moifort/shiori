package com.polyforms.shiori.features.scan.components.pages

import com.polyforms.shiori.features.book.BookDraft
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.BookMedium
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.SeriesMembership
import com.polyforms.shiori.shared.VolumeKind
import org.junit.Assert.assertEquals
import org.junit.Test

/** What saving does with the copy the reader keeps, told apart as the server does. */
class ScanReviewOwnedCopyTest {
    private val isbn = "9782266320481"

    private fun draft(isbn13: String? = isbn, media: List<BookMedium> = listOf(BookMedium.PRINT), volume: Int? = null) = BookDraft(
        title = "Dune",
        authors = listOf("Frank Herbert"),
        media = media,
        isbn13 = isbn13,
        language = BookLanguage.FR,
        series = volume?.let { SeriesMembership("dune~fr", "Dune", it, VolumeKind.MAIN) },
    )

    private fun copy(isbn13: String? = isbn, media: List<BookMedium> = listOf(BookMedium.PRINT), volume: Int? = null) = Book(
        id = "dune",
        title = "Dune",
        authors = listOf("Frank Herbert"),
        media = media,
        isbn13 = isbn13,
        language = BookLanguage.FR,
        series = volume?.let { SeriesMembership("dune~fr", "Dune", it, VolumeKind.MAIN) },
        status = ReadingStatus.READ,
    )

    @Test
    fun `the very edition scanned again joins the copy`() {
        assertEquals(OwnedCopyFate.SameEdition, ownedCopyFate(draft(), copy()))
    }

    @Test
    fun `a new medium joins the copy, whatever the ISBN`() {
        assertEquals(
            OwnedCopyFate.Joins(listOf(BookMedium.DIGITAL)),
            ownedCopyFate(draft(isbn13 = "9780441172719", media = listOf(BookMedium.DIGITAL)), copy()),
        )
    }

    @Test
    fun `another edition on the same medium is a second copy`() {
        assertEquals(OwnedCopyFate.SecondCopy, ownedCopyFate(draft(isbn13 = "9780441172719"), copy()))
    }

    @Test
    fun `another volume is a second copy, even with the same ISBN`() {
        assertEquals(OwnedCopyFate.SecondCopy, ownedCopyFate(draft(volume = 2), copy(volume = 1)))
    }
}
