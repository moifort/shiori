package com.polyforms.shiori.features.library

import com.polyforms.shiori.features.wishlist.Wishlist
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.FollowedSeries
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.SeriesMembership
import com.polyforms.shiori.shared.SeriesState
import com.polyforms.shiori.shared.VolumeKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/** The lists of "Partager" as messages: a saga on one line, a year read with its stars, the site last. */
class ShareMessageTest {
    private val footer = "\n\nTélécharge Boukin pour suivre tes lectures :\nhttps://boukin.polyforms.co"

    private fun book(title: String, series: String? = null, volume: Int? = null, rating: Double? = null, shelvedAt: Instant? = null) = Book(
        id = title,
        title = title,
        authors = listOf("Dan Simmons"),
        status = ReadingStatus.READ,
        genre = BookGenre.SCIENCE_FICTION,
        series = series?.let { SeriesMembership(it, it, volume, VolumeKind.MAIN) },
        rating = rating,
        shelvedAt = shelvedAt,
    )

    @Test
    fun `a saga is one line whatever the number of its volumes loved`() {
        val text = ShareMessage.loved(listOf(book("Hyperion", "Hyperion", 1), book("La Chute d'Hyperion", "Hyperion", 2)), emptyList()).text

        assertEquals("Mes coups de cœur 📚\n\n*${BookGenre.SCIENCE_FICTION.label}*\n• Hyperion (série) — Dan Simmons$footer", text)
    }

    @Test
    fun `the year read counts its books and sagas with their stars`() {
        val now = Instant.ofEpochSecond(1_796_000_000)
        val since = now.minusSeconds(365L * 86_400)
        fun daysAgo(days: Long) = now.minusSeconds(days * 86_400)
        val message = ShareMessage.readLastYear(
            listOf(
                book("Hyperion", "Hyperion", 1, rating = 5.0, shelvedAt = daysAgo(10)),
                book("La Chute d'Hyperion", "Hyperion", 2, rating = 4.0, shelvedAt = daysAgo(20)),
                book("Les Fils de l'homme", rating = 3.5, shelvedAt = daysAgo(30)),
                book("L'Échiquier du mal", rating = 5.0, shelvedAt = daysAgo(400)),
            ),
            since,
        )

        assertEquals(3, message.bookCount)
        assertTrue(message.text.contains("• Hyperion (série, 2 tomes) — Dan Simmons ★★★★½"))
        assertTrue(message.text.contains("• Les Fils de l'homme — Dan Simmons ★★★½"))
        assertTrue(!message.text.contains("Échiquier"))
        assertTrue(message.text.endsWith(footer))
    }

    @Test
    fun `one book ends with the site link, like the lists`() {
        assertEquals("Hyperion — Dan Simmons$footer", ShareMessage.book(book("Hyperion")).text)
    }

    @Test
    fun `a hearted saga alone is not an empty list`() {
        val message = ShareMessage.loved(
            emptyList(),
            listOf(
                FollowedSeries(
                    seriesId = "stormlight",
                    name = "Les Archives de Roshar",
                    author = "Brandon Sanderson",
                    language = BookLanguage.FR,
                    state = SeriesState.IN_PROGRESS,
                    genre = BookGenre.FANTASY,
                    ownedCount = 4,
                ),
            ),
        )

        assertFalse(message.isEmpty)
        assertEquals(1, message.bookCount)
        assertEquals("Mes coups de cœur 📚\n\n*${BookGenre.FANTASY.label}*\n• Les Archives de Roshar (série) — Brandon Sanderson$footer", message.text)
    }

    @Test
    fun `an empty list says so`() {
        assertTrue(ShareMessage.loved(emptyList(), emptyList()).isEmpty)
        assertTrue(ShareMessage.wishlist(Wishlist()).isEmpty)
    }
}
