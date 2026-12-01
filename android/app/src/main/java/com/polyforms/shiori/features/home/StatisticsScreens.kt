package com.polyforms.shiori.features.home

import androidx.compose.ui.graphics.Color
import com.polyforms.shiori.features.home.components.pages.StatisticsAction
import com.polyforms.shiori.features.home.components.pages.StatisticsPage
import com.polyforms.shiori.shared.isCancellation
import com.polyforms.shiori.shared.platform.pageEndRoom
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.features.book.BookScreen
import com.polyforms.shiori.features.home.components.organisms.FormatsCard
import com.polyforms.shiori.features.home.components.organisms.GenreRadar
import com.polyforms.shiori.features.home.components.organisms.GenreRecordsCard
import com.polyforms.shiori.features.home.components.organisms.GenreSignatureCard
import com.polyforms.shiori.features.home.components.organisms.TasteMap
import com.polyforms.shiori.features.home.components.organisms.UnexploredGenresCard
import com.polyforms.shiori.features.library.LibraryRequest
import com.polyforms.shiori.shared.DataChanges
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.molecules.FailureState
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.platform.ScreenBar
import com.polyforms.shiori.shared.platform.currentNavigator
import com.polyforms.shiori.shared.reportError

/**
 * The statistics, from the line of figures under the home screen's hero: the dashboard's figures
 * in full, and the years read, a cover per book, fetched when the page opens. The genres open the
 * genres read, a cover its book, both pushed on the statistics' stack.
 */
@Composable
fun HomeStatisticsScreen(
    dashboard: Dashboard?,
    onShowLibrary: (LibraryRequest) -> Unit,
    readingYears: suspend () -> List<ReadingYear>,
    genreInsights: suspend () -> GenreInsights,
) {
    val navigator = currentNavigator
    // Null while they are fetched; a failure leaves the page without them rather than without its figures.
    var years by remember { mutableStateOf<List<ReadingYear>?>(null) }
    suspend fun loadYears() {
        try {
            years = readingYears()
        } catch (error: Exception) {
            if (isCancellation(error)) throw error
            reportError(error)
            if (years == null) years = emptyList()
        }
    }
    LaunchedEffect(Unit) { loadYears() }
    LaunchedEffect(Unit) { DataChanges.notices.collect { loadYears() } }
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        if (dashboard != null) {
            StatisticsPage(dashboard, years) { action ->
                when (action) {
                    is StatisticsAction.ShowLibrary -> onShowLibrary(action.request)
                    StatisticsAction.OpenGenres -> navigator.push { GenreInsightsScreen(genreInsights) }
                    is StatisticsAction.OpenBook -> navigator.push { BookScreen(action.book.id) }
                }
            }
        } else {
            CircularProgressIndicator(Modifier.align(Alignment.Center))
        }
        // Said by the hero's own label: the bar holds the back button alone.
        ScreenBar(title = "")
    }
}

/** What the reader's genres say of them. */
@Composable
fun GenreInsightsPage(insights: GenreInsights) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).statusBarsPadding().padding(top = 56.dp, bottom = pageEndRoom()).padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        GenreRadar(insights.shares)
        GenreSignatureCard(insights.readCount, insights.shares)
        if (insights.formats.isNotEmpty()) FormatsCard(insights.formats)
        val average = insights.averageRating
        if (insights.tastes.size >= 3 && average != null) TasteMap(insights.tastes, average, insights.gem)
        if (insights.longest != null || insights.fastest != null || insights.mostDropped != null) {
            GenreRecordsCard(insights.longest, insights.fastest, insights.mostDropped)
        }
        if (insights.unexplored.isNotEmpty()) UnexploredGenresCard(insights.unexplored)
    }
}

@Composable
fun GenreInsightsScreen(load: suspend () -> GenreInsights) {
    var insights by remember { mutableStateOf<GenreInsights?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    suspend fun reload() {
        error = null
        try {
            insights = load()
        } catch (failure: Exception) {
            error = reportError(failure)
        }
    }
    LaunchedEffect(Unit) { reload() }
    LaunchedEffect(Unit) { DataChanges.notices.collect { reload() } }
    Box(Modifier.fillMaxSize().background(Shiori.colors.groupedBackground)) {
        val shown = insights
        val failure = error
        when {
            shown != null -> GenreInsightsPage(shown)
            failure != null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { FailureState(L("Genres indisponibles"), failure) { reload() } }
            else -> CircularProgressIndicator(Modifier.align(Alignment.Center))
        }
        ScreenBar(title = L("Genres lus"))
    }
}
