@file:UseSerializers(InstantSerializer::class)

package com.polyforms.shiori.features.friends

import com.polyforms.shiori.features.discover.ReleaseFormat
import com.polyforms.shiori.graphql.BookRecommendedToQuery
import com.polyforms.shiori.graphql.DismissRecommendationMutation
import com.polyforms.shiori.graphql.ReceivedRecommendationsQuery
import com.polyforms.shiori.graphql.RecommendBookMutation
import com.polyforms.shiori.graphql.fragment.ReceivedRecommendationFields
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.GraphQLClient
import com.polyforms.shiori.shared.InstantSerializer
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.Showcase
import com.polyforms.shiori.shared.account.AccountAvatar
import com.polyforms.shiori.shared.account.AvatarColor
import com.polyforms.shiori.shared.account.AvatarHero
import com.polyforms.shiori.shared.asDomain
import com.polyforms.shiori.shared.parseISO8601
import kotlinx.serialization.Serializable
import kotlinx.serialization.UseSerializers
import java.time.Instant

/**
 * A book a friend finished and recommended to the reader, as the home screen leads with it: only
 * the catalogue facts of their copy, who sent it and when. The server says which still lead: not
 * taken up, not turned down, sent within thirty days.
 */
@Serializable
data class ReceivedRecommendation(
    val id: String,
    val sentAt: Instant,
    val friendId: String,
    val friendName: String,
    val avatarHero: AvatarHero? = null,
    val avatarColor: AvatarColor? = null,
    /** The friend's copy, which the book page opens. */
    val bookId: String,
    val title: String,
    val authors: List<String>,
    val format: BookFormat,
    val language: BookLanguage? = null,
    val seriesName: String? = null,
    val volume: Int? = null,
    val coverURL: String? = null,
    val inLibrary: Boolean = false,
    val wished: Boolean = false,
    /** The formats its edition in the app's language may be awaited in, as the page of the friend's book offers them: the server's rule. */
    val awaitableFormats: List<ReleaseFormat> = emptyList(),
    /** The formats it may be wished for in: its recording only once that recording exists, out or announced — the server's rule. */
    val wishableFormats: List<ReleaseFormat> = listOf(ReleaseFormat.BOOK),
) {
    val avatar: AccountAvatar
        get() = avatarHero?.let { AccountAvatar.Hero(it) } ?: avatarColor?.let { AccountAvatar.Tinted(it) } ?: AccountAvatar.Initials

    /** Drawn as the Books tab draws a book, the headphones on a recording. */
    val cover: Book
        get() = Book(id = "recommended-$id", title = title, authors = authors, format = format, coverURL = coverURL, status = ReadingStatus.TO_READ)

    companion object {
        /** Sophie's advice on Projet Dernière Chance, for previews. */
        val preview = ReceivedRecommendation(
            id = "reader~sophie~projet",
            sentAt = Instant.now().minusSeconds(2 * 3600),
            friendId = "sophie",
            friendName = "Sophie",
            avatarHero = AvatarHero.ALICE,
            bookId = "projet",
            title = "Projet Dernière Chance",
            authors = listOf("Andy Weir"),
            format = BookFormat.BOOK,
            coverURL = "https://covers.openlibrary.org/b/isbn/9780593135204-L.jpg",
            awaitableFormats = listOf(ReleaseFormat.AUDIOBOOK),
        )
    }
}

/** What the reader asks of the server about recommendations: send one, see whom a book went to, and the ones received. */
object RecommendationApi {
    /** Recommends one of the reader's books to some friends; answers the friends it went to now — one who had it already is skipped. */
    suspend fun recommend(bookId: String, friendIds: List<String>): List<String> {
        if (Showcase.isOn) return friendIds
        return GraphQLClient.perform(RecommendBookMutation(bookId, friendIds), changesLibrary = false).recommendBook
    }

    /** The friends a book of the reader's went to already. */
    suspend fun recommendedTo(bookId: String): List<String> {
        if (Showcase.isOn) return emptyList()
        return GraphQLClient.fetch(BookRecommendedToQuery(bookId)).bookRecommendedTo
    }

    /** The books friends recommended that the home screen leads with, the latest first. */
    suspend fun received(): List<ReceivedRecommendation> {
        if (Showcase.isOn) return emptyList()
        return GraphQLClient.fetch(ReceivedRecommendationsQuery()).receivedRecommendations.mapNotNull { it.receivedRecommendationFields.asDomain }
    }

    /** Turned down from the home screen's eye, or taken back. */
    suspend fun dismiss(id: String, dismissed: Boolean = true) {
        GraphQLClient.perform(DismissRecommendationMutation(id, dismissed), changesLibrary = false)
    }
}

private val ReceivedRecommendationFields.asDomain: ReceivedRecommendation?
    get() {
        val sentAt = parseISO8601(sentAt) ?: return null
        return ReceivedRecommendation(
            id = id,
            sentAt = sentAt,
            friendId = friendId,
            friendName = friendFirstName ?: L("Un ami"),
            avatarHero = friendAvatarHero?.let { AvatarHero.ofGraphQL(it.rawValue) },
            avatarColor = friendAvatarColor?.let { c -> AvatarColor.entries.firstOrNull { it.name == c.rawValue } },
            bookId = bookId,
            title = title,
            authors = authors,
            format = format.asDomain,
            language = language?.asDomain,
            seriesName = seriesName,
            volume = volume,
            coverURL = coverUrl,
            inLibrary = inLibrary,
            wished = wished,
            awaitableFormats = awaitableFormats.mapNotNull { ReleaseFormat.of(it) },
            wishableFormats = wishableFormats.mapNotNull { ReleaseFormat.of(it) },
        )
    }
