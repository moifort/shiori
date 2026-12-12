package com.polyforms.shiori.features.library.components.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.DebugFixtures
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.home.components.organisms.SeriesShowCard
import com.polyforms.shiori.features.library.upNextTag
import com.polyforms.shiori.features.series.progress
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.FollowedSeries
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.molecules.EmptyState
import com.polyforms.shiori.shared.components.molecules.FilterPill
import com.polyforms.shiori.shared.components.molecules.FilterPills
import com.polyforms.shiori.shared.platform.pageEndRoom
import kotlinx.coroutines.launch

/** Everything the pile's "Séries" can ask for. */
sealed interface PileSeriesAction {
    data class Open(val series: FollowedSeries) : PileSeriesAction
    data class SelectGenre(val genre: BookGenre?) : PileSeriesAction
}

/**
 * The pile's "Séries": the sagas to continue, a card each, two by row, as the wish list's "Séries"
 * draws them, saying the volume to read next. The pills narrow it to a genre, the bar's menu
 * (`WishlistFormatMenu`) to a format. The screen's bar draws the title. The iOS `PileSeriesPage`.
 */
@Composable
fun PileSeriesPage(
    series: List<FollowedSeries>,
    genres: List<BookGenre>,
    selectedGenre: BookGenre?,
    isLoading: Boolean,
    onAction: suspend (PileSeriesAction) -> Unit,
) {
    val scope = rememberCoroutineScope()
    fun send(action: PileSeriesAction) {
        scope.launch { onAction(action) }
    }
    Box(Modifier.fillMaxSize()) {
        LazyVerticalGrid(
            GridCells.Fixed(2),
            Modifier.fillMaxSize().statusBarsPadding(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 60.dp, bottom = pageEndRoom()),
            horizontalArrangement = Arrangement.spacedBy(13.dp),
            verticalArrangement = Arrangement.spacedBy(13.dp),
        ) {
            if (genres.size > 1) {
                fullWidth("pills", inset = 20.dp, contentType = "pills") {
                    Box(Modifier.padding(bottom = 3.dp)) {
                        FilterPills(genres.map { FilterPill(it.name, it.label) }, selectedGenre?.name, { id ->
                            send(PileSeriesAction.SelectGenre(id?.let { BookGenre.valueOf(it) }))
                        })
                    }
                }
            }
            items(series, key = { it.seriesId }, contentType = { "series" }) { saga ->
                SeriesShowCard(saga.progress, Modifier.height(128.dp), tag = saga.upNextTag, isCompact = true) { send(PileSeriesAction.Open(saga)) }
            }
        }
        if (series.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                if (isLoading) {
                    CircularProgressIndicator()
                } else {
                    EmptyState("square.stack", L("Aucune série"), L("Aucune série à continuer ne correspond à ces filtres."))
                }
            }
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun PileSeriesPagePreview() = PreviewSurface {
    PileSeriesPage(DebugFixtures.followedSeries, emptyList(), null, isLoading = false) {}
}
