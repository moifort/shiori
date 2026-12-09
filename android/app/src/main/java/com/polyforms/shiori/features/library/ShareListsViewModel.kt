package com.polyforms.shiori.features.library

import androidx.compose.runtime.mutableStateMapOf
import com.polyforms.shiori.features.wishlist.Wishlist
import com.polyforms.shiori.features.wishlist.WishlistClient
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.FollowedSeries
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.isCancellation
import com.polyforms.shiori.shared.reportError
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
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

/**
 * The three lists of "Partager", each read whole when the sheet first opens — not the page "Livres"
 * has scrolled to — and kept while the page lives, so the sheet opened again reads nothing. What
 * each costs the server: "Coups de cœur" one scan of the library and the saga opinions, as its
 * page; "Lus en 12 mois" the books read, newest first, a page of 200 at a time, stopped at the
 * first one older than a year; "Liste d'envies" the wish list, as its page.
 */
class ShareListsViewModel(private val client: ShareListsClient, private val now: () -> Instant = { Instant.now() }) {
    private val states = mutableStateMapOf<ShareList, ShareListState>()

    fun state(list: ShareList): ShareListState = states[list] ?: ShareListState.Loading

    /** Reads the lists not read yet, or failed, all three at once. */
    suspend fun load() = coroutineScope {
        for (list in ShareList.entries) {
            if (states[list] is ShareListState.Ready) continue
            states[list] = ShareListState.Loading
            launch { read(list) }
        }
    }

    private suspend fun read(list: ShareList) {
        try {
            states[list] = ShareListState.Ready(message(list))
        } catch (error: Exception) {
            if (isCancellation(error)) return
            reportError(error)
            states[list] = ShareListState.Failed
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
