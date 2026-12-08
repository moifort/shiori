package com.polyforms.shiori.features.wishlist

import com.polyforms.shiori.features.discover.AwaitedEdition
import com.polyforms.shiori.features.discover.AwaitedState
import com.polyforms.shiori.features.discover.ReleaseFormat
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.DateText
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReleaseDateText
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** How the wishlist files and labels an edition awaited: by the page it was awaited from, under its day, greyed when it cannot be had yet. */
class WishlistShelvesTest {
    private fun edition(
        id: String,
        state: AwaitedState,
        date: String? = null,
        bookId: String? = "book",
        awaitedAt: Instant? = Instant.ofEpochSecond(1_000),
        recommendedBy: String? = null,
        seenAt: Instant? = null,
    ) = AwaitedEdition(
        id, ReleaseFormat.AUDIOBOOK, state, id, id, BookLanguage.EN, listOf("Author"), date, null, null, awaitedAt, bookId, "me",
    ).copy(recommendedBy = recommendedBy, seenAt = seenAt)

    @Test
    fun `an edition is filed under the page it was awaited from`() {
        assertEquals(WishlistSource.LIBRARY, edition("own", AwaitedState.UNANNOUNCED).source)
        assertEquals(WishlistSource.FRIEND, edition("friend", AwaitedState.UNANNOUNCED, recommendedBy = "Sophie").source)
        assertEquals(WishlistSource.SCAN, edition("scan", AwaitedState.UNANNOUNCED, bookId = null).source)
    }

    @Test
    fun `a dated edition stays bright under its day`() {
        val dated = edition("dated", AwaitedState.ANNOUNCED, date = "2099-02-12")
        assertFalse(dated.isUnavailable)
        assertEquals(ReleaseDateText.short("2099-02-12"), dated.wishlistCaption)
    }

    @Test
    fun `an edition with no day is unavailable`() {
        val unannounced = edition("none", AwaitedState.UNANNOUNCED)
        assertTrue(unannounced.isUnavailable)
        assertEquals(L("Indisponible"), unannounced.wishlistCaption)
        assertTrue(edition("undated", AwaitedState.ANNOUNCED).isUnavailable)
    }

    @Test
    fun `an edition out is a wish like any other`() {
        val out = edition("out", AwaitedState.AVAILABLE, date = "2026-12-04")
        assertFalse(out.isUnavailable)
        assertNull(out.wishlistCaption)
        val fromFriend = edition("friend", AwaitedState.AVAILABLE, date = "2026-12-04", recommendedBy = "Marie Curie")
        assertEquals(L("Par %@", "Marie"), WishlistEntry.OfEdition(fromFriend).originCaption)
        assertEquals(DateText.dayMonthShort(DateText.local(Instant.ofEpochSecond(1_000))), WishlistEntry.OfEdition(out).originCaption)
    }

    @Test
    fun `the mosaic says where an edition not to be had came from`() {
        assertEquals(L("Autre édition"), edition("mine", AwaitedState.UNANNOUNCED).mosaicCaption)
        assertEquals(L("Scanné"), edition("scan", AwaitedState.UNANNOUNCED, bookId = null).mosaicCaption)
        assertEquals(L("Par %@", "Léa"), edition("friend", AwaitedState.UNANNOUNCED, recommendedBy = "Léa Martin").mosaicCaption)
        assertEquals(ReleaseDateText.short("2099-02-12"), edition("dated", AwaitedState.ANNOUNCED, date = "2099-02-12").mosaicCaption)
        assertEquals(L("Autre édition"), edition("out", AwaitedState.AVAILABLE, date = "2026-12-04").mosaicCaption)
    }

    @Test
    fun `every cover of the mosaic says where it came from`() {
        val wish = Wish(
            "w", "Dune", listOf("Frank Herbert"), com.polyforms.shiori.shared.BookFormat.BOOK, null, null, null, null, null,
            Wish.Origin.DISCOVERY, null, null, Instant.ofEpochSecond(1_000),
        )
        assertEquals(L("Découverte"), WishlistEntry.OfWish(wish).mosaicCaption)
        val friendOut = edition("friend", AwaitedState.AVAILABLE, recommendedBy = "Léa Martin")
        assertEquals(L("Par %@", "Léa"), WishlistEntry.OfEdition(friendOut).mosaicCaption)
    }

    @Test
    fun `the unavailable filter keeps only what cannot be had`() {
        val list = Wishlist(awaited = listOf(
            edition("none", AwaitedState.UNANNOUNCED),
            edition("dated", AwaitedState.ANNOUNCED, date = "2099-02-12"),
            edition("out", AwaitedState.AVAILABLE),
        ))
        assertEquals(listOf("none"), list.narrowed(unavailable = true).awaited.map { it.id })
        assertEquals(list, list.narrowed(unavailable = false))
    }

    @Test
    fun `every source is worded for one book`() {
        val words = mapOf(
            WishlistSource.LIBRARY to L("Autre édition"),
            WishlistSource.FRIEND to L("Un ami"),
            WishlistSource.DISCOVERY to L("Découverte"),
            WishlistSource.AWARD to L("Primé"),
            WishlistSource.AUTHOR to L("Auteur"),
            WishlistSource.SCAN to L("Scanné"),
            WishlistSource.GOODREADS to "Goodreads",
        )
        WishlistSource.entries.forEach { assertEquals(words[it], it.caption()) }
        assertEquals(L("Par %@", "Léa"), WishlistSource.FRIEND.caption(friend = "Léa Martin"))
        assertEquals("Prix Hugo", WishlistSource.AWARD.caption(award = "Prix Hugo"))
        assertEquals("Sanderson", WishlistSource.AUTHOR.caption(authors = listOf("Brandon Sanderson")))
    }

    @Test
    fun `an edition awaited from Discover says so at its foot`() {
        assertEquals(L("Découverte"), edition("discovered", AwaitedState.UNANNOUNCED).copy(origin = Wish.Origin.DISCOVERY).mosaicCaption)
        assertEquals(L("Primé"), edition("awarded", AwaitedState.UNANNOUNCED).copy(origin = Wish.Origin.AWARD).mosaicCaption)
        assertEquals("Author", edition("author", AwaitedState.UNANNOUNCED).copy(origin = Wish.Origin.AUTHOR).mosaicCaption)
    }

    @Test
    fun `an edition comes back up when the watch sees it again`() {
        val seen = Instant.ofEpochSecond(5_000)
        assertEquals(seen, edition("seen", AwaitedState.AVAILABLE, seenAt = seen).addedAt)
        assertEquals(Instant.ofEpochSecond(1_000), edition("older", AwaitedState.AVAILABLE, seenAt = Instant.ofEpochSecond(10)).addedAt)
        assertEquals(Instant.ofEpochSecond(1_000), edition("never", AwaitedState.UNANNOUNCED).addedAt)
    }

    @Test
    fun `a way in narrows the editions too`() {
        val list = Wishlist(awaited = listOf(edition("own", AwaitedState.UNANNOUNCED), edition("friend", AwaitedState.UNANNOUNCED, recommendedBy = "Sophie")))
        assertEquals(listOf("friend"), list.narrowed(WishlistSource.FRIEND).awaited.map { it.id })
        assertEquals(listOf(WishlistSource.LIBRARY, WishlistSource.FRIEND), list.sources)
    }
}
