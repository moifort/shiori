package com.polyforms.shiori.features.library

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import com.polyforms.shiori.features.library.components.pages.PileBooksAction
import com.polyforms.shiori.features.library.components.pages.PileBooksPage
import com.polyforms.shiori.features.library.components.pages.PileReasonMenu
import com.polyforms.shiori.features.library.components.pages.PileSeriesAction
import com.polyforms.shiori.features.library.components.pages.PileSeriesPage
import com.polyforms.shiori.features.series.SeriesClient
import com.polyforms.shiori.features.series.SeriesScreen
import com.polyforms.shiori.features.series.SeriesShelfViewModel
import com.polyforms.shiori.features.series.heldFormat
import com.polyforms.shiori.features.series.isSetAside
import com.polyforms.shiori.features.series.upNext
import com.polyforms.shiori.features.wishlist.components.pages.WishlistFormatMenu
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.DataChanges
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.isCancellation
import com.polyforms.shiori.shared.platform.ScrollAwayBar
import com.polyforms.shiori.shared.platform.currentNavigator
import com.polyforms.shiori.shared.platform.rememberScrollAwayState
import com.polyforms.shiori.shared.reportError
import kotlinx.coroutines.launch

/**
 * The pile's "Livres", connected: the whole pile in one request, narrowed in the app to a genre and
 * a reason, as the wish list's "Livres" is. Opened from the pile, narrowed to the genre its pills
 * hold and, from a rail's chevron, to that rail's reason. A genre page's genre is not the pills' to
 * change. The iOS `PileBooksScreen`.
 */
@Composable
fun PileBooksScreen(view: ShelvesView, initialGenre: BookGenre? = null, initialReason: PileSectionKind? = null, client: LibraryClient = LibraryClient.live) {
    val scope = rememberCoroutineScope()
    val navigator = currentNavigator
    val bar = rememberScrollAwayState()
    var entries by remember { mutableStateOf<List<PileShelfEntry>>(emptyList()) }
    var isLoading by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var genre by remember { mutableStateOf(if (view.genre == null) initialGenre else null) }
    var reason by remember { mutableStateOf(initialReason) }
    fun open(destination: LibraryDestination) = navigator.push { LibraryDestinationScreen(destination, client) }
    val quick = rememberBookQuickActions(client, ::open)

    suspend fun load() {
        isLoading = true
        try {
            entries = client.wholePile(view).shelfEntries
            errorMessage = null
        } catch (error: Exception) {
            if (!isCancellation(error)) errorMessage = reportError(error)
        } finally {
            isLoading = false
        }
    }
    LaunchedEffect(Unit) { if (entries.isEmpty()) load() }
    LaunchedEffect(Unit) { DataChanges.notices.collect { scope.launch { load() } } }

    // The pills: the genres left once the reason is picked; none on a genre page.
    fun genres(): List<BookGenre> {
        if (view.genre != null) return emptyList()
        val genres = entries.narrowed(reason, null).genres
        return if (genres.size > 1) genres else emptyList()
    }
    fun selectReason(picked: PileSectionKind?) {
        reason = picked
        // A genre the reason leaves no book in lets go.
        genre?.let { if (it !in genres()) genre = null }
    }

    Box(Modifier.fillMaxSize().background(Shiori.colors.groupedBackground).nestedScroll(bar.connection)) {
        PileBooksPage(entries.narrowed(reason, genre).months(), genres(), genre, isLoading, errorMessage) { action ->
            when (action) {
                is PileBooksAction.OpenBook -> open(LibraryDestination.BookPage(action.book))
                is PileBooksAction.Menu -> quick(action.book, action.action)
                is PileBooksAction.SelectGenre -> genre = action.genre
                is PileBooksAction.SelectReason -> selectReason(action.reason)
                PileBooksAction.Refresh -> load()
            }
        }
        ScrollAwayBar(
            BookShelf.ALL.title,
            bar,
            showsAccount = false,
            onBack = { navigator.pop() },
            pinned = {
                // "Partager" beside the filter, as the library's "Livres".
                ShareListsButton()
                PileReasonMenu(entries.narrowed(null, genre).reasons, reason, ::selectReason)
            },
        )
    }
}

/**
 * The pile's "Séries", connected: the series screen's own model, its sagas to continue narrowed in
 * the app to a genre and a format. The iOS `PileSeriesScreen`.
 */
@Composable
fun PileSeriesScreen(view: ShelvesView = ShelvesView(), initialGenre: BookGenre? = null, client: SeriesClient = SeriesClient.live) {
    val scope = rememberCoroutineScope()
    val navigator = currentNavigator
    val bar = rememberScrollAwayState()
    val viewModel = remember { SeriesShelfViewModel(client, scope) }
    var genre by remember { mutableStateOf(view.genre ?: initialGenre) }
    var format by remember { mutableStateOf(view.format) }
    LaunchedEffect(Unit) { viewModel.loadOnAppear() }
    LaunchedEffect(Unit) { DataChanges.notices.collect { scope.launch { viewModel.load() } } }

    // The sagas being read with a volume to read next, "Séries à continuer".
    val toContinue = viewModel.series.filter { !it.isSetAside }.upNext.map { it.first }
    val formats = toContinue.map { it.heldFormat }.toSet().let { held -> BookFormat.entries.filter { it in held } }
    fun genres(): List<BookGenre> {
        val held = toContinue.filter { format == null || it.heldFormat == format }.mapNotNull { it.genre }.toSet()
        return BookGenre.alphabetical.filter { it in held }
    }

    Box(Modifier.fillMaxSize().background(Shiori.colors.groupedBackground).nestedScroll(bar.connection)) {
        PileSeriesPage(
            toContinue.filter { (format == null || it.heldFormat == format) && (genre == null || it.genre == genre) },
            genres(),
            genre,
            viewModel.isLoading,
        ) { action ->
            when (action) {
                is PileSeriesAction.Open -> navigator.push { SeriesScreen(action.series.seriesId) }
                is PileSeriesAction.SelectGenre -> genre = action.genre
            }
        }
        ScrollAwayBar(
            L("Séries"),
            bar,
            showsAccount = false,
            onBack = { navigator.pop() },
            pinned = {
                WishlistFormatMenu(formats, format) {
                    format = it
                    genre?.let { picked -> if (picked !in genres()) genre = null }
                }
            },
        )
    }
}
