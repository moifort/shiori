package com.polyforms.shiori.features.home

import android.content.Context
import com.polyforms.shiori.features.discover.AuthorDiscovery
import com.polyforms.shiori.features.discover.AwaitedEdition
import com.polyforms.shiori.features.discover.AwaitedState
import com.polyforms.shiori.features.discover.DiscoveryVolume
import com.polyforms.shiori.shared.ReleaseDateText
import com.polyforms.shiori.features.news.ReleaseSource
import com.polyforms.shiori.features.news.UpcomingRelease
import java.text.Collator
import com.polyforms.shiori.shared.AppContext
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.SeriesMembership
import com.polyforms.shiori.shared.VolumeKind
import kotlinx.serialization.Serializable

/** Something out or coming the Home shows: a saga's volume, or an awaited edition. */
@Serializable
sealed interface HomeRelease {
    val id: String
    val date: String?
    val name: String

    @Serializable
    data class Volume(val release: DiscoveryVolume) : HomeRelease {
        override val id: String get() = release.id
        override val date: String? get() = release.volume.date
        override val name: String get() = release.saga.series.name
    }

    @Serializable
    data class Awaited(val edition: AwaitedEdition) : HomeRelease {
        override val id: String get() = "awaited-${edition.id}"
        override val date: String? get() = edition.date
        override val name: String get() = edition.title
    }

    /** A favourite author's news the rows above do not hold: opened as Actualités opens it. */
    @Serializable
    data class Announced(val release: UpcomingRelease) : HomeRelease {
        override val id: String get() = "announced-${release.id}"
        override val date: String? get() = release.date
        override val name: String get() = release.title ?: release.seriesName ?: ""
    }
}

/**
 * The favourite authors' news, as Actualités' "Auteurs préférés" holds it: each hearted author's
 * next work, in both formats, and the editions awaited of theirs, read off the Découvrir rows the
 * server marks with the reader's hearts, so the home asks nothing more for it.
 */
fun favouriteAuthorsNews(
    books: List<AuthorDiscovery>,
    audiobooks: List<AuthorDiscovery>,
    awaited: List<AwaitedEdition>,
): List<UpcomingRelease> {
    val works = listOf(books to BookFormat.BOOK, audiobooks to BookFormat.AUDIOBOOK).flatMap { (rows, format) ->
        rows.mapNotNull { row ->
            val next = row.next
            if (!row.author.favorite || next == null) return@mapNotNull null
            UpcomingRelease(
                id = "author~${row.author.key}~${format.name.lowercase()}~${next.title}",
                source = ReleaseSource.AUTHOR,
                format = format,
                title = next.title,
                authors = listOf(row.author.name),
                date = next.date,
                coverURL = next.coverURL,
                seriesName = next.seriesName,
                volume = next.volume,
                author = UpcomingRelease.AuthorRef(row.author.key, row.author.name, true, row.author.portraitURL),
                sagaRating = null,
                sagaFavorite = false,
                favoriteAuthor = true,
            )
        }
    }
    val editions = awaited.filter { it.favoriteAuthor == true && it.state == AwaitedState.ANNOUNCED }.map { edition ->
        UpcomingRelease(
            id = "awaited~${edition.id}",
            source = ReleaseSource.AWAITED,
            format = edition.format.bookFormatOfRelease,
            title = edition.title,
            authors = edition.authors,
            date = edition.date,
            coverURL = edition.coverURL,
            seriesName = null,
            volume = null,
            author = null,
            sagaRating = null,
            sagaFavorite = false,
            favoriteAuthor = true,
        )
    }
    return works + editions
}

private val com.polyforms.shiori.features.discover.ReleaseFormat.bookFormatOfRelease: BookFormat
    get() = if (this == com.polyforms.shiori.features.discover.ReleaseFormat.AUDIOBOOK) BookFormat.AUDIOBOOK else BookFormat.BOOK

/**
 * The favourite authors' news the rows and the editions awaited leave out — a work their own watch
 * found, an edition awaited still undated — slotted among the dated by their day, the undated after
 * everything, however many: what Actualités' "Auteurs préférés" holds is on the home too. Their
 * followed sagas' volumes and the dated editions are already there.
 */
fun withFavouriteAuthorsNews(releases: List<HomeRelease>, announced: List<UpcomingRelease>, today: String): List<HomeRelease> {
    val news = announced.filter { release ->
        if (!release.isFavoriteAuthor) return@filter false
        when (release.source) {
            ReleaseSource.AUTHOR -> Unit
            ReleaseSource.AWAITED -> if (release.date != null) return@filter false
            ReleaseSource.SAGA, ReleaseSource.NARRATOR -> return@filter false
        }
        val date = release.date ?: return@filter true
        date == today || ReleaseDateText.isUpcoming(date)
    }
    val dated = news.filter { it.date != null }.map { HomeRelease.Announced(it) }
    val undated = news.filter { it.date == null }.map { HomeRelease.Announced(it) }
    if (dated.isEmpty()) return releases + undated
    // The ones out lead, newest first; what is to come follows, soonest first: an announcement
    // takes its place among the latter.
    val out = releases.filter { release ->
        val date = release.date ?: return@filter false
        !(date == today || ReleaseDateText.isUpcoming(date))
    }
    val outIds = out.map { it.id }.toSet()
    val collator = Collator.getInstance()
    val coming = (releases.filter { it.id !in outIds } + dated).sortedWith { left, right ->
        val l = ReleaseDateText.lastDay(left.date ?: "9999")
        val r = ReleaseDateText.lastDay(right.date ?: "9999")
        if (l != r) l.compareTo(r) else collator.compare(left.name, right.name)
    }
    return out + coming + undated
}

/** A release as a cover draws it. */
fun releaseTile(release: HomeRelease): Book = when (release) {
    is HomeRelease.Awaited -> release.edition.cover
    is HomeRelease.Announced -> release.release.cover
    is HomeRelease.Volume -> {
        val series = release.release.saga.series
        val volume = release.release.volume
        Book(
            id = "release-${series.id}-${volume.number}",
            title = volume.title,
            authors = listOfNotNull(series.author),
            format = if (series.isAudio) BookFormat.AUDIOBOOK else BookFormat.BOOK,
            genre = series.genre,
            language = series.language,
            series = SeriesMembership(series.seriesId, series.name, volume.number, VolumeKind.MAIN),
            coverURL = volume.coverURL,
            status = ReadingStatus.TO_READ,
        )
    }
}

/** The releases the reader marked seen on the Home, kept on the device, the latest two hundred. */
class SeenReleases(private val key: String = "home-seen-releases") {
    private val preferences get() = AppContext.get().getSharedPreferences("shiori", Context.MODE_PRIVATE)
    private fun read(): List<String> = preferences.getString(key, null)?.split("\n")?.filter { it.isNotEmpty() } ?: emptyList()
    private fun write(ids: List<String>) = preferences.edit().putString(key, ids.joinToString("\n")).apply()

    val all: Set<String> get() = read().toSet()

    fun see(id: String) = write((read().filter { it != id } + id).takeLast(LIMIT))

    fun unsee(id: String) = write(read().filter { it != id })

    companion object {
        const val LIMIT = 200
    }
}
