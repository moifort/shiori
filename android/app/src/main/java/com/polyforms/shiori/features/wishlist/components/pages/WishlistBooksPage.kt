package com.polyforms.shiori.features.wishlist.components.pages

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.library.components.pages.fullWidth
import com.polyforms.shiori.features.library.shelfLabel
import com.polyforms.shiori.features.wishlist.WishlistEntry
import com.polyforms.shiori.features.wishlist.WishlistFixtures
import com.polyforms.shiori.features.wishlist.WishlistMonth
import com.polyforms.shiori.features.wishlist.WishlistSource
import com.polyforms.shiori.features.wishlist.cover
import com.polyforms.shiori.features.wishlist.months
import com.polyforms.shiori.features.wishlist.originCaption
import com.polyforms.shiori.features.wishlist.sources
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.book.PosterCover
import com.polyforms.shiori.shared.book.WishContextMenuBox
import com.polyforms.shiori.shared.components.molecules.EmptyState
import com.polyforms.shiori.shared.components.molecules.FilterPill
import com.polyforms.shiori.shared.components.molecules.FilterPills
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.platform.MenuEntry
import com.polyforms.shiori.shared.platform.ToolbarFilterMenu
import com.polyforms.shiori.shared.platform.pageEndRoom
import kotlinx.coroutines.launch

/** Everything the wishlist's "Livres" page can ask for. */
sealed interface WishlistBooksAction {
    data class Open(val entry: WishlistEntry) : WishlistBooksAction

    /** "Retirer", from a cover's long press. */
    data class Drop(val entry: WishlistEntry) : WishlistBooksAction
    data class SelectGenre(val genre: BookGenre?) : WishlistBooksAction
    data class SelectFormat(val format: BookFormat?) : WishlistBooksAction
    data class SelectSource(val source: WishlistSource?) : WishlistBooksAction
}

/**
 * The wishlist's "Livres": every cover, three by row, cut by the month it was added, each saying
 * under it where it came from. The pills narrow it to a genre; the bar's menu
 * ([WishlistBooksFilterMenu]) to a format and to a way in. A saga's own page draws it bare,
 * without either. The screen's bar draws the title.
 */
@Composable
fun WishlistBooksPage(
    months: List<WishlistMonth>,
    genres: List<BookGenre>,
    selectedGenre: BookGenre?,
    onAction: suspend (WishlistBooksAction) -> Unit,
) {
    val scope = rememberCoroutineScope()
    fun send(action: WishlistBooksAction) {
        scope.launch { onAction(action) }
    }
    val spacing = 13.dp
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val coverWidth = maxOf(60.dp, (maxWidth - 40.dp - spacing * 2) / 3)
        LazyVerticalGrid(
            GridCells.Fixed(3),
            Modifier.fillMaxSize().statusBarsPadding(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 60.dp, bottom = pageEndRoom()),
            horizontalArrangement = Arrangement.spacedBy(spacing),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (genres.isNotEmpty()) {
                fullWidth("pills", inset = 20.dp) {
                    Box(Modifier.padding(bottom = 6.dp)) {
                        FilterPills(genres.map { FilterPill(it.name, it.label) }, selectedGenre?.name, { id ->
                            send(WishlistBooksAction.SelectGenre(id?.let { BookGenre.valueOf(it) }))
                        })
                    }
                }
            }
            months.forEach { month ->
                item(key = "month-${month.id}", span = { GridItemSpan(maxLineSpan) }) {
                    Text(
                        month.title,
                        style = Shiori.type.title3.copy(fontWeight = FontWeight.Bold),
                        color = Shiori.colors.label,
                        modifier = Modifier.padding(top = 18.dp).semantics { heading() },
                    )
                }
                items(month.entries, key = { "${month.id}-${it.id}" }) { entry ->
                    WishContextMenuBox(
                        onOpen = { send(WishlistBooksAction.Open(entry)) },
                        onDrop = { send(WishlistBooksAction.Drop(entry)) },
                        modifier = Modifier.semantics(mergeDescendants = true) { contentDescription = "${entry.cover.title}, ${entry.originCaption}" },
                    ) {
                        PosterCover(entry.cover, entry.originCaption, width = coverWidth)
                    }
                }
            }
        }
        if (months.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                EmptyState("bookmark", L("Aucune envie"), L("Aucun livre ne correspond à ces filtres."))
            }
        }
    }
}

/**
 * The format, then the way in: the genres hold the pills. Only what the list holds is offered;
 * nothing to choose offers no menu. Its button says what narrows the page, "Tout" when nothing does.
 */
@Composable
fun WishlistBooksFilterMenu(
    formats: List<BookFormat>,
    selectedFormat: BookFormat?,
    sources: List<WishlistSource>,
    selectedSource: WishlistSource?,
    onAction: (WishlistBooksAction) -> Unit,
) {
    if (formats.size <= 1 && sources.size <= 1) return
    val entries = buildList {
        if (formats.size > 1) {
            add(MenuEntry.Item(L("Tout"), checked = selectedFormat == null) { onAction(WishlistBooksAction.SelectFormat(null)) })
            formats.forEach { format ->
                add(MenuEntry.Item(format.shelfLabel, checked = selectedFormat == format) { onAction(WishlistBooksAction.SelectFormat(format)) })
            }
        }
        if (sources.size > 1) {
            if (isNotEmpty()) add(MenuEntry.Divider)
            add(MenuEntry.Item(L("Toutes"), checked = selectedSource == null) { onAction(WishlistBooksAction.SelectSource(null)) })
            sources.forEach { source ->
                add(MenuEntry.Item(source.label, checked = selectedSource == source) { onAction(WishlistBooksAction.SelectSource(source)) })
            }
        }
    }
    val title = listOfNotNull(selectedFormat?.shelfLabel, selectedSource?.label).joinToString(" · ").ifEmpty { L("Tout") }
    ToolbarFilterMenu("line.3.horizontal.decrease", title, entries)
}

@Preview(showBackground = true)
@Composable
private fun WishlistBooksPagePreview() = PreviewSurface {
    WishlistBooksPage(WishlistFixtures.wishlist.months(), WishlistFixtures.wishlist.genres, null) {}
}

@Preview(showBackground = true)
@Composable
private fun WishlistBooksFilterMenuPreview() = PreviewSurface {
    WishlistBooksFilterMenu(listOf(BookFormat.BOOK, BookFormat.AUDIOBOOK), null, WishlistFixtures.wishlist.sources, null) {}
}
