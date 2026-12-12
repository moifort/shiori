package com.polyforms.shiori.features.library

import com.polyforms.shiori.features.discover.AwardMention
import com.polyforms.shiori.features.series.NextVolume
import com.polyforms.shiori.features.series.nextVolume
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.DateText
import com.polyforms.shiori.shared.FollowedSeries
import com.polyforms.shiori.shared.L
import java.time.Instant
import java.util.Locale

/** A book of the pile's "Livres": every section that holds it, in the screen's order, and the prize "Primés" names it with. */
data class PileShelfEntry(val book: Book, val kinds: List<PileSectionKind>, val award: AwardMention? = null) {
    val id: String get() = book.id

    /**
     * What its cover says at its foot, as the wish list's mosaic names where each wish came from:
     * where the book came from — "Scan", "Kindle", "Chez Léa" —, whatever the menu picked. Never a
     * date, the months give it. Nothing on a book added before origins were kept.
     */
    val originCaption: String get() = book.origin?.label ?: ""

    /**
     * What its cover says at its foot: how far a book under way has got, "60%", as the library's
     * mosaic says it; else where it came from.
     */
    val footCaption: String get() = book.progressUnderWayLabel ?: originCaption
}

/** A month of the pile's "Livres", the books added in it. */
data class PileShelfMonth(val title: String, val entries: List<PileShelfEntry>) {
    val id: String get() = title
}

/** The reasons the menu of the pile's "Livres" offers, in its order. "Récemment ajoutés" is not one: it is the whole pile, "Toutes". */
val pileShelfReasons: List<PileSectionKind>
    get() = listOf(
        PileSectionKind.TO_FINISH, PileSectionKind.NEXT_VOLUME, PileSectionKind.RECOMMENDED, PileSectionKind.FAVORITE_AUTHORS,
        PileSectionKind.FAVORITE_NARRATORS, PileSectionKind.AWARDED, PileSectionKind.NEW_AUTHORS,
    )

/** The reason as the menu names it: the server's "La suite" is what the pile's page calls "Séries à continuer". */
val PileSectionKind.shelfTitle: String get() = if (this == PileSectionKind.NEXT_VOLUME) L("Séries à continuer") else title

/** Every book of the pile and of those in progress, once, the one added last first, with the sections that hold it. */
val Pile.shelfEntries: List<PileShelfEntry>
    get() {
        val byId = linkedMapOf<String, PileShelfEntry>()
        for (section in sections) {
            for (pick in section.picks) {
                val entry = byId[pick.book.id]
                byId[pick.book.id] = if (entry == null) {
                    PileShelfEntry(pick.book, listOf(section.kind), pick.award)
                } else {
                    entry.copy(
                        kinds = if (section.kind in entry.kinds) entry.kinds else entry.kinds + section.kind,
                        award = entry.award ?: pick.award,
                    )
                }
            }
        }
        return byId.values.sortedByDescending { it.book.shelvedAt ?: Instant.MIN }
    }

/** The books of one reason and one genre; null keeps them all. */
fun List<PileShelfEntry>.narrowed(kind: PileSectionKind?, genre: BookGenre?): List<PileShelfEntry> =
    filter { (kind == null || kind in it.kinds) && (genre == null || it.book.genre == genre) }

/** The reasons these books are offered for, in the menu's order. */
val List<PileShelfEntry>.reasons: List<PileSectionKind>
    get() = pileShelfReasons.filter { kind -> any { kind in it.kinds } }

/** The genres of these books, in alphabetical order. */
val List<PileShelfEntry>.genres: List<BookGenre>
    get() {
        val held = mapNotNull { it.book.genre }.toSet()
        return BookGenre.alphabetical.filter { it in held }
    }

/** The books under the month each was added in, the latest first; a book with no date under "Plus ancien", last. */
fun List<PileShelfEntry>.months(): List<PileShelfMonth> {
    val months = mutableListOf<PileShelfMonth>()
    for (entry in this) {
        val title = entry.book.shelvedAt?.let { added ->
            DateText.monthLongYear(DateText.local(added)).replaceFirstChar { it.titlecase(Locale.getDefault()) }
        } ?: L("Plus ancien")
        val last = months.lastOrNull()
        if (last != null && last.title == title) {
            months[months.lastIndex] = PileShelfMonth(title, last.entries + entry)
        } else {
            months += PileShelfMonth(title, listOf(entry))
        }
    }
    return months
}

/** What the card says on the pile's "Séries": the volume to read next, "Tome 7 à lire", or the one to add when the reader lacks it. */
val FollowedSeries.upNextTag: String?
    get() = when (val next = nextVolume) {
        is NextVolume.Owned -> next.book.series?.volume?.let { L("Tome %lld à lire", it) } ?: L("À lire")
        is NextVolume.Missing -> next.number?.let { L("Tome %lld à ajouter", it) } ?: L("À ajouter")
        null -> null
    }
