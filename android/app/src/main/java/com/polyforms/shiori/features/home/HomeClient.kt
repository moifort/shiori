package com.polyforms.shiori.features.home

import com.polyforms.shiori.features.friends.CopiedStatus
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.features.friends.Friend
import com.polyforms.shiori.features.friends.FriendsApi
import com.polyforms.shiori.features.friends.ReceivedRecommendation
import com.polyforms.shiori.features.friends.RecommendationApi
import com.polyforms.shiori.features.book.BookAddition
import com.polyforms.shiori.features.book.BookApi
import com.polyforms.shiori.features.book.BookDraft
import com.polyforms.shiori.features.discover.AwaitedApi
import com.polyforms.shiori.features.discover.AwaitedEdition
import com.polyforms.shiori.features.discover.DiscoverApi
import com.polyforms.shiori.features.discover.DiscoveryPage
import com.polyforms.shiori.features.discover.DismissalReason
import com.polyforms.shiori.features.discover.MonthlyDiscoveries
import com.polyforms.shiori.features.discover.ReleaseFormat
import com.polyforms.shiori.features.discover.SuggestionsApi
import com.polyforms.shiori.features.wishlist.Wish
import com.polyforms.shiori.features.wishlist.WishlistApi
import com.polyforms.shiori.shared.AnalyticsEvent
import com.polyforms.shiori.shared.ReadingStatus

/** What the Home asks of the server. */
interface HomeClient {
    suspend fun dashboard(): Dashboard

    /** The dashboard, the discoveries and the hero's prompts in one request; null asks them apart. */
    suspend fun opening(): HomeOpening? = null
    suspend fun discoveries(): MonthlyDiscoveries
    suspend fun lookUpDiscoveries(): MonthlyDiscoveries
    suspend fun discovery(format: ReleaseFormat): DiscoveryPage
    suspend fun awaited(format: ReleaseFormat): List<AwaitedEdition>
    suspend fun dismissSuggestion(id: String, reason: DismissalReason)
    suspend fun stopAwaiting(editionId: String)
    suspend fun reconsiderSuggestion(id: String)
    suspend fun genreInsights(): GenreInsights
    /** The years read, a cover per book: the statistics page's shelves. */
    suspend fun readingYears(): List<ReadingYear> = emptyList()
    suspend fun addBook(draft: BookDraft): String
    /** Answers the wish's id, which "Envies" on the discovery's page takes back. */
    suspend fun wish(draft: BookDraft): String
    suspend fun removeWish(wishId: String) {}
    suspend fun deleteBook(id: String)
    suspend fun awaitEdition(draft: BookDraft, format: ReleaseFormat): String
    suspend fun finish(bookId: String)
    suspend fun recordPage(bookId: String, page: Int?, status: ReadingStatus?)
    suspend fun rate(bookId: String, stars: Double)

    /** A hero prompt turned down from its closed eye, or taken back. */
    suspend fun dismissPrompt(prompt: HomePrompt, dismissed: Boolean) {}

    /** The books friends recommended that lead the hero. None by default. */
    suspend fun recommendations(): List<ReceivedRecommendation> = emptyList()
    /** A book just finished, recommended to the friends picked under its stars. */
    suspend fun recommend(bookId: String, friendIds: List<String>): List<String> = friendIds
    /** A recommendation's book onto the pile or among the books read, from the hero's "+ Ajouter"; answers the reader's new book's id. */
    suspend fun addRecommended(friendId: String, bookId: String, status: CopiedStatus, format: BookFormat): String = ""
    /** A recommendation's book wished for from the hero; answers the wish's id. */
    suspend fun wishRecommended(friendId: String, bookId: String, format: ReleaseFormat): String = ""
    /** A recommendation's edition in the app's language awaited from the hero; answers the awaited edition's id. */
    suspend fun awaitRecommended(friendId: String, bookId: String, format: ReleaseFormat): String = ""
    /** A recommendation turned down from the hero's eye, or taken back. */
    suspend fun dismissRecommendation(id: String, dismissed: Boolean) {}
    /** Who a book just finished may be recommended to. None by default. */
    suspend fun friends(): List<Friend> = emptyList()

    companion object {
        val live: HomeClient = object : HomeClient {
            override suspend fun dashboard() = HomeApi.dashboard()
            override suspend fun opening() = HomeApi.opening()
            override suspend fun discoveries() = SuggestionsApi.monthly(ReleaseFormat.BOOK, lookUp = false)
            override suspend fun lookUpDiscoveries() = SuggestionsApi.monthly(ReleaseFormat.BOOK, lookUp = true)
            override suspend fun discovery(format: ReleaseFormat) = DiscoverApi.discovery(format)
            override suspend fun awaited(format: ReleaseFormat) = AwaitedApi.awaited(format)
            override suspend fun dismissSuggestion(id: String, reason: DismissalReason) = SuggestionsApi.dismiss(id, reason)
            override suspend fun stopAwaiting(editionId: String) = AwaitedApi.stop(editionId)
            override suspend fun reconsiderSuggestion(id: String) = SuggestionsApi.reconsider(id)
            override suspend fun genreInsights() = HomeApi.genreInsights()
            override suspend fun readingYears() = HomeApi.readingYears()
            override suspend fun addBook(draft: BookDraft) = BookAddition.add(draft, source = AnalyticsEvent.BookSource.DISCOVER).id
            override suspend fun wish(draft: BookDraft) = WishlistApi.wish(draft, Wish.Origin.DISCOVERY).id
            override suspend fun removeWish(wishId: String) = WishlistApi.remove(wishId)
            override suspend fun deleteBook(id: String) = BookApi.delete(id)
            // A discovery awaited from the home's strip.
            override suspend fun awaitEdition(draft: BookDraft, format: ReleaseFormat) = AwaitedApi.awaitScanned(draft, format, com.polyforms.shiori.features.wishlist.Wish.Origin.DISCOVERY).id
            override suspend fun finish(bookId: String) {
                BookApi.setStatus(bookId, ReadingStatus.READ)
            }
            override suspend fun recordPage(bookId: String, page: Int?, status: ReadingStatus?) {
                if (page != null) BookApi.recordPage(bookId, page)
                if (status != null) BookApi.setStatus(bookId, status)
            }
            override suspend fun rate(bookId: String, stars: Double) {
                BookApi.rate(bookId, stars)
            }
            override suspend fun dismissPrompt(prompt: HomePrompt, dismissed: Boolean) = HomeApi.dismiss(prompt, dismissed)
            override suspend fun recommendations() = RecommendationApi.received()
            override suspend fun recommend(bookId: String, friendIds: List<String>) = RecommendationApi.recommend(bookId, friendIds)
            override suspend fun addRecommended(friendId: String, bookId: String, status: CopiedStatus, format: BookFormat) =
                FriendsApi.addBook(friendId, bookId, status, format)
            override suspend fun wishRecommended(friendId: String, bookId: String, format: ReleaseFormat) = WishlistApi.wish(friendId, bookId, format).id
            override suspend fun awaitRecommended(friendId: String, bookId: String, format: ReleaseFormat) =
                AwaitedApi.awaitEdition(friendId, bookId, format).id
            override suspend fun dismissRecommendation(id: String, dismissed: Boolean) = RecommendationApi.dismiss(id, dismissed)
            override suspend fun friends() = FriendsApi.friends()
        }
    }
}
