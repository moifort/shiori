package com.polyforms.shiori.features.wishlist

import com.polyforms.shiori.features.discover.AwaitedEdition
import com.polyforms.shiori.features.discover.AwaitedState
import com.polyforms.shiori.features.home.Dashboard
import com.polyforms.shiori.features.library.PileSection
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.DateText
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReleaseDateText
import java.time.Instant
import java.util.Locale

/**
 * Where a book of the wishlist came from, as the list files it in a rail and the "Livres" page's
 * menu narrows it: the wish's origin, or for an edition awaited, the page it was awaited from — the
 * reader's own shelf, a friend's, a scan.
 */
enum class WishlistSource {
    LIBRARY, FRIEND, DISCOVERY, AWARD, AUTHOR, SCAN, GOODREADS;

    val label: String
        get() = when (this) {
            LIBRARY -> L("Autres éditions")
            FRIEND -> L("Amis")
            DISCOVERY -> L("Découvertes")
            AWARD -> L("Primés")
            AUTHOR -> L("Auteurs")
            SCAN -> L("Scans")
            GOODREADS -> "Goodreads"
        }

    /**
     * Where one book came onto the list, in a word or two: what a cover's foot in the "Livres"
     * mosaic and its line in a rail say. The one place a way in is worded for a single book, wishes
     * and editions alike.
     */
    fun caption(friend: String? = null, award: String? = null, authors: List<String> = emptyList()): String = when (this) {
        LIBRARY -> L("Autre édition")
        FRIEND -> friend?.let { L("Par %@", PileSection.firstName(it)) } ?: L("Un ami")
        DISCOVERY -> L("Découverte")
        AWARD -> award ?: L("Primé")
        AUTHOR -> authors.firstOrNull()?.let(PileSection::surname) ?: L("Auteur")
        SCAN -> L("Scanné")
        GOODREADS -> "Goodreads"
    }
}

/** Where a wish came onto the list, as its source words it for one book. */
val Wish.sourceCaption: String
    get() = origin.source.caption(
        friend = if (origin == Wish.Origin.FRIEND) originLabel else null,
        award = if (origin == Wish.Origin.AWARD) originLabel else null,
        authors = authors,
    )

val Wish.Origin.source: WishlistSource
    get() = when (this) {
        Wish.Origin.FRIEND -> WishlistSource.FRIEND
        Wish.Origin.DISCOVERY -> WishlistSource.DISCOVERY
        Wish.Origin.AWARD -> WishlistSource.AWARD
        Wish.Origin.AUTHOR -> WishlistSource.AUTHOR
        Wish.Origin.SCAN -> WishlistSource.SCAN
        Wish.Origin.GOODREADS -> WishlistSource.GOODREADS
    }

val WishlistEntry.source: WishlistSource
    get() = when (this) {
        is WishlistEntry.OfWish -> wish.origin.source
        is WishlistEntry.OfEdition -> edition.source
    }

/** Drawn as the shelves draw a book. */
val WishlistEntry.cover: Book
    get() = when (this) {
        is WishlistEntry.OfWish -> wish.cover
        is WishlistEntry.OfEdition -> edition.cover
    }

val WishlistEntry.genre: BookGenre?
    get() = when (this) {
        is WishlistEntry.OfWish -> wish.genre
        is WishlistEntry.OfEdition -> edition.genre
    }

/** The saga it belongs to, by name: what the "Séries" page groups by. */
val WishlistEntry.seriesName: String?
    get() = when (this) {
        is WishlistEntry.OfWish -> wish.seriesName
        is WishlistEntry.OfEdition -> edition.release.series?.name
    }

/**
 * Under its cover in a rail: where it came from — the friend, "Découverte", the award, the author —
 * or, for an edition awaited not out yet, where it stands. One out is a wish like its neighbours:
 * the friend it came from, else the day it was awaited.
 */
val WishlistEntry.originCaption: String
    get() = when (this) {
        is WishlistEntry.OfWish -> wish.sourceCaption
        is WishlistEntry.OfEdition -> edition.wishlistCaption ?: edition.originCaption
    }

/** At its foot in the "Livres" mosaic: where it came from, or the day an edition announced comes. */
val WishlistEntry.mosaicCaption: String
    get() = when (this) {
        is WishlistEntry.OfWish -> wish.sourceCaption
        is WishlistEntry.OfEdition -> edition.mosaicCaption
    }

/** An edition awaited with no day to come out on: drawn greyed, as a volume a series still lacks. One dated stays bright under its day. */
val WishlistEntry.isUnavailable: Boolean
    get() = (this as? WishlistEntry.OfEdition)?.edition?.isUnavailable ?: false

/**
 * Where it was awaited from: the origin the server kept, as a wish's files it — a friend's shelf,
 * Découvrir, an award, an author, a scan —, else the reader's own shelf, or a scan for a book on
 * none awaited before origins were kept.
 */
val AwaitedEdition.source: WishlistSource
    get() = when {
        origin != null -> origin.source
        recommendedBy != null -> WishlistSource.FRIEND
        bookId == null -> WishlistSource.SCAN
        else -> WishlistSource.LIBRARY
    }

/** Not out and not dated: nothing to get, no day to wait for. */
val AwaitedEdition.isUnavailable: Boolean get() = state != AwaitedState.AVAILABLE && announcedDate == null

/**
 * Under its cover on the wishlist, while it is not out: the day it comes, or that it cannot be had
 * — never the language it is awaited in. Out, nothing: being out is what a wish normally is.
 */
val AwaitedEdition.wishlistCaption: String?
    get() {
        if (state == AwaitedState.AVAILABLE) return null
        return announcedDate?.let(ReleaseDateText::short) ?: L("Indisponible")
    }

/** Under an edition out, as under a wish of its rail: the friend it came from, else the day it was awaited. */
val AwaitedEdition.originCaption: String
    get() {
        if (source == WishlistSource.FRIEND) return sourceCaption
        return awaitedAt?.let { DateText.dayMonthShort(DateText.local(it)) } ?: ""
    }

/**
 * At its foot in the "Livres" mosaic: the day it comes while it is announced, else — out, or not to
 * be had, the grey says so — the way it came onto the list, as every other cover there.
 */
val AwaitedEdition.mosaicCaption: String
    get() {
        val date = announcedDate
        if (state != AwaitedState.AVAILABLE && date != null) return ReleaseDateText.short(date)
        return sourceCaption
    }

/** Where it was awaited from, as its source words it for one book. */
val AwaitedEdition.sourceCaption: String
    get() = source.caption(friend = recommendedBy, authors = authors)

/** A saga of the wishlist: the books wished for or awaited in it. */
data class WishlistSeries(val name: String, val entries: List<WishlistEntry>) {
    val id: String get() = name

    /** Drawn with its first cover, as a saga always is. */
    val progress: Dashboard.SeriesProgress
        get() {
            val books = entries.map { it.cover }
            val languages = books.mapNotNull { it.language }.toSet()
            return Dashboard.SeriesProgress(
                id = "wishlist-$name",
                name = name,
                isAudio = books.all { it.format == BookFormat.AUDIOBOOK },
                language = languages.singleOrNull(),
                readCount = 0,
                totalCount = 0,
                coverURL = books.firstNotNullOfOrNull { it.coverURL },
            )
        }

    /** "2 envies", under its name. */
    val countLine: String get() = if (entries.size == 1) L("1 envie") else L("%lld envies", entries.size)
}

/** The books added in one month, as the "Livres" page cuts them. */
data class WishlistMonth(val title: String, val entries: List<WishlistEntry>) {
    val id: String get() = title
}

/** Every cover of the list, the latest added first. */
val Wishlist.entries: List<WishlistEntry>
    get() = (wishes.map { WishlistEntry.OfWish(it) } + awaited.map { WishlistEntry.OfEdition(it) })
        .sortedByDescending { it.addedAt ?: Instant.MIN }

/** The ways the list's books came onto it, in the menu's order. */
val Wishlist.sources: List<WishlistSource>
    get() {
        val held = entries.map { it.source }.toSet()
        return WishlistSource.entries.filter { it in held }
    }

/** The formats the list holds, in the shelves' order. */
val Wishlist.formats: List<BookFormat>
    get() {
        val held = entries.map { it.cover.format }.toSet()
        return BookFormat.entries.filter { it in held }
    }

/** The list narrowed to one way in; null keeps every one. */
fun Wishlist.narrowed(source: WishlistSource?): Wishlist {
    source ?: return this
    return Wishlist(wishes.filter { it.origin.source == source }, awaited.filter { it.source == source })
}

/** The list narrowed to the editions not to be had yet; false keeps it whole. */
fun Wishlist.narrowed(unavailable: Boolean): Wishlist = if (unavailable) Wishlist(emptyList(), awaited.filter { it.isUnavailable }) else this

/** The list narrowed to one saga. */
fun Wishlist.narrowed(series: String): Wishlist =
    Wishlist(wishes.filter { it.seriesName == series }, awaited.filter { it.release.series?.name == series })

/** The sagas on the list, alphabetical. */
val Wishlist.series: List<WishlistSeries>
    get() = entries.filter { it.seriesName != null }
        .groupBy { it.seriesName ?: "" }
        .map { WishlistSeries(it.key, it.value) }
        .sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.name })

/** The covers by month added, the latest first; those with no date last. */
fun Wishlist.months(): List<WishlistMonth> {
    val months = mutableListOf<WishlistMonth>()
    for (entry in entries) {
        val title = entry.addedAt?.let { added ->
            DateText.monthLongYear(DateText.local(added)).replaceFirstChar { it.titlecase(Locale.getDefault()) }
        } ?: L("Plus ancien")
        val last = months.lastOrNull()
        if (last != null && last.title == title) {
            months[months.lastIndex] = WishlistMonth(title, last.entries + entry)
        } else {
            months += WishlistMonth(title, listOf(entry))
        }
    }
    return months
}
