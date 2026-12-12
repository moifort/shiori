@file:UseSerializers(InstantSerializer::class)

package com.polyforms.shiori.features.wishlist

import com.polyforms.shiori.features.book.BookDraft
import com.polyforms.shiori.features.discover.AwaitedEdition
import com.polyforms.shiori.features.discover.AwaitedState
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.BookOrigin
import com.polyforms.shiori.shared.InstantSerializer
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.SnapshotCache
import kotlinx.serialization.Serializable
import kotlinx.serialization.UseSerializers
import java.time.Instant

/** A book the reader wants, from a friend, a discovery, an award, an author or a scan. */
@Serializable
data class Wish(
    val id: String,
    val title: String,
    val authors: List<String>,
    val format: BookFormat,
    val language: BookLanguage?,
    val seriesName: String?,
    val volume: Int?,
    val coverURL: String?,
    val isbn13: String?,
    val origin: Origin,
    val originLabel: String?,
    val friendId: String?,
    val wishedAt: Instant,
    /** Its genre, kept from the page it was wished from: what the pills narrow the list by. */
    val genre: BookGenre? = null,
) {
    enum class Origin { FRIEND, DISCOVERY, AWARD, AUTHOR, SCAN, GOODREADS }

    /**
     * Under its cover in the pile and beside "Liste d'envies" on its page: where it came from — the
     * friend's whole name, "Auteur", else the word its source has for one book ("Découverte", the
     * award, "Scanné").
     */
    val originCaption: String
        get() = when (origin) {
            Origin.FRIEND -> originLabel ?: sourceCaption
            Origin.AUTHOR -> L("Auteur")
            Origin.DISCOVERY, Origin.AWARD, Origin.SCAN, Origin.GOODREADS -> sourceCaption
        }

    val cover: Book get() = Book(id = "wish-$id", title = title, authors = authors, format = format, language = language, coverURL = coverURL, status = ReadingStatus.TO_READ)

    fun draft(status: ReadingStatus): BookDraft = BookDraft(
        title = title,
        authors = authors,
        format = format,
        media = if (format == BookFormat.AUDIOBOOK) emptyList() else BookDraft(title).media,
        language = language,
        isbn13 = isbn13,
        coverURL = coverURL,
        status = status,
        origin = bookOrigin,
    )

    /** Where the book came from once it is on the shelf: where it was wished from, the wishlist being only the stop on the way. */
    val bookOrigin: BookOrigin
        get() = when (origin) {
            Origin.FRIEND -> BookOrigin(BookOrigin.Kind.FRIEND, friendName = originLabel)
            Origin.DISCOVERY, Origin.AWARD -> BookOrigin(BookOrigin.Kind.DISCOVER)
            Origin.AUTHOR -> BookOrigin(BookOrigin.Kind.AUTHOR)
            Origin.SCAN -> BookOrigin(BookOrigin.Kind.SCAN)
            Origin.GOODREADS -> BookOrigin(BookOrigin.Kind.GOODREADS)
        }
}

/**
 * Everything the reader would like and does not hold: the books wished for and the editions
 * awaited, cut into the sections the list draws — one per way a book came onto it.
 */
@Serializable
data class Wishlist(val wishes: List<Wish> = emptyList(), val awaited: List<AwaitedEdition> = emptyList()) {
    val isEmpty: Boolean get() = wishes.isEmpty() && awaited.isEmpty()

    /**
     * What came onto the list in the last month, wished for or awaited, the latest first, each at
     * the day it was added. An edition out is left to "Récemment disponibles": one cover in one of
     * the two rails.
     */
    fun recentlyAdded(now: Instant = Instant.now()): List<WishlistEntry> {
        val since = now.minusSeconds(RECENT_DAYS * 86_400L)
        val entries = wishes.map { WishlistEntry.OfWish(it) } +
            awaited.filter { it.state != AwaitedState.AVAILABLE }.map { WishlistEntry.OfEdition(it) }
        return entries.filter { (it.addedAt ?: Instant.MIN) >= since }.sortedByDescending { it.addedAt ?: Instant.MIN }
    }

    /**
     * The editions awaited that are out, the one the reader could have last first, whenever that
     * was: a book wished for was always to be had, and is not among them.
     */
    val recentlyAvailable: List<AwaitedEdition>
        get() = released.sortedByDescending { it.availableSince ?: Instant.MIN }.take(RECENTLY_AVAILABLE_LIMIT)

    /** The editions awaited that are out. */
    val released: List<AwaitedEdition> get() = awaited.filter { it.state == AwaitedState.AVAILABLE }

    /** The editions awaited still to come: the ones announced for a day, the soonest first, then the others as the server ordered them. */
    val pending: List<AwaitedEdition>
        get() {
            val waiting = awaited.filter { it.state != AwaitedState.AVAILABLE }
            return waiting.filter { it.announcedDate != null }.sortedBy { it.date ?: "" } + waiting.filter { it.announcedDate == null }
        }

    /** The books wished for from one origin, the latest first as the server sends them. */
    fun wishes(from: Wish.Origin): List<Wish> = wishes.filter { it.origin == from }

    /** The genres on the list, as the pills offer them: alphabetical. */
    val genres: List<BookGenre>
        get() = (wishes.mapNotNull { it.genre } + awaited.mapNotNull { it.genre }).toSet().sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.label })

    /** The list narrowed to a format and a genre; null keeps every one. */
    fun narrowed(format: BookFormat?, genre: BookGenre?): Wishlist = Wishlist(
        wishes.filter { (format == null || it.format == format) && (genre == null || it.genre == genre) },
        awaited.filter { (format == null || it.cover.format == format) && (genre == null || it.genre == genre) },
    )

    /** What can be had now, for the pile's rail: the editions out, then every book wished for. */
    val availableNow: List<Book> get() = released.map { it.cover } + wishes.map { it.cover }

    fun caption(book: Book): String = wishes.firstOrNull { it.cover.id == book.id }?.originCaption ?: L("Guetté")
    fun wish(book: Book): Wish? = wishes.firstOrNull { it.cover.id == book.id }
    fun edition(book: Book): AwaitedEdition? = awaited.firstOrNull { it.cover.id == book.id }

    companion object {
        /** How far back "Récemment ajoutés" reaches. */
        const val RECENT_DAYS = 30

        /** How many covers "Récemment disponibles" holds at most. */
        const val RECENTLY_AVAILABLE_LIMIT = 10

        /** Bump the version whenever `Wishlist` changes shape. */
        val cache get() = SnapshotCache("wishlist", 3, serializer())
    }
}

/** One cover of the wishlist, whichever way it came: a book wished for or an edition awaited. */
sealed interface WishlistEntry {
    data class OfWish(val wish: Wish) : WishlistEntry
    data class OfEdition(val edition: AwaitedEdition) : WishlistEntry

    val id: String
        get() = when (this) {
            is OfWish -> "wish-${wish.id}"
            is OfEdition -> "edition-${edition.id}"
        }

    val addedAt: Instant?
        get() = when (this) {
            is OfWish -> wish.wishedAt
            is OfEdition -> edition.addedAt
        }
}

/** When it came onto the list, as "Récemment ajoutés" files it: the day it was awaited. */
val AwaitedEdition.addedAt: Instant? get() = awaitedAt

/** Its genre, the source book's or its description's: what the pills narrow the list by. */
val AwaitedEdition.genre: BookGenre? get() = release.genre
