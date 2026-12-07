package com.polyforms.shiori.features.scan

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import com.polyforms.shiori.features.book.BookApi
import com.polyforms.shiori.shared.AnalyticsEvent
import com.polyforms.shiori.shared.AppScope
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.isCancellation
import com.polyforms.shiori.shared.reportError
import com.polyforms.shiori.shared.track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * The books ticked on a shelf photo, brought in and prepared after the sheet has closed. Each one
 * is added at once from what its spine printed — it lands in the library with its title and a
 * cover or a stand-in — then the AI writes its page: summary, genre, the right cover. The pill over
 * the tab bar counts the books prepared, « Import IA · 8/20 », and dissolves at the end.
 *
 * Owned by the app rather than a screen, so closing the sheet or changing tabs never stops it. A
 * book the AI cannot describe yet (no free search left this month and nothing in the free
 * catalogues) is counted all the same: its page says « Fiche IA à venir » and is described on a
 * later opening. A new shelf while one is running joins the same count.
 */
object AIImport {
    /** Books handed in since the pill appeared. */
    var total by mutableIntStateOf(0)
        private set

    /** Books added and described, or given up on. */
    var prepared by mutableIntStateOf(0)
        private set

    val isRunning: Boolean get() = total > 0 && prepared < total

    /** What the pill reads. */
    val label: String get() = L("Import IA · %lld/%lld", prepared, total)

    /** Three at a time: each add waits on a cover search, each description on a web search; one after the other a shelf would take minutes. */
    private const val PARALLEL = 3
    private val queue = ArrayDeque<DetectedBook>()
    private var workers = 0

    fun start(
        books: List<DetectedBook>,
        add: suspend (DetectedBook) -> Book,
        describe: suspend (String) -> Book = { BookApi.describe(it) },
    ) {
        if (books.isEmpty()) return
        if (!isRunning) {
            total = 0
            prepared = 0
        }
        total += books.size
        queue.addAll(books)
        while (workers < PARALLEL && queue.isNotEmpty()) {
            workers += 1
            AppScope.launch(Dispatchers.Main) { work(add, describe) }
        }
    }

    private suspend fun work(add: suspend (DetectedBook) -> Book, describe: suspend (String) -> Book) {
        while (queue.isNotEmpty()) {
            val book = queue.removeFirst()
            prepare(book, add, describe)
            prepared += 1
        }
        workers -= 1
    }

    /** Added, then described. A book that could not be added is tried once more; one that could not be described keeps its flag for its page to ask again. */
    private suspend fun prepare(book: DetectedBook, add: suspend (DetectedBook) -> Book, describe: suspend (String) -> Book) {
        val added = try {
            add(book)
        } catch (error: Throwable) {
            if (isCancellation(error)) throw error
            try {
                add(book)
            } catch (again: Throwable) {
                if (isCancellation(again)) throw again
                reportError(error)
                return
            }
        }
        track(AnalyticsEvent.BookAdded(AnalyticsEvent.BookSource.SHELF))
        if (!added.awaitingDescription) return
        try {
            describe(added.id)
        } catch (error: Throwable) {
            if (isCancellation(error)) throw error
            reportError(error)
        }
    }
}
