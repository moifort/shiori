package com.polyforms.shiori.features.library.components.pages

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.polyforms.shiori.DebugFixtures
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.library.PileSectionKind
import com.polyforms.shiori.features.library.PileShelfEntry
import com.polyforms.shiori.features.library.PileShelfMonth
import com.polyforms.shiori.features.library.months
import com.polyforms.shiori.features.library.shelfTitle
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.book.BookContextMenuBox
import com.polyforms.shiori.shared.book.BookQuickAction
import com.polyforms.shiori.shared.components.molecules.EmptyState
import com.polyforms.shiori.shared.components.molecules.FailureState
import com.polyforms.shiori.shared.components.molecules.FilterPill
import com.polyforms.shiori.shared.components.molecules.FilterPills
import com.polyforms.shiori.shared.components.organisms.BookCover
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.platform.MenuEntry
import com.polyforms.shiori.shared.platform.ToolbarFilterMenu
import com.polyforms.shiori.shared.platform.pageEndRoom
import kotlinx.coroutines.launch

/** Everything the pile's "Livres" can ask for. */
sealed interface PileBooksAction {
    data class OpenBook(val book: Book) : PileBooksAction
    data class Menu(val book: Book, val action: BookQuickAction) : PileBooksAction
    data class SelectGenre(val genre: BookGenre?) : PileBooksAction

    /** The menu's reason; null is "Toutes". */
    data class SelectReason(val reason: PileSectionKind?) : PileBooksAction
    data object Refresh : PileBooksAction
}

/**
 * The pile's "Livres", as the wish list's: the covers alone, five by row, edge to edge, under the
 * month each was added in. A cover says at its foot where it came from, as a wish does — never a
 * date, which the months already give. The pills narrow it to a genre, the bar's menu
 * ([PileReasonMenu]) to one reason: the pile's sections, "À finir" to "Nouveaux auteurs". The
 * screen's bar draws the title. The iOS `PileBooksPage`.
 */
@Composable
fun PileBooksPage(
    months: List<PileShelfMonth>,
    genres: List<BookGenre>,
    selectedGenre: BookGenre?,
    isLoading: Boolean,
    errorMessage: String?,
    onAction: suspend (PileBooksAction) -> Unit,
) {
    val scope = rememberCoroutineScope()
    fun send(action: PileBooksAction) {
        scope.launch { onAction(action) }
    }
    Box(Modifier.fillMaxSize()) {
        LazyVerticalGrid(
            GridCells.Fixed(5),
            Modifier.fillMaxSize().statusBarsPadding(),
            contentPadding = PaddingValues(top = 60.dp, bottom = pageEndRoom()),
            horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(2.dp),
            verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(2.dp),
        ) {
            if (genres.size > 1) {
                fullWidth("pills", contentType = "pills") {
                    Box(Modifier.padding(bottom = 8.dp)) {
                        FilterPills(genres.map { FilterPill(it.name, it.label) }, selectedGenre?.name, { id ->
                            send(PileBooksAction.SelectGenre(id?.let { BookGenre.valueOf(it) }))
                        })
                    }
                }
            }
            months.forEach { month ->
                item(key = "month-${month.id}", span = { GridItemSpan(maxLineSpan) }, contentType = "monthHeader") {
                    Text(
                        month.title,
                        style = Shiori.type.subheadline.copy(fontWeight = FontWeight.SemiBold),
                        color = Shiori.colors.label,
                        modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 8.dp).semantics { heading() },
                    )
                }
                items(month.entries, key = { "${month.id}-${it.id}" }, contentType = { "cover" }) { entry ->
                    BookContextMenuBox(
                        entry.book,
                        onOpen = { send(PileBooksAction.OpenBook(entry.book)) },
                        onAction = { send(PileBooksAction.Menu(entry.book, it)) },
                        modifier = Modifier.semantics(mergeDescendants = true) {
                            contentDescription = listOf(entry.book.title, entry.footCaption).filter { it.isNotEmpty() }.joinToString(", ")
                        },
                    ) { PileMosaicCell(entry) }
                }
            }
        }
        if (months.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                when {
                    errorMessage != null && !isLoading -> FailureState(L("Pile indisponible"), errorMessage) { onAction(PileBooksAction.Refresh) }
                    isLoading -> CircularProgressIndicator()
                    else -> EmptyState("books.vertical", L("Aucun livre"), L("Aucun livre ne correspond à ces filtres."))
                }
            }
        }
    }
}

/**
 * The pile's reasons, in the bar, as the wish list's menu offers its ways in: only those the pile
 * holds, none when there is nothing to choose.
 */
@Composable
fun PileReasonMenu(reasons: List<PileSectionKind>, selected: PileSectionKind?, onSelect: (PileSectionKind?) -> Unit) {
    if (reasons.size <= 1 && selected == null) return
    val entries = buildList {
        add(MenuEntry.Header(L("Pourquoi la lire")))
        add(MenuEntry.Item(L("Toutes"), null, checked = selected == null) { onSelect(null) })
        reasons.forEach { kind -> add(MenuEntry.Item(kind.shelfTitle, null, checked = selected == kind) { onSelect(kind) }) }
    }
    ToolbarFilterMenu("line.3.horizontal.decrease", selected?.shelfTitle ?: L("Tout"), entries)
}

/** One cover, as the library's mosaic draws it, where it came from at its foot. */
@Composable
private fun PileMosaicCell(entry: PileShelfEntry) {
    var width by remember { mutableStateOf(0.dp) }
    val density = LocalDensity.current
    Box(Modifier.fillMaxWidth().aspectRatio(2f / 3f).clipToBounds().onSizeChanged { width = with(density) { it.width.toDp() } }) {
        if (width > 0.dp) BookCover(entry.book, width, showsFormatBadge = false, cornerRadius = 0.dp)
        val caption = entry.footCaption
        if (caption.isNotEmpty()) {
            Box(
                Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                    .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.55f)))),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    caption,
                    style = Shiori.type.caption2.copy(fontSize = 10.sp, fontWeight = FontWeight.SemiBold, shadow = Shadow(Color.Black.copy(alpha = 0.45f), blurRadius = 4f)),
                    color = Color.White,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.padding(start = 2.dp, end = 2.dp, top = 10.dp, bottom = 4.dp),
                )
            }
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun PileBooksPagePreview() = PreviewSurface(dark = true) {
    val entries = DebugFixtures.toRead.map { PileShelfEntry(it, listOf(PileSectionKind.RECENTLY_ADDED)) }
    PileBooksPage(entries.months(), emptyList(), null, isLoading = false, errorMessage = null) {}
}
