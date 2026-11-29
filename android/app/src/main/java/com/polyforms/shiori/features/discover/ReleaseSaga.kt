package com.polyforms.shiori.features.discover

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.polyforms.shiori.features.book.BookScreen
import com.polyforms.shiori.features.series.SeriesProposal
import com.polyforms.shiori.features.series.SeriesScreen
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.DiscoveredVolume
import com.polyforms.shiori.shared.SeriesMembership
import com.polyforms.shiori.shared.SeriesStripItem
import com.polyforms.shiori.shared.listsLackingVolume
import com.polyforms.shiori.shared.platform.Navigator

/**
 * The saga of a book the reader does not hold — an edition awaited, an award winner, a suggestion,
 * a wish — as its page draws it under the summary, the way a book's page draws its own: the saga's
 * row, this book ringed in its place, the volumes held opening their page, the ones lacking their
 * announced page, the name the saga's screen.
 *
 * The saga is the one the server names on the release, in the edition shown, or the one of the
 * reader's copy when the page has one. The row reads the stored catalogue at once, this book alone
 * for a saga nobody catalogued, and then has the catalogue built, asked with the saga's name and
 * author: the one model call, paid once for every reader, so every volume shows at the foot of the
 * page rather than on the saga's screen only.
 */
class ReleaseSaga(
    private val sagaVolumes: suspend (String, BookLanguage?) -> List<SeriesStripItem>,
    private val cataloguedSagaVolumes: suspend (String, BookLanguage?, SeriesProposal?) -> List<SeriesStripItem> = { _, _, _ -> emptyList() },
) {
    /** The saga drawn, null until read and for a book on its own. */
    var series by mutableStateOf<SeriesMembership?>(null)
        private set

    /** Its volumes in order, this book in its own place. */
    var volumes by mutableStateOf<List<SeriesStripItem>>(emptyList())
        private set

    /** The cover ringed: this book, or the reader's own copy of it. */
    var currentId by mutableStateOf("")
        private set

    /** The book the saga is read from, for the page of a volume it lacks. */
    private var holder: Book? = null

    /** This book, when drawn in the row though the reader does not hold it. */
    private var placedId: String? = null

    val name: String? get() = series?.name

    /** The saga's screen, asked with the saga's name and author: what builds its catalogue when nobody has yet. */
    val destination: Destination.Saga?
        get() {
            val series = series ?: return null
            val proposal = holder?.authors?.firstOrNull()?.let { SeriesProposal(series.name, it) }
            return Destination.Saga(series.id, proposal)
        }

    /** The saga, as the page of a volume of it the reader lacks reads it. */
    val discovery: SagaDiscovery?
        get() {
            val holder = holder ?: return null
            val series = series ?: return null
            val owned = volumes.count { it is SeriesStripItem.Owned && it.book.id != placedId }
            return SagaDiscovery.holding(holder, series, owned)
        }

    /**
     * The saga of `shown`, or of `copy` — the reader's own book it is an edition of — when there is
     * one. Read again only when the saga changes, as a description names it. Nothing when the saga
     * cannot be read: the page stands whole without it.
     */
    suspend fun load(shown: Book, copy: Book? = null) {
        val held = copy?.takeIf { it.series != null }
        val series = held?.series ?: shown.series ?: return
        if (series.id == this.series?.id) return
        val edition = held?.language ?: series.editionLanguage ?: shown.language
        val read = runCatching { sagaVolumes(series.id, edition) }.getOrNull() ?: return
        fun drawn(read: List<SeriesStripItem>) = if (held != null) read to held.id else row(read, shown)
        val row = drawn(read)
        val holder = (held ?: shown).copy(language = edition)
        this.series = series
        this.holder = holder
        volumes = row.first
        currentId = row.second
        placedId = if (held == null) shown.id else null
        // A saga nobody catalogued has its catalogue built, then drawn whole.
        if (read.listsLackingVolume) return
        val proposal = holder.authors.firstOrNull()?.let { SeriesProposal(series.name, it) }
        val built = runCatching { cataloguedSagaVolumes(series.id, edition, proposal) }.getOrNull() ?: return
        if (!built.listsLackingVolume || this.series?.id != series.id) return
        val whole = drawn(built)
        volumes = whole.first
        currentId = whole.second
    }

    /** Where a release's saga row leads. */
    sealed interface Destination {
        /** A volume the reader holds: its own page. */
        data class Volume(val book: Book) : Destination

        /** A volume the reader lacks: its announced page. */
        data class Lacking(val volume: DiscoveredVolume) : Destination

        /** The saga's screen. */
        data class Saga(val seriesId: String, val proposal: SeriesProposal?) : Destination
    }

    /** The page a release's saga row opens, pushed over the release's page. */
    fun open(destination: Destination?, navigator: Navigator) {
        when (destination) {
            is Destination.Volume -> navigator.push { BookScreen(destination.book.id) }
            is Destination.Lacking -> discovery?.let { saga -> navigator.push { AnnouncedVolumeScreen(saga, destination.volume) } }
            is Destination.Saga -> navigator.push { SeriesScreen(destination.seriesId, destination.proposal) }
            null -> Unit
        }
    }

    companion object {
        /**
         * The row with `book` drawn in its own place, its cover bright and ringed, rather than as the
         * volume it lacks; the reader's own copy of that volume ringed instead when they hold one;
         * slipped in at its number when the catalogue does not list it. Alone in the row when no
         * catalogue lists the saga yet.
         */
        fun row(read: List<SeriesStripItem>, book: Book): Pair<List<SeriesStripItem>, String> {
            if (read.isEmpty()) return listOf(SeriesStripItem.Owned(book)) to book.id
            val number = book.series?.volume ?: return read to book.id
            read.forEach { item -> if (item is SeriesStripItem.Owned && item.book.series?.volume == number) return read to item.book.id }
            fun numberOf(item: SeriesStripItem): Int? = when (item) {
                is SeriesStripItem.Owned -> item.book.series?.volume
                is SeriesStripItem.Missing -> item.number
            }
            val placed = read.toMutableList()
            val at = placed.indexOfFirst { numberOf(it) == number }
            if (at >= 0) {
                placed[at] = SeriesStripItem.Owned(book)
            } else {
                // A volume the catalogue does not list yet still has its place.
                val before = placed.indexOfFirst { (numberOf(it) ?: Int.MAX_VALUE) > number }
                placed.add(if (before >= 0) before else placed.size, SeriesStripItem.Owned(book))
            }
            return placed to book.id
        }
    }
}

/** The edition's language, as the server writes it at the end of the id: `{saga}~{language}`. */
val SeriesMembership.editionLanguage: BookLanguage?
    get() = id.substringAfterLast('~', "").takeIf { it.isNotEmpty() }?.let { BookLanguage.of(it) }
