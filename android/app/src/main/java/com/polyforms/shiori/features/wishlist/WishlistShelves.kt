package com.polyforms.shiori.features.wishlist

import com.polyforms.shiori.features.discover.AwaitedEdition
import com.polyforms.shiori.features.discover.AwaitedState
import com.polyforms.shiori.features.discover.ReleaseFormat
import com.polyforms.shiori.features.home.Dashboard
import com.polyforms.shiori.features.library.PileSection
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.DateText
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReleaseDateText
import java.time.Instant
import java.util.Locale

/** Where a book of the wishlist came from, as the "Livres" page's menu narrows it: the wish's origin, or an edition awaited. */
enum class WishlistSource {
    FRIEND, DISCOVERY, AWARD, AUTHOR, SCAN, GOODREADS, AWAITED;

    val label: String
        get() = when (this) {
            FRIEND -> L("Amis")
            DISCOVERY -> L("Découvertes")
            AWARD -> L("Primés")
            AUTHOR -> L("Auteurs")
            SCAN -> L("Scans")
            GOODREADS -> "Goodreads"
            AWAITED -> L("Guettés")
        }
}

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
        is WishlistEntry.OfEdition -> WishlistSource.AWAITED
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
 * Under its cover on the "Livres" page: where it came from — the friend, "Découverte", the award,
 * the author — or, for an edition awaited, where it stands.
 */
val WishlistEntry.originCaption: String
    get() = when (this) {
        is WishlistEntry.OfWish -> when (wish.origin) {
            Wish.Origin.FRIEND -> wish.originLabel?.let { L("Par %@", PileSection.firstName(it)) } ?: wish.originCaption
            Wish.Origin.AUTHOR -> wish.authors.firstOrNull()?.let(PileSection::surname) ?: wish.originCaption
            else -> wish.originCaption
        }
        is WishlistEntry.OfEdition -> when (edition.state) {
            AwaitedState.AVAILABLE -> L("Sorti")
            AwaitedState.ANNOUNCED -> edition.date?.let(ReleaseDateText::short) ?: L("Annoncé")
            AwaitedState.UNANNOUNCED -> edition.awaitedLabel
        }
    }

/** What an edition not yet announced waits for: the app's language — "En FR" —, heard for a recording — "Audio FR". */
val AwaitedEdition.awaitedLabel: String
    get() {
        val code = (BookLanguage.app ?: BookLanguage.FR).code
        return if (format == ReleaseFormat.AUDIOBOOK) L("Audio %@", code) else L("En %@", code)
    }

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
    return Wishlist(
        wishes = if (source == WishlistSource.AWAITED) emptyList() else wishes.filter { it.origin.source == source },
        awaited = if (source == WishlistSource.AWAITED) awaited else emptyList(),
    )
}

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
