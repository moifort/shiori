package com.polyforms.shiori.features.discover

import com.polyforms.shiori.features.authors.FollowedAuthor
import com.polyforms.shiori.features.friends.FriendPicks
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.DiscoveredVolume
import com.polyforms.shiori.shared.FollowedSeries
import com.polyforms.shiori.shared.SeriesMembership
import kotlinx.serialization.Serializable

/** The next volume announced that the reader does not hold, and whether the saga was looked up. */
@Serializable
data class SagaReleases(val watched: Boolean, val next: DiscoveredVolume?)

/** A saga the reader follows and what it has for them. */
@Serializable
data class SagaDiscovery(
    val series: FollowedSeries,
    val releases: SagaReleases,
    val missing: List<Int> = emptyList(),
    val recent: List<DiscoveredVolume> = emptyList(),
) {
    val id: String get() = series.id

    companion object {
        /**
         * The saga of a book the reader holds, as the page of a volume of it they lack reads it: the
         * edition of their copy, followed as the saga's screen opens one.
         */
        fun holding(book: Book, series: SeriesMembership, ownedCount: Int) = SagaDiscovery(
            series = FollowedSeries(
                seriesId = series.id,
                name = series.name,
                isAudio = book.format == BookFormat.AUDIOBOOK,
                author = book.authors.firstOrNull(),
                language = book.language,
                state = null,
                genre = book.genre,
                ownedCount = ownedCount,
            ),
            releases = SagaReleases(true, null),
        )
    }
}

/** A work of an author outside the sagas the reader holds. */
@Serializable
data class DiscoveredWork(
    val title: String,
    val date: String?,
    val isbn13: String?,
    val coverURL: String?,
    val audibleURL: String? = null,
    val seriesName: String?,
    val volume: Int?,
) {
    val id: String get() = title
}

/** What one author has for the reader in one format. */
@Serializable
data class AuthorReleases(val next: DiscoveredWork? = null, val recent: List<DiscoveredWork> = emptyList(), val awaited: List<AwaitedEdition> = emptyList()) {
    val isEmpty: Boolean get() = next == null && recent.isEmpty() && awaited.isEmpty()
}

/** A volume of a saga, with the saga it belongs to. */
@Serializable
data class DiscoveryVolume(val saga: SagaDiscovery, val volume: DiscoveredVolume) {
    val id: String get() = "${saga.id}-${volume.number}"
}

@Serializable
data class AuthorDiscovery(
    val author: FollowedAuthor,
    val next: DiscoveredWork?,
    val recent: List<DiscoveredWork>,
    val awaited: List<AwaitedEdition>,
    val sagas: List<SagaDiscovery> = emptyList(),
) {
    val id: String get() = author.id
    val isEmpty: Boolean get() = next == null && recent.isEmpty() && awaited.isEmpty() && sagas.isEmpty()
}

/** Everything Découvrir draws, kept as one snapshot. */
@Serializable
data class DiscoveryFeed(
    val rows: Map<ReleaseFormat, List<SagaDiscovery>> = emptyMap(),
    val authors: Map<ReleaseFormat, List<AuthorDiscovery>> = emptyMap(),
    val followed: Map<ReleaseFormat, Int> = emptyMap(),
    val picks: FriendPicks = FriendPicks(),
    val awaited: Map<ReleaseFormat, List<AwaitedEdition>> = emptyMap(),
)

data class DiscoveryPage(val rows: List<SagaDiscovery>, val authors: List<AuthorDiscovery>, val unwatched: Int, val followed: Int)
