package com.polyforms.shiori.features.discover

import com.polyforms.shiori.graphql.AwaitBookEditionMutation
import com.polyforms.shiori.graphql.AwaitFriendBookEditionMutation
import com.polyforms.shiori.graphql.AwaitScannedEditionMutation
import com.polyforms.shiori.graphql.AwaitedEditionsQuery
import com.polyforms.shiori.graphql.BookEditionOfferQuery
import com.polyforms.shiori.graphql.DraftEditionFormatsQuery
import com.polyforms.shiori.graphql.DraftWishableFormatsQuery
import com.polyforms.shiori.graphql.DraftEditionOfferQuery
import com.polyforms.shiori.graphql.FriendBookEditionOfferQuery
import com.polyforms.shiori.graphql.StopAwaitingEditionMutation
import com.polyforms.shiori.graphql.fragment.AwaitedEditionFields
import com.polyforms.shiori.graphql.fragment.EditionOfferFields
import com.polyforms.shiori.graphql.type.AwaitedState as GAwaitedState
import com.polyforms.shiori.graphql.type.ReleaseFormat as GReleaseFormat
import com.polyforms.shiori.graphql.type.ScannedBookInput
import com.polyforms.shiori.graphql.type.WishOrigin
import com.apollographql.apollo.api.Optional
import com.polyforms.shiori.features.wishlist.Wish
import com.polyforms.shiori.graphql.type.SeriesPlacementInput
import com.polyforms.shiori.features.book.BookDraft
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.BookOrigin
import com.polyforms.shiori.shared.GraphQLClient
import com.polyforms.shiori.shared.InstantSerializer
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.ReleaseDateText
import com.polyforms.shiori.shared.Showcase
import com.polyforms.shiori.shared.SystemTint
import com.polyforms.shiori.shared.asDomain
import com.polyforms.shiori.shared.asOptional
import com.polyforms.shiori.shared.book.BookState
import com.polyforms.shiori.shared.graphQL
import com.polyforms.shiori.shared.parseISO8601
import com.polyforms.shiori.shared.present
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.serialization.Serializable
import java.time.Instant
import java.util.UUID

/** The saga read or the saga heard: Découvrir asks for each apart and draws them mixed. */
@Serializable
enum class ReleaseFormat {
    BOOK, AUDIOBOOK;

    val symbol: String get() = if (this == BOOK) "book" else "headphones"
    val graphQL: GReleaseFormat get() = if (this == BOOK) GReleaseFormat.BOOK else GReleaseFormat.AUDIOBOOK

    /** The action that awaits a book's edition in this format, in a menu with no format sections — a book the reader holds. In a "+ Ajouter" section it reads "Ajouter aux envies". */
    val awaitLabel: String get() = if (this == BOOK) L("Guetter la traduction") else L("Guetter la sortie audio")

    /** Giving that await up, in the same menu. */
    val stopAwaitLabel: String get() = if (this == BOOK) L("Ne plus guetter la traduction") else L("Ne plus guetter la sortie audio")
    /** Awaiting a saga's first volume in this edition, from a later volume. */
    val awaitedTitle: String get() = if (this == BOOK) L("Bientôt en FR") else L("Bientôt en audio")
    val storeName: String get() = if (this == BOOK) "Amazon" else "Audible"
    val usesAudibleTint: Boolean get() = this == AUDIOBOOK

    companion object {
        fun of(format: GReleaseFormat): ReleaseFormat? = when (format) {
            GReleaseFormat.BOOK -> BOOK
            GReleaseFormat.AUDIOBOOK -> AUDIOBOOK
            else -> null
        }
    }
}

@Serializable
enum class AwaitedState { UNANNOUNCED, ANNOUNCED, AVAILABLE }

/** An edition the reader awaits: a translation, a recording, and where it stands. */
@Serializable
data class AwaitedEdition(
    val id: String,
    val format: ReleaseFormat,
    /** The edition as every list and its page draw it. */
    val release: Release,
    /** When the reader started awaiting it. */
    @Serializable(InstantSerializer::class) val awaitedAt: Instant?,
    /** The book it was awaited from, on its owner's shelf. Null for one awaited from a scan. */
    val bookId: String?,
    /** The reader's own id for their copy, a friend's for theirs. */
    val ownerId: String,
    /** The first name of the friend it was awaited at: who recommended it. */
    val recommendedBy: String? = null,
    /**
     * The last time something new was seen of it: found announced or dated, or out on its day.
     * What "Récemment ajoutés" files it at when later than `awaitedAt`.
     */
    @Serializable(InstantSerializer::class) val seenAt: Instant? = null,
    /**
     * Once out, when it became one the reader could have — the latest of the day it was awaited,
     * its release and the alert that told them — as the server decides it: what "Récemment
     * disponibles" orders it by.
     */
    @Serializable(InstantSerializer::class) val availableSince: Instant? = null,
    /**
     * Where it was awaited from, as a wish names it: a friend's shelf, Découvrir, an award, an
     * author, a scan. Null for one awaited from the reader's own shelf, or from no shelf before the
     * server kept it.
     */
    val origin: Wish.Origin? = null,
    /** Whether the reader hearted one of its authors, as the server says: the edition is then a favourite author's news too. */
    val favoriteAuthor: Boolean? = null,
) {
    /** An edition known only by what a page or a fixture says of it: nothing described yet. */
    constructor(
        id: String,
        format: ReleaseFormat,
        state: AwaitedState,
        title: String,
        originalTitle: String,
        originalLanguage: BookLanguage?,
        authors: List<String>,
        date: String?,
        coverURL: String?,
        storeURL: String?,
        awaitedAt: Instant?,
        bookId: String?,
        ownerId: String,
    ) : this(
        id,
        format,
        Release.listed(
            key = id,
            title = title,
            originalTitle = originalTitle,
            authors = authors,
            releaseFormat = format,
            originalLanguage = originalLanguage,
            state = state,
            date = date,
            coverURL = coverURL,
            storeURL = storeURL,
        ),
        awaitedAt,
        bookId,
        ownerId,
    )

    val state: AwaitedState get() = release.state
    /** Its title in the language awaited once found, else the original's. */
    val title: String get() = release.title
    val originalTitle: String get() = release.originalTitle
    val originalLanguage: BookLanguage? get() = release.originalLanguage
    val authors: List<String> get() = release.authors
    /** `YYYY`, `YYYY-MM` or `YYYY-MM-DD`; null until found, and for one announced with no date. */
    val date: String? get() = release.date
    val coverURL: String? get() = release.coverURL
    /** The recording on Audible, the printed edition on Amazon; null until a store confirmed it. */
    val storeURL: String? get() = release.storeURL

    val caption: String
        get() = when (state) {
            AwaitedState.AVAILABLE -> L("Disponible")
            AwaitedState.ANNOUNCED -> date?.let(ReleaseDateText::short) ?: L("Annoncé")
            AwaitedState.UNANNOUNCED -> L("Pas annoncé")
        }

    val stateLine: String
        get() = when (state) {
            AwaitedState.AVAILABLE -> date?.let { L("Sorti %@", ReleaseDateText.phrase(it)) } ?: L("Disponible")
            AwaitedState.ANNOUNCED -> date?.let(ReleaseDateText::coming) ?: L("Annoncé, sans date")
            AwaitedState.UNANNOUNCED -> L("Pas encore annoncé")
        }

    val stateTint: SystemTint?
        get() = when (state) {
            AwaitedState.AVAILABLE -> SystemTint.GREEN
            AwaitedState.ANNOUNCED -> SystemTint.ORANGE
            AwaitedState.UNANNOUNCED -> null
        }

    /** Drawn as the Books tab draws a book: on its tile and on its page alike. */
    val cover: Book get() = release.book("awaited-$id")

    val isAddable: Boolean get() = state != AwaitedState.UNANNOUNCED

    val announcedDate: String?
        get() {
            val date = date ?: return null
            return if (state == AwaitedState.ANNOUNCED && ReleaseDateText.isUpcoming(date)) date else null
        }

    val pageState: BookState?
        get() = if (announcedDate == null) BookState(stateLine, stateTint ?: SystemTint.GRAY) else null

    fun draft(shown: Book): BookDraft = BookDraft(
        title = shown.title,
        authors = shown.authors,
        format = if (format == ReleaseFormat.AUDIOBOOK) BookFormat.AUDIOBOOK else shown.format,
        genre = shown.genre,
        subgenres = shown.subgenres,
        synopsis = shown.synopsis,
        publisher = shown.publisher,
        firstPublishedIn = shown.firstPublishedIn,
        pageCount = shown.pageCount,
        isbn13 = shown.isbn13,
        series = shown.series,
        coverURL = shown.coverURL,
        status = ReadingStatus.TO_READ,
        origin = BookOrigin(BookOrigin.Kind.AWAITED),
    )

    companion object {
        fun pending(format: ReleaseFormat, book: Book) = AwaitedEdition(
            "pending-${book.id}-${format.name.lowercase()}", format, AwaitedState.UNANNOUNCED, book.title, book.title,
            null, book.authors, null, null, null, Instant.now(), book.id, "",
        )

        fun pending(format: ReleaseFormat, draft: BookDraft) = AwaitedEdition(
            "pending-${UUID.randomUUID()}", format, AwaitedState.UNANNOUNCED, draft.title, draft.title,
            draft.language, draft.authors, null, draft.coverURL, null, Instant.now(), null, "",
        )
    }
}

/** What a book's page offers to await: the formats the server can watch, those already awaited. */
data class EditionOffer(val formats: List<ReleaseFormat> = emptyList(), val awaited: List<AwaitedEdition> = emptyList()) {
    val awaitable: List<ReleaseFormat> get() = formats.filter { f -> awaited.none { it.format == f } }
}

val AwaitedEditionFields.asDomain: AwaitedEdition
    get() = AwaitedEdition(
        id = id,
        format = if (format == GReleaseFormat.AUDIOBOOK) ReleaseFormat.AUDIOBOOK else ReleaseFormat.BOOK,
        release = release.releaseFields.asRelease,
        awaitedAt = parseISO8601(awaitedAt),
        bookId = sourceBookId,
        ownerId = ownerId,
        recommendedBy = recommendedBy,
        seenAt = seenAt?.let(::parseISO8601),
        availableSince = availableSince?.let(::parseISO8601),
        origin = origin?.let { kept -> Wish.Origin.entries.firstOrNull { it.name == kept.rawValue } },
        favoriteAuthor = favoriteAuthor,
    )

private val EditionOfferFields.asDomain: EditionOffer
    get() = EditionOffer(formats.mapNotNull(ReleaseFormat::of), awaited.map { it.awaitedEditionFields.asDomain })

object AwaitedApi {
    /** Posted when an edition starts or stops being awaited, so Découvrir's strip follows. */
    /** Each notice names the edition no longer awaited when one was given up: a list holding it drops it at once, before its reload answers. */
    private val changes = MutableSharedFlow<String?>(extraBufferCapacity = 4)
    val didChange: SharedFlow<String?> get() = changes

    suspend fun awaited(format: ReleaseFormat): List<AwaitedEdition> {
        if (Showcase.isOn) return emptyList()
        return GraphQLClient.fetch(AwaitedEditionsQuery(format.graphQL)).awaitedEditions.map { it.awaitedEditionFields.asDomain }
    }

    suspend fun offer(bookId: String): EditionOffer? {
        if (Showcase.isOn) return null
        return GraphQLClient.fetch(BookEditionOfferQuery(bookId)).bookEditionOffer?.editionOfferFields?.asDomain
    }

    suspend fun formats(language: BookLanguage, format: BookFormat): List<ReleaseFormat> {
        if (Showcase.isOn) return emptyList()
        return GraphQLClient.fetch(DraftEditionFormatsQuery(language.graphQL, format.graphQL)).draftEditionFormats.mapNotNull(ReleaseFormat::of)
    }

    /** What a book not added yet may be wished for in: the book, and its recording once the release watch found it. */
    suspend fun wishableFormats(title: String, author: String, language: BookLanguage, format: BookFormat): List<ReleaseFormat> {
        if (Showcase.isOn) return listOf(ReleaseFormat.BOOK)
        return GraphQLClient.fetch(
            DraftWishableFormatsQuery(title = title, author = author, language = language.graphQL, format = format.graphQL),
        ).draftWishableFormats.mapNotNull(ReleaseFormat::of)
    }

    suspend fun offer(friendId: String, bookId: String): EditionOffer? =
        GraphQLClient.fetch(FriendBookEditionOfferQuery(friendId, bookId)).friendBookEditionOffer?.editionOfferFields?.asDomain

    suspend fun awaitEdition(bookId: String, format: ReleaseFormat): AwaitedEdition {
        val data = GraphQLClient.perform(AwaitBookEditionMutation(bookId, format.graphQL), changesLibrary = false)
        changes.tryEmit(null)
        return data.awaitBookEdition.awaitedEditionFields.asDomain
    }

    suspend fun awaitEdition(friendId: String, bookId: String, format: ReleaseFormat): AwaitedEdition {
        val data = GraphQLClient.perform(AwaitFriendBookEditionMutation(friendId, bookId, format.graphQL), changesLibrary = false)
        changes.tryEmit(null)
        return data.awaitFriendBookEdition.awaitedEditionFields.asDomain
    }

    suspend fun awaitScanned(draft: BookDraft, format: ReleaseFormat, origin: Wish.Origin): AwaitedEdition {
        // The showcase reaches no server: the edition is awaited, nothing announced yet.
        if (Showcase.isOn) return AwaitedEdition.pending(format, draft)
        val data = GraphQLClient.perform(AwaitScannedEditionMutation(scannedInput(draft), format.graphQL, Optional.present(WishOrigin.safeValueOf(origin.name))), changesLibrary = false)
        changes.tryEmit(null)
        return data.awaitScannedEdition.awaitedEditionFields.asDomain
    }

    /**
     * What the page of a book nobody here holds — a volume a saga lacks, a wish — offers to await,
     * and what of it is awaited already. Asks nothing of the web: awaiting does.
     */
    suspend fun offer(draft: BookDraft): EditionOffer {
        // The showcase's books are printed: their recording, as the server's rule offers it.
        if (Showcase.isOn) return EditionOffer(if (draft.format == BookFormat.AUDIOBOOK) emptyList() else listOf(ReleaseFormat.AUDIOBOOK))
        return GraphQLClient.fetch(DraftEditionOfferQuery(scannedInput(draft))).draftEditionOffer.editionOfferFields.asDomain
    }

    /** A book on no shelf as the server takes it to await. */
    private fun scannedInput(draft: BookDraft): ScannedBookInput =
        ScannedBookInput(
            authors = draft.authors.ifEmpty { null }.present(),
            coverUrl = draft.coverURL.asOptional(),
            format = draft.format.graphQL,
            genre = draft.genre?.graphQL.present(),
            language = draft.language?.graphQL.present(),
            series = draft.series?.let { SeriesPlacementInput(name = it.name, volume = it.volume.present()) }.present(),
            title = draft.title,
        )

    suspend fun stop(id: String) {
        GraphQLClient.perform(StopAwaitingEditionMutation(id), changesLibrary = false)
        changes.tryEmit(id)
    }
}
