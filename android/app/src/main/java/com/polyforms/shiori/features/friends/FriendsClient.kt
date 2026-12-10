package com.polyforms.shiori.features.friends

import com.polyforms.shiori.features.book.FriendOpinions
import com.polyforms.shiori.features.book.BookApi
import com.polyforms.shiori.features.discover.AwaitedApi
import com.polyforms.shiori.features.discover.AwaitedEdition
import com.polyforms.shiori.features.discover.EditionOffer
import com.polyforms.shiori.features.discover.ReleaseFormat
import com.polyforms.shiori.features.wishlist.WishlistApi
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.SeriesState

/** Everything the friends' screens ask of the server: `live` goes through `FriendsApi`. */
interface FriendsClient {
    suspend fun friends(): List<Friend>
    suspend fun myShelf(): FriendProfile
    suspend fun libraryPage(friendId: String, status: ReadingStatus?, format: BookFormat?, after: String?): Pair<List<FriendBook>, Boolean>
    suspend fun sagaPage(friendId: String, state: SeriesState?, loved: Boolean, after: String?): Pair<List<FriendSaga>, Boolean>
    suspend fun book(friendId: String, bookId: String): FriendBook?
    suspend fun audio(friendId: String, bookId: String): AudioAvailability?
    suspend fun addBook(friendId: String, bookId: String, status: CopiedStatus, format: BookFormat)
    suspend fun offer(friendId: String, bookId: String): EditionOffer?
    suspend fun awaitEdition(friendId: String, bookId: String, format: ReleaseFormat): AwaitedEdition
    suspend fun stopAwaiting(editionId: String)
    suspend fun invite(): FriendInvitation
    suspend fun accept(code: String): Friend
    suspend fun remove(userId: String)

    /** Onto the reader's wishlist: the server re-reads the friend's book. Answers the wish's id. */
    suspend fun wish(friendId: String, bookId: String, format: ReleaseFormat): String

    /** A wish taken back, from "Envies" tapped again. */
    suspend fun removeWish(wishId: String)

    /** The Amis tab's rails for the friends chosen; none means every friend. */
    suspend fun friendsShelf(friendIds: List<String>): FriendsShelf

    /** One friend's statistics page; null for somebody no longer a friend. */
    suspend fun statistics(friendId: String): FriendStatistics? = null

    /** What the friends said of a friend's book, and the reader's own note. */
    suspend fun opinions(friendId: String, bookId: String): FriendOpinions = FriendOpinions()

    companion object {
        val live: FriendsClient = object : FriendsClient {
            override suspend fun friends() = FriendsApi.friends()
            override suspend fun myShelf() = FriendsApi.myShelf()
            override suspend fun libraryPage(friendId: String, status: ReadingStatus?, format: BookFormat?, after: String?) =
                FriendsApi.libraryPage(friendId, status, format, after)
            override suspend fun sagaPage(friendId: String, state: SeriesState?, loved: Boolean, after: String?) =
                FriendsApi.sagaPage(friendId, state, loved, after)
            override suspend fun book(friendId: String, bookId: String) = FriendsApi.book(friendId, bookId)
            override suspend fun audio(friendId: String, bookId: String) = FriendsApi.audio(friendId, bookId)
            override suspend fun addBook(friendId: String, bookId: String, status: CopiedStatus, format: BookFormat) {
                FriendsApi.addBook(friendId, bookId, status, format)
            }
            override suspend fun offer(friendId: String, bookId: String) = AwaitedApi.offer(friendId, bookId)
            override suspend fun awaitEdition(friendId: String, bookId: String, format: ReleaseFormat) = AwaitedApi.awaitEdition(friendId, bookId, format)
            override suspend fun stopAwaiting(editionId: String) = AwaitedApi.stop(editionId)
            override suspend fun invite() = FriendsApi.invite()
            override suspend fun accept(code: String) = FriendsApi.accept(code)
            override suspend fun remove(userId: String) {
                FriendsApi.remove(userId)
            }
            override suspend fun wish(friendId: String, bookId: String, format: ReleaseFormat) = WishlistApi.wish(friendId, bookId, format).id
            override suspend fun removeWish(wishId: String) {
                WishlistApi.remove(wishId)
            }
            override suspend fun friendsShelf(friendIds: List<String>) = FriendsApi.friendsShelf(friendIds)
            override suspend fun statistics(friendId: String) = FriendsApi.statistics(friendId)
            override suspend fun opinions(friendId: String, bookId: String) = BookApi.friendBookOpinions(friendId, bookId)
        }
    }
}
