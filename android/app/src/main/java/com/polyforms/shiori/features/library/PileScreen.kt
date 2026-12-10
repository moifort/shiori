package com.polyforms.shiori.features.library

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import com.polyforms.shiori.features.library.components.pages.PileAction
import com.polyforms.shiori.features.library.components.pages.PilePage
import com.polyforms.shiori.features.series.SeriesClient
import com.polyforms.shiori.features.series.SeriesShelfViewModel
import com.polyforms.shiori.features.series.keeps
import com.polyforms.shiori.shared.DataChanges
import com.polyforms.shiori.features.discover.AnnouncedVolumeScreen
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.platform.PushedScrollAwayBar
import com.polyforms.shiori.shared.platform.rememberScrollAwayState
import com.polyforms.shiori.shared.platform.currentNavigator
import kotlinx.coroutines.launch

/** The pile to read, connected. */
@Composable
fun PileScreen(view: ShelvesView = ShelvesView(), client: LibraryClient = LibraryClient.live, seriesClient: SeriesClient = SeriesClient.live) {
    val scope = rememberCoroutineScope()
    val viewModel = remember { PileViewModel(client, scope, view) }
    val series = remember { SeriesShelfViewModel(seriesClient, scope) }
    val navigator = currentNavigator
    fun open(destination: LibraryDestination) = navigator.push { LibraryDestinationScreen(destination, client) }
    val quick = rememberBookQuickActions(client, ::open)

    LaunchedEffect(Unit) { viewModel.loadOnAppear() }
    LaunchedEffect(Unit) { series.loadOnAppear() }
    LaunchedEffect(Unit) {
        DataChanges.notices.collect {
            scope.launch { viewModel.load() }
            scope.launch { series.load() }
        }
    }

    // The view the pile was opened in, its genre pill left to the lists.
    fun openedView(): ShelvesView = if (viewModel.shownGenres.isNotEmpty()) viewModel.view.copy(genre = null) else viewModel.view

    val bar = rememberScrollAwayState()
    Box(Modifier.fillMaxSize().background(Shiori.colors.groupedBackground).nestedScroll(bar.connection)) {
        PilePage(
            viewModel.pile,
            series.upNext.filter { viewModel.view.keeps(it) },
            viewModel.shownGenres,
            viewModel.view.genre,
            viewModel.isLoading,
            viewModel.errorMessage,
        ) { action ->
            when (action) {
                is PileAction.OpenBook -> open(LibraryDestination.BookPage(action.book))
                is PileAction.OpenSeries -> open(LibraryDestination.Series(action.series.seriesId))
                is PileAction.SelectGenre -> viewModel.select(action.genre)
                is PileAction.Menu -> quick(action.book, action.action)
                is PileAction.OpenVolume -> navigator.push { AnnouncedVolumeScreen(action.volume.saga, action.volume.volume) }
                // The genre picked on the pile follows into its lists; a genre page keeps its own.
                is PileAction.OpenBooks -> navigator.push { PileBooksScreen(openedView(), viewModel.view.genre, action.reason, client) }
                PileAction.OpenSeriesShelf -> navigator.push { PileSeriesScreen(openedView(), viewModel.view.genre) }
                PileAction.Refresh -> {
                    scope.launch { series.load() }
                    viewModel.load()
                }
            }
        }
        PushedScrollAwayBar(bar)
    }
}
