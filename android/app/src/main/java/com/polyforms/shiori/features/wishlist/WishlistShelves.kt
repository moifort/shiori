package com.polyforms.shiori.features.wishlist

import com.polyforms.shiori.features.discover.AwaitedEdition
import com.polyforms.shiori.features.discover.AwaitedState
import com.polyforms.shiori.features.discover.LiteraryAward
import com.polyforms.shiori.features.home.Dashboard
import com.polyforms.shiori.features.news.NewsShelves
import com.polyforms.shiori.features.library.PileSection
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.DateText
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReleaseDateText
import com.polyforms.shiori.shared.book.PosterLabel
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
            LIBRARY -> L("Bibliothèque")
            FRIEND -> L("Amis")
            DISCOVERY -> L("Découvertes")
            AWARD -> L("Primés")
            AUTHOR -> L("Auteurs")
            SCAN -> L("Scans")
            GOODREADS -> "Goodreads"
        }

    /**
     * Where one book came onto the list, in a word or two: what TalkBack reads beside a cover of the
     * "Livres" mosaic, whose foot may say the genre instead, and what a wish's page says it came from.
     */
    fun caption(award: String? = null): String = when (this) {
        LIBRARY -> L("Bibliothèque")
        FRIEND -> L("Un ami")
        DISCOVERY -> L("Découverte")
        AWARD -> award ?: L("Primé")
        AUTHOR -> L("Auteur")
        SCAN -> L("Scanné")
        GOODREADS -> "Goodreads"
    }
}

/** Where a wish came onto the list, as its source words it for one book. */
val Wish.sourceCaption: String
    get() = origin.source.caption(award = if (origin == Wish.Origin.AWARD) originLabel else null)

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
 * At its foot in one rail of the list, and in the "Livres" mosaic under its own way in: what that
 * way in wants to know of it — the time since it was added, the friend, the award, the author, else
 * the genre —, the header saying the rest. An edition announced says its release day everywhere,
 * in plain white like every foot; one not to be had yet says what its
 * neighbours say, the grey telling the rest.
 */
fun WishlistEntry.foot(rail: WishlistRail, now: Instant = Instant.now()): WishlistFoot {
    val date = (this as? WishlistEntry.OfEdition)?.edition?.announcedDate
    if (date != null) return WishlistFoot(ReleaseDateText.short(date), isReleaseDay = true)
    val listedDay = listedAt?.let { DateText.dayMonthShort(DateText.local(it)) } ?: ""
    val text = when (rail) {
        WishlistRail.Recent -> addedAt?.let { PosterLabel.added(it, now) } ?: listedDay
        WishlistRail.Available -> (this as? WishlistEntry.OfEdition)?.edition?.availableSince?.let { PosterLabel.since(it, now) } ?: listedDay
        is WishlistRail.Source -> when (rail.source) {
            WishlistSource.FRIEND -> friendName?.let(PileSection::firstName) ?: listedDay
            WishlistSource.AWARD -> awardName ?: listedDay
            WishlistSource.AUTHOR -> footAuthors.firstOrNull()?.let { NewsShelves.shortName(it) } ?: listedDay
            WishlistSource.LIBRARY, WishlistSource.DISCOVERY, WishlistSource.SCAN, WishlistSource.GOODREADS -> genre?.shortLabel ?: listedDay
        }
    }
    return WishlistFoot(text)
}

/** At its foot in the "Livres" mosaic: what the rail of its own way in says, whatever the page is narrowed to — one rule for both. */
val WishlistEntry.mosaicFoot: WishlistFoot get() = foot(WishlistRail.Source(source))

/** The day it went on the list: wished for, or awaited. */
private val WishlistEntry.listedAt: Instant?
    get() = when (this) {
        is WishlistEntry.OfWish -> wish.wishedAt
        is WishlistEntry.OfEdition -> edition.awaitedAt
    }

/** The friend it came from, whole name. */
private val WishlistEntry.friendName: String?
    get() = when (this) {
        is WishlistEntry.OfWish -> if (wish.origin == Wish.Origin.FRIEND) wish.originLabel else null
        is WishlistEntry.OfEdition -> edition.recommendedBy
    }

/**
 * The award it won, as "Hugo 2022": kept for a wish only. A wish made before the year was kept
 * holds the award's whole name, "Prix Hugo", shortened to "Hugo" to fit the foot.
 */
private val WishlistEntry.awardName: String?
    get() {
        val wish = (this as? WishlistEntry.OfWish)?.wish ?: return null
        if (wish.origin != Wish.Origin.AWARD) return null
        val label = wish.originLabel ?: return null
        return LiteraryAward.entries.firstOrNull { it.displayName == label }?.shortName ?: label
    }

private val WishlistEntry.footAuthors: List<String>
    get() = when (this) {
        is WishlistEntry.OfWish -> wish.authors
        is WishlistEntry.OfEdition -> edition.authors
    }

/** An edition awaited with no day to come out on: drawn greyed, as a volume a series still lacks. One dated stays bright under its day. */
val WishlistEntry.isUnavailable: Boolean
    get() = (this as? WishlistEntry.OfEdition)?.edition?.isUnavailable ?: false

/** Where it falls in a rail: to be had now — a wish, an edition out —, then announced for a day, then not to be had yet. */
/** To be had now: a wish, or an edition out. What "Disponibles" keeps. */
val WishlistEntry.isAvailable: Boolean get() = availabilityRank == 0

private val WishlistEntry.availabilityRank: Int
    get() {
        val edition = (this as? WishlistEntry.OfEdition)?.edition ?: return 0
        if (edition.state == AwaitedState.AVAILABLE) return 0
        return if (edition.announcedDate == null) 2 else 1
    }

/**
 * What can be had first, then what is announced, then what is not to be had yet; each group keeps
 * its own order. One rule for a rail and the "Livres" page its header opens.
 */
val List<WishlistEntry>.availableFirst: List<WishlistEntry>
    get() = withIndex().sortedWith(compareBy({ it.value.availabilityRank }, { it.index })).map { it.value }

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
 * Where it stands while it is not out, as TalkBack reads it beside a cover: the day it comes, or
 * that it cannot be had — never the language it is awaited in. Out, nothing: being out is what a
 * wish normally is.
 */
val AwaitedEdition.wishlistCaption: String?
    get() {
        if (state == AwaitedState.AVAILABLE) return null
        return announcedDate?.let(ReleaseDateText::short) ?: L("Indisponible")
    }

/** A rail of the wishlist page, which decides what a cover's foot says. */
sealed interface WishlistRail {
    /** "Récemment ajoutés". */
    data object Recent : WishlistRail

    /** "Récemment disponibles". */
    data object Available : WishlistRail

    /** One way in's rail. */
    data class Source(val source: WishlistSource) : WishlistRail
}

/** What a cover of the wishlist says at its foot; [isReleaseDay]: a release day rather than what its rail says. */
data class WishlistFoot(val text: String, val isReleaseDay: Boolean = false)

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

/**
 * The list narrowed to what can be had now — every wish, the editions out —, as the "Disponibles"
 * pill asks; false keeps it whole.
 */
fun Wishlist.narrowed(available: Boolean): Wishlist =
    if (available) Wishlist(wishes, awaited.filter { it.state == com.polyforms.shiori.features.discover.AwaitedState.AVAILABLE }) else this

/** The list narrowed to one saga. */
fun Wishlist.narrowed(series: String): Wishlist =
    Wishlist(wishes.filter { it.seriesName == series }, awaited.filter { it.release.series?.name == series })

/** The sagas on the list, alphabetical. */
val Wishlist.series: List<WishlistSeries>
    get() = entries.filter { it.seriesName != null }
        .groupBy { it.seriesName ?: "" }
        .map { WishlistSeries(it.key, it.value) }
        .sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.name })

/** The covers by month added, the latest first; those with no date last. Within a month, what can be had comes first, as in a rail. */
fun Wishlist.months(): List<WishlistMonth> = cutByMonth().map { WishlistMonth(it.title, it.entries.availableFirst) }

private fun Wishlist.cutByMonth(): List<WishlistMonth> {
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
