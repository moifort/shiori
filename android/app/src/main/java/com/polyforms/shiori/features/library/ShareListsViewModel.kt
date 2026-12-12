package com.polyforms.shiori.features.library

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.polyforms.shiori.features.wishlist.Wishlist
import com.polyforms.shiori.features.wishlist.WishlistClient
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.FollowedSeries
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.isCancellation
import com.polyforms.shiori.shared.reportError
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime

/** Where the lists a reader shares are read from: the library's pages and the wish list, the same queries their own pages ask. */
interface ShareListsClient {
    suspend fun shelf(query: ShelfQuery, limit: Int, after: String?): LibraryPageResult
    suspend fun lovedSeries(view: ShelvesView): List<FollowedSeries>
    suspend fun wishlist(): Wishlist

    companion object {
        fun of(library: LibraryClient, wishlist: WishlistClient): ShareListsClient = object : ShareListsClient {
            override suspend fun shelf(query: ShelfQuery, limit: Int, after: String?) = library.shelf(query, limit, after)
            override suspend fun lovedSeries(view: ShelvesView) = library.lovedSeries(view)
            override suspend fun wishlist() = wishlist.wishlist()
        }

        val live: ShareListsClient = of(LibraryClient.live, WishlistClient.live)
    }
}

/** What "Partager" tells the reader instead of opening the share sheet. */
sealed interface ShareListNotice {
    /** The list holds nothing to send. */
    data class Empty(val list: ShareList) : ShareListNotice

    /** The list could not be read. */
    data object Failed : ShareListNotice
}

/** A message on its way to the system's share sheet. */
class SharedText(val text: String)

/**
 * The "Partager" menu's lists, read only when the reader picks one — nothing is read when the page
 * opens, and nothing is kept: a list picked again is read again, so it says what the library holds
 * now. What each costs the server: "Idées cadeaux" the wish list, as its page; "Coups de cœur" one
 * scan of the library and the saga opinions, as its page; "Lus ces 12 derniers mois" the books
 * read, newest first, a page of 200 at a time, stopped at the first one older than a year.
 */
class ShareListsViewModel(private val client: ShareListsClient, private val now: () -> Instant = { Instant.now() }) {
    /** The list being read, while the button turns. */
    var reading by mutableStateOf<ShareList?>(null)
        private set

    /** Said in an alert when the list cannot be sent. */
    var notice by mutableStateOf<ShareListNotice?>(null)

    /** The message handed to the system's share sheet. */
    var shared by mutableStateOf<SharedText?>(null)

    /** Reads the list, then hands its message on, or says it is empty. A second pick while one is read is ignored. */
    suspend fun share(list: ShareList) {
        if (reading != null) return
        reading = list
        try {
            val message = message(list)
            if (message.isEmpty) notice = ShareListNotice.Empty(list) else shared = SharedText(message.text)
        } catch (error: Exception) {
            if (isCancellation(error)) throw error
            reportError(error)
            notice = ShareListNotice.Failed
        } finally {
            reading = null
        }
    }

    private suspend fun message(list: ShareList): ShareMessage = when (list) {
        ShareList.LOVED -> coroutineScope {
            val sagas = async { client.lovedSeries(ShelvesView()) }
            val books = pages(ShelfQuery(favorite = true))
            ShareMessage.loved(books, sagas.await())
        }
        ShareList.READ_LAST_YEAR -> {
            val since = ZonedDateTime.ofInstant(now(), ZoneId.systemDefault()).minusYears(1).toInstant()
            ShareMessage.readLastYear(pages(ShelfQuery(status = ReadingStatus.READ), until = since), since)
        }
        ShareList.WISHLIST -> ShareMessage.wishlist(client.wishlist())
    }

    /** Every page of a shelf, newest first, or only down to [until]. */
    private suspend fun pages(query: ShelfQuery, until: Instant? = null): List<Book> {
        val all = mutableListOf<Book>()
        var more = true
        while (more) {
            val page = client.shelf(query, 200, all.lastOrNull()?.id)
            all += page.books
            more = page.hasMore && page.books.isNotEmpty()
            val last = page.books.lastOrNull()?.shelvedAt
            if (until != null && last != null && last < until) more = false
        }
        return all
    }
}
