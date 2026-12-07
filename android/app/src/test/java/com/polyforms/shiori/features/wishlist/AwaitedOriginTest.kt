package com.polyforms.shiori.features.wishlist

import com.polyforms.shiori.features.discover.AwaitedEdition
import com.polyforms.shiori.features.discover.AwaitedState
import com.polyforms.shiori.features.discover.ReleaseFormat
import com.polyforms.shiori.shared.BookLanguage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** An edition awaited from a page on no shelf is filed where a wish from that page is: Découvrir's with the discoveries, an award's with the prizes. */
class AwaitedOriginTest {
    private fun edition(origin: Wish.Origin?, bookId: String? = null) = AwaitedEdition(
        "id", ReleaseFormat.AUDIOBOOK, AwaitedState.UNANNOUNCED, "Klara and the Sun", "Klara and the Sun", BookLanguage.EN,
        listOf("Kazuo Ishiguro"), null, null, null, null, bookId, "me",
    ).copy(origin = origin)

    @Test
    fun `an edition is filed under the origin the server kept`() {
        assertEquals(WishlistSource.DISCOVERY, edition(Wish.Origin.DISCOVERY).source)
        assertEquals(WishlistSource.AWARD, edition(Wish.Origin.AWARD).source)
        assertEquals(WishlistSource.AUTHOR, edition(Wish.Origin.AUTHOR).source)
        assertEquals(WishlistSource.SCAN, edition(Wish.Origin.SCAN).source)
    }

    @Test
    fun `an edition awaited before origins were kept stays where it was`() {
        assertEquals(WishlistSource.SCAN, edition(null).source)
        assertEquals(WishlistSource.LIBRARY, edition(null, bookId = "book").source)
    }

    @Test
    fun `a discovery awaited lands in the discoveries rail`() {
        val wishlist = Wishlist(emptyList(), listOf(edition(Wish.Origin.DISCOVERY)))
        assertEquals(1, wishlist.narrowed(WishlistSource.DISCOVERY).awaited.size)
        assertTrue(wishlist.narrowed(WishlistSource.SCAN).awaited.isEmpty())
    }
}
