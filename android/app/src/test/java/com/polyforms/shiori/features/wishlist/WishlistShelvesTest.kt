package com.polyforms.shiori.features.wishlist

import com.polyforms.shiori.features.discover.AwaitedEdition
import com.polyforms.shiori.features.discover.AwaitedState
import com.polyforms.shiori.features.discover.LiteraryAward
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookGenre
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
        availableSince: Instant? = null,
    ) = AwaitedEdition(
        id, ReleaseFormat.AUDIOBOOK, state, id, id, BookLanguage.EN, listOf("Author"), date, null, null, awaitedAt, bookId, "me",
    ).copy(recommendedBy = recommendedBy, seenAt = seenAt, availableSince = availableSince)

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
        assertEquals(WishlistFoot("Marie"), WishlistEntry.OfEdition(fromFriend).foot(WishlistRail.Source(WishlistSource.FRIEND)))
        assertEquals(WishlistFoot(day), WishlistEntry.OfEdition(out).foot(WishlistRail.Source(WishlistSource.LIBRARY)))
    }

    private val day = DateText.dayMonthShort(DateText.local(Instant.ofEpochSecond(1_000)))

    private fun wish(origin: Wish.Origin, label: String? = null, genre: BookGenre? = null, wishedAt: Instant = Instant.ofEpochSecond(1_000)) =
        WishlistEntry.OfWish(
            Wish("w", "Dune", listOf("Frank Herbert"), BookFormat.BOOK, null, null, null, null, null, origin, label, null, wishedAt, genre = genre),
        )

    @Test
    fun `recently added says how long ago`() {
        val now = Instant.ofEpochSecond(1_000_000)
        assertEquals(L("Il y a %lldj", 6), wish(Wish.Origin.DISCOVERY, wishedAt = now.minusSeconds(6 * 86_400)).foot(WishlistRail.Recent, now).text)
        assertEquals(L("Ajouté"), wish(Wish.Origin.DISCOVERY, wishedAt = now).foot(WishlistRail.Recent, now).text)
    }

    @Test
    fun `each rail says what its header leaves out`() {
        assertEquals("Marie-Christine", wish(Wish.Origin.FRIEND, "Marie-Christine Dupont").foot(WishlistRail.Source(WishlistSource.FRIEND)).text)
        assertEquals("Hugo 2022", wish(Wish.Origin.AWARD, "Hugo 2022").foot(WishlistRail.Source(WishlistSource.AWARD)).text)
        // Wished before the year was kept: the award's name, short.
        assertEquals("Hugo", wish(Wish.Origin.AWARD, LiteraryAward.HUGO.displayName).foot(WishlistRail.Source(WishlistSource.AWARD)).text)
        assertEquals("F. Herbert", wish(Wish.Origin.AUTHOR).foot(WishlistRail.Source(WishlistSource.AUTHOR)).text)
        for (source in listOf(WishlistSource.LIBRARY, WishlistSource.DISCOVERY, WishlistSource.SCAN, WishlistSource.GOODREADS)) {
            assertEquals(BookGenre.SCIENCE_FICTION.shortLabel, wish(Wish.Origin.SCAN, genre = BookGenre.SCIENCE_FICTION).foot(WishlistRail.Source(source)).text)
        }
        assertEquals(day, wish(Wish.Origin.SCAN).foot(WishlistRail.Source(WishlistSource.SCAN)).text)
        assertEquals("U. Le Guin", com.polyforms.shiori.features.news.NewsShelves.shortName("Ursula K. Le Guin"))
    }

    @Test
    fun `an announced edition says its release day in every rail`() {
        val dated = WishlistEntry.OfEdition(edition("dated", AwaitedState.ANNOUNCED, date = "2099-02-12", recommendedBy = "Léa"))
        val release = WishlistFoot(ReleaseDateText.short("2099-02-12"), isReleaseDay = true)
        assertEquals(release, dated.foot(WishlistRail.Recent))
        assertEquals(release, dated.foot(WishlistRail.Source(WishlistSource.FRIEND)))
        assertEquals(release, dated.mosaicFoot)
    }

    @Test
    fun `an edition not to be had says what its rail says`() {
        val greyed = WishlistEntry.OfEdition(edition("none", AwaitedState.UNANNOUNCED, recommendedBy = "Léa Martin"))
        assertEquals(WishlistFoot("Léa"), greyed.foot(WishlistRail.Source(WishlistSource.FRIEND)))
        assertEquals(WishlistFoot("Léa"), greyed.mosaicFoot)
    }

    @Test
    fun `the mosaic never leaves a foot empty`() {
        assertEquals(day, wish(Wish.Origin.DISCOVERY).mosaicFoot.text)
        assertEquals(day, wish(Wish.Origin.FRIEND).mosaicFoot.text)
        assertEquals(day, WishlistEntry.OfEdition(edition("awarded", AwaitedState.UNANNOUNCED).copy(origin = Wish.Origin.AWARD)).mosaicFoot.text)
        assertEquals("Author", WishlistEntry.OfEdition(edition("author", AwaitedState.UNANNOUNCED).copy(origin = Wish.Origin.AUTHOR)).mosaicFoot.text)
    }

    @Test
    fun `a rail holds everything, what can be had first`() {
        val list = Wishlist(
            wishes = listOf((wish(Wish.Origin.FRIEND, "Léa Martin") as WishlistEntry.OfWish).wish),
            awaited = listOf(
                edition("none-new", AwaitedState.UNANNOUNCED, awaitedAt = Instant.ofEpochSecond(5_000), recommendedBy = "Léa"),
                edition("dated", AwaitedState.ANNOUNCED, date = "2099-02-12", awaitedAt = Instant.ofEpochSecond(4_000), recommendedBy = "Léa"),
                edition("out", AwaitedState.AVAILABLE, awaitedAt = Instant.ofEpochSecond(3_000), recommendedBy = "Léa"),
                edition("none-old", AwaitedState.UNANNOUNCED, awaitedAt = Instant.ofEpochSecond(2_000), recommendedBy = "Léa"),
            ),
        )
        val rail = list.narrowed(WishlistSource.FRIEND).entries.availableFirst
        assertEquals(listOf("awaited-out", "wish-w", "awaited-dated", "awaited-none-new", "awaited-none-old"), rail.map { it.cover.id })
        // "Livres", opened from that rail, keeps the same order within a month.
        assertEquals(rail, list.narrowed(WishlistSource.FRIEND).months().flatMap { it.entries })
    }

    @Test
    fun `the available filter keeps only what can be had now`() {
        val list = Wishlist(awaited = listOf(
            edition("none", AwaitedState.UNANNOUNCED),
            edition("dated", AwaitedState.ANNOUNCED, date = "2099-02-12"),
            edition("out", AwaitedState.AVAILABLE),
        ))
        assertEquals(listOf("out"), list.narrowed(available = true).awaited.map { it.id })
        assertTrue(list.narrowed(available = true).entries.all { it.isAvailable })
        assertEquals(list, list.narrowed(available = false))
    }

    @Test
    fun `every source is worded for one book`() {
        val words = mapOf(
            WishlistSource.LIBRARY to L("Bibliothèque"),
            WishlistSource.FRIEND to L("Un ami"),
            WishlistSource.DISCOVERY to L("Découverte"),
            WishlistSource.AWARD to L("Primé"),
            WishlistSource.AUTHOR to L("Auteur"),
            WishlistSource.SCAN to L("Scanné"),
            WishlistSource.GOODREADS to "Goodreads",
        )
        WishlistSource.entries.forEach { assertEquals(words[it], it.caption()) }
        assertEquals("Prix Hugo", WishlistSource.AWARD.caption(award = "Prix Hugo"))
    }

    @Test
    fun `an edition stays at the day it was awaited`() {
        assertEquals(Instant.ofEpochSecond(1_000), edition("seen", AwaitedState.ANNOUNCED, seenAt = Instant.ofEpochSecond(5_000)).addedAt)
        assertEquals(Instant.ofEpochSecond(1_000), edition("never", AwaitedState.UNANNOUNCED).addedAt)
    }

    @Test
    fun `an edition out leaves recently added for recently available`() {
        val now = Instant.ofEpochSecond(10_000)
        val list = Wishlist(awaited = listOf(
            edition("waiting", AwaitedState.UNANNOUNCED, awaitedAt = now),
            edition("out", AwaitedState.AVAILABLE, awaitedAt = now, availableSince = now),
        ))
        assertEquals(listOf("waiting"), list.recentlyAdded(now).map { (it as WishlistEntry.OfEdition).edition.id })
        assertEquals(listOf("out"), list.recentlyAvailable.map { it.id })
    }

    @Test
    fun `recently available lists the last had first and keeps ten`() {
        val editions = (0 until 12).map { edition("out-$it", AwaitedState.AVAILABLE, availableSince = Instant.ofEpochSecond(it * 1_000L)) }
        val list = Wishlist(awaited = editions + edition("coming", AwaitedState.ANNOUNCED, date = "2099-01-01"))
        assertEquals((2 until 12).reversed().map { "out-$it" }, list.recentlyAvailable.map { it.id })
    }

    @Test
    fun `recently available says how long ago`() {
        val now = Instant.ofEpochSecond(1_000_000)
        val today = WishlistEntry.OfEdition(edition("today", AwaitedState.AVAILABLE, availableSince = now))
        val days = WishlistEntry.OfEdition(edition("days", AwaitedState.AVAILABLE, availableSince = now.minusSeconds(4 * 86_400)))
        assertEquals(L("Aujourd'hui"), today.foot(WishlistRail.Available, now).text)
        assertEquals(L("Il y a %lldj", 4), days.foot(WishlistRail.Available, now).text)
    }

    @Test
    fun `a way in narrows the editions too`() {
        val list = Wishlist(awaited = listOf(edition("own", AwaitedState.UNANNOUNCED), edition("friend", AwaitedState.UNANNOUNCED, recommendedBy = "Sophie")))
        assertEquals(listOf("friend"), list.narrowed(WishlistSource.FRIEND).awaited.map { it.id })
        assertEquals(listOf(WishlistSource.LIBRARY, WishlistSource.FRIEND), list.sources)
    }
}
