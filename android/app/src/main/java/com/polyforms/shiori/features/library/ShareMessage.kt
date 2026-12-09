package com.polyforms.shiori.features.library

import com.polyforms.shiori.features.wishlist.Wishlist
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.FollowedSeries
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReadingStatus
import java.text.Collator
import java.text.Normalizer
import java.time.Instant

/** The lists the reader can send a friend from "Livres": whatever the page it is opened from, the same three. */
enum class ShareList {
    /** "Coups de cœur": the hearted books and sagas. */
    LOVED,

    /** "Lus en 12 mois": every book finished over the last year, with its stars. */
    READ_LAST_YEAR,

    /** "Idées cadeaux": the wishes a friend can buy now, from the wish list. */
    WISHLIST;

    val title: String
        get() = when (this) {
            LOVED -> L("Coups de cœur")
            READ_LAST_YEAR -> L("Lus en 12 mois")
            WISHLIST -> L("Idées cadeaux")
        }

    val symbol: String
        get() = when (this) {
            LOVED -> "heart"
            READ_LAST_YEAR -> "checkmark.circle"
            WISHLIST -> "gift"
        }

    /** Said on a greyed row. */
    val emptyLabel: String
        get() = when (this) {
            LOVED -> L("Aucun coup de cœur")
            READ_LAST_YEAR -> L("Aucun livre lu depuis un an")
            WISHLIST -> L("Liste d'envies vide")
        }

    /** The identifier the end-to-end flows tap. */
    val tag: String
        get() = when (this) {
            LOVED -> "loved"
            READ_LAST_YEAR -> "readLastYear"
            WISHLIST -> "wishlist"
        }
}

/** Where one list of "Partager" stands: being read, ready to send, or failed. */
sealed interface ShareListState {
    data object Loading : ShareListState
    data class Ready(val message: ShareMessage) : ShareListState
    data object Failed : ShareListState
}

/**
 * A list as a message for WhatsApp or any chat: cut by genre, then by format, a saga on one line
 * whatever number of its volumes it holds, a book outside any saga on its own line, and the site's
 * link last, so a friend without the app can get it. A recording counts as the book it reads, as
 * paper and screen already do. Bold and italics are WhatsApp's asterisks and underscores, which
 * other apps show as they are. Written on the phone, in the phone's language: no server call.
 */
data class ShareMessage(
    val text: String,
    /** Every book the list holds, a saga's volumes each counted. */
    val bookCount: Int,
    /** The sagas among its lines. */
    val seriesCount: Int,
) {
    val isEmpty: Boolean get() = bookCount == 0

    companion object {
        /** The site, which offers the stores: a store link alone would be of no use on the other phone. */
        const val SITE_URL = "https://shiori.polyforms.co"

        /** One book from its menu: its title and authors, then the same closing lines as a list, so a friend without the app can get it. */
        fun book(book: Book): ShareMessage {
            val line = book.authors.ifEmpty { null }?.joinToString(", ")?.let { "${book.title} — $it" } ?: book.title
            return ShareMessage((listOf(line) + footer(L("Télécharge Boukin pour suivre tes lectures :"))).joinToString("\n"), 1, 0)
        }

        /** "Coups de cœur": the hearted books, and the sagas hearted whole. */
        fun loved(books: List<Book>, series: List<FollowedSeries>): ShareMessage {
            val entries = Entries()
            series.forEach { entries.add(Entry(it.genre, it.volumes.firstOrNull()?.format ?: BookFormat.BOOK, it.name, it.author, isSeries = true)) }
            books.forEach { entries.add(Entry.of(it)) }
            val lines = listOf(L("Mes coups de cœur 📚")) + entries.body { it.line }
            return ShareMessage(
                (lines + footer(L("Télécharge Boukin pour suivre tes lectures :"))).joinToString("\n"),
                books.size,
                entries.seriesCount,
            )
        }

        /**
         * "Lus en 12 mois": every book finished since [since], a saga with the number of its volumes
         * read, each line with its stars. A book read with no date counts by the day it was shelved,
         * as "Livres" files it.
         */
        fun readLastYear(books: List<Book>, since: Instant): ShareMessage {
            val read = books.filter { it.status == ReadingStatus.READ && (it.shelvedAt ?: Instant.MIN) >= since }
            val entries = Entries()
            read.forEach { entries.add(Entry.of(it)) }
            val count = L("%@, dont %@", L("%lld livres", read.size), L("%lld séries", entries.seriesCount))
            val lines = listOf(L("Mes lectures des 12 derniers mois 📚"), count) + entries.body { it.lineWithVolumesAndStars }
            return ShareMessage(
                (lines + footer(L("Télécharge Boukin pour suivre tes lectures :"))).joinToString("\n"),
                read.size,
                entries.seriesCount,
            )
        }

        /**
         * "Idées cadeaux": what a friend can buy now from the wish list, the wishes and the editions
         * out, each by its own title and volume, since a gift is one book. The editions not out yet,
         * or out of print, are left out.
         */
        fun wishlist(wishlist: Wishlist): ShareMessage {
            val entries = Entries()
            wishlist.wishes.forEach { wish ->
                entries.add(Entry(wish.genre, wish.format, wish.title, wish.authors.firstOrNull(), isSeries = false, saga = wish.seriesName, volume = wish.volume))
            }
            wishlist.released.forEach { edition ->
                val cover = edition.cover
                entries.add(
                    Entry(edition.release.genre, cover.format, cover.title, cover.authors.firstOrNull(), isSeries = false, saga = edition.release.series?.name, volume = edition.release.series?.volume),
                )
            }
            val lines = listOf(L("Mes idées cadeaux 🎁")) + entries.body { it.lineWithSaga }
            return ShareMessage(
                (lines + footer(L("Télécharge Boukin :"))).joinToString("\n"),
                entries.count,
                entries.sagaCount,
            )
        }

        private fun footer(invitation: String): List<String> = listOf("", invitation, SITE_URL)
    }
}

private fun String.folded(): String = Normalizer.normalize(lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{M}"), "")

private class Entries {
    val all = mutableListOf<Entry>()
    private val index = mutableMapOf<String, Int>()

    val count: Int get() = all.size
    val seriesCount: Int get() = all.count { it.isSeries }

    /** The distinct sagas the wished volumes belong to. */
    val sagaCount: Int get() = all.mapNotNull { it.saga?.folded() }.toSet().size

    /** A second volume of a saga already listed joins its line. */
    fun add(entry: Entry) {
        val at = index[entry.key]
        if (at != null) {
            all[at].absorb(entry)
        } else {
            index[entry.key] = all.size
            all += entry
        }
    }

    fun body(line: (Entry) -> String): List<String> {
        val collator = Collator.getInstance()
        val lines = mutableListOf<String>()
        val byGenre = all.groupBy { it.genre ?: BookGenre.OTHER }
        for (genre in BookGenre.alphabetical) {
            val ofGenre = byGenre[genre] ?: continue
            lines += listOf("", "*${genre.label}*")
            val byFormat = ofGenre.groupBy { it.format }
            val formats = BookFormat.entries.filter { byFormat[it] != null }
            for (format in formats) {
                if (formats.size > 1 || format != BookFormat.BOOK) lines += "_${format.label}_"
                lines += byFormat.getValue(format)
                    .sortedWith { l, r -> if (l.isSeries != r.isSeries) (if (l.isSeries) -1 else 1) else collator.compare(l.name, r.name) }
                    .map(line)
            }
        }
        return lines
    }
}

private class Entry(
    val genre: BookGenre?,
    format: BookFormat,
    val name: String,
    val author: String?,
    val isSeries: Boolean,
    /** A wish's saga and volume, said beside its own title. */
    val saga: String? = null,
    val volume: Int? = null,
) {
    val format: BookFormat = if (format == BookFormat.AUDIOBOOK) BookFormat.BOOK else format

    /** The volumes a saga line holds. */
    var volumes = 1
        private set

    /** The saga's own stars, else its volumes'. */
    private var sagaRating: Double? = null
    private var ratings: List<Double> = emptyList()

    fun absorb(other: Entry) {
        volumes += other.volumes
        sagaRating = sagaRating ?: other.sagaRating
        ratings = ratings + other.ratings
    }

    /** One saga per format: its volumes are one line. */
    val key: String get() = "${if (isSeries) "series" else "book"}|${format.name}|${name.folded()}|${volume?.toString() ?: ""}"

    val line: String get() = line(if (isSeries) L("%@ (série)", name) else name, author)

    val lineWithVolumesAndStars: String
        get() {
            val title = when {
                !isSeries -> name
                volumes > 1 -> L("%@ (série, %lld tomes)", name, volumes)
                else -> L("%@ (série)", name)
            }
            val line = line(title, author)
            val stars = stars ?: return line
            return "$line $stars"
        }

    val lineWithSaga: String
        get() {
            val title = when {
                saga != null && volume != null && saga.isNotEmpty() && saga.folded() != name.folded() -> L("%@ (%@, tome %lld)", name, saga, volume)
                volume != null -> L("%@, tome %lld", name, volume)
                else -> name
            }
            return line(title, author)
        }

    /** The saga's stars, else the rounded mean of its volumes', to the half. */
    private val rating: Double?
        get() {
            sagaRating?.let { return it }
            if (ratings.isEmpty()) return null
            return Math.round(ratings.sum() / ratings.size * 2).toDouble() / 2
        }

    /** Full stars, a half for the half star given. */
    private val stars: String?
        get() {
            val rating = rating ?: return null
            if (rating <= 0) return null
            val full = rating.toInt()
            return "★".repeat(full) + if (rating - full >= 0.5) "½" else ""
        }

    companion object {
        fun of(book: Book): Entry {
            val membership = book.series
            val entry = if (membership != null && membership.name.isNotEmpty()) {
                Entry(book.genre, book.format, membership.name, book.authors.firstOrNull(), isSeries = true).also { it.sagaRating = book.seriesRating }
            } else {
                Entry(book.genre, book.format, book.title, book.authors.ifEmpty { null }?.joinToString(", "), isSeries = false)
            }
            book.rating?.let { entry.ratings = listOf(it) }
            return entry
        }

        private fun line(title: String, author: String?): String = if (author.isNullOrEmpty()) "• $title" else "• $title — $author"
    }
}
