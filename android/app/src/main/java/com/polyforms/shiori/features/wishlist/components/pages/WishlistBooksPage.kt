package com.polyforms.shiori.features.wishlist.components.pages

import com.polyforms.shiori.shared.components.styles.Symbol
import androidx.compose.material3.Icon
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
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
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.library.components.pages.fullWidth
import com.polyforms.shiori.features.library.shelfLabel
import com.polyforms.shiori.features.wishlist.WishlistEntry
import com.polyforms.shiori.features.wishlist.WishlistFixtures
import com.polyforms.shiori.features.wishlist.WishlistMonth
import com.polyforms.shiori.features.wishlist.WishlistSource
import com.polyforms.shiori.features.wishlist.cover
import com.polyforms.shiori.features.wishlist.isUnavailable
import com.polyforms.shiori.features.wishlist.WishlistFoot
import com.polyforms.shiori.features.wishlist.mosaicFoot
import com.polyforms.shiori.features.wishlist.source
import com.polyforms.shiori.features.wishlist.sourceCaption
import com.polyforms.shiori.features.wishlist.months
import com.polyforms.shiori.features.wishlist.sources
import com.polyforms.shiori.features.wishlist.wishlistCaption
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.book.PosterLabel
import com.polyforms.shiori.shared.book.WishContextMenuBox
import com.polyforms.shiori.shared.components.molecules.EmptyState
import com.polyforms.shiori.shared.components.molecules.FilterPill
import com.polyforms.shiori.shared.components.molecules.FilterPills
import com.polyforms.shiori.shared.components.organisms.BookCover
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.saturation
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
    data class SelectSource(val source: WishlistSource?) : WishlistBooksAction

    /** "Non disponible", the menu's switch: the editions not to be had yet alone. */
    data class SelectUnavailable(val on: Boolean) : WishlistBooksAction
}

/**
 * The wishlist's "Livres", as the library's: the covers alone, five by row, edge to edge, under
 * the month each came onto the list. Every cover says where it came from at its foot, an edition
 * announced its day instead; one not to be had yet is greyed. The pills narrow it to a genre; the
 * bar's menu ([WishlistBooksFilterMenu]) to a way in and to what is not to be had yet. A saga's own
 * page draws it bare, without either. The screen's bar draws the title.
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
    Box(Modifier.fillMaxSize()) {
        LazyVerticalGrid(
            GridCells.Fixed(5),
            Modifier.fillMaxSize().statusBarsPadding(),
            contentPadding = PaddingValues(top = 60.dp, bottom = pageEndRoom()),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            if (genres.size > 1) {
                fullWidth("pills") {
                    Box(Modifier.padding(bottom = 8.dp)) {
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
                        style = Shiori.type.subheadline.copy(fontWeight = FontWeight.SemiBold),
                        color = Shiori.colors.label,
                        modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 8.dp).semantics { heading() },
                    )
                }
                items(month.entries, key = { "${month.id}-${it.id}" }) { entry ->
                    val state = (entry as? WishlistEntry.OfEdition)?.edition?.wishlistCaption
                    WishContextMenuBox(
                        onOpen = { send(WishlistBooksAction.Open(entry)) },
                        onDrop = { send(WishlistBooksAction.Drop(entry)) },
                        modifier = Modifier.semantics(mergeDescendants = true) {
                            // The grey is read out too: "Indisponible", then what the foot says, then
                            // where it came from, which a genre at the foot leaves unsaid.
                            val parts = listOfNotNull(entry.cover.title, state).toMutableList()
                            val origin = (entry as? WishlistEntry.OfWish)?.wish?.sourceCaption ?: entry.source.caption()
                            for (part in listOf(entry.mosaicFoot.text, origin)) if (part !in parts) parts += part
                            contentDescription = parts.joinToString(", ")
                        },
                    ) { MosaicCell(entry, entry.mosaicFoot) }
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

/** One cover, as the library's mosaic draws it, its way in's word at its foot; an edition not to be had yet in black and white and dimmed, as a volume a series lacks. */
@Composable
private fun MosaicCell(entry: WishlistEntry, foot: WishlistFoot) {
    var width by remember { mutableStateOf(0.dp) }
    val density = LocalDensity.current
    Box(Modifier.fillMaxWidth().aspectRatio(2f / 3f).clipToBounds().onSizeChanged { width = with(density) { it.width.toDp() } }) {
        Box(Modifier.fillMaxSize().saturation(if (entry.isUnavailable) 0f else 1f)) {
            if (width > 0.dp) BookCover(entry.cover, width, showsFormatBadge = false, cornerRadius = 0.dp)
        }
        if (entry.isUnavailable) Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = PosterLabel.SET_ASIDE_DIMMING.toFloat())))
        MosaicFoot(foot, Modifier.align(Alignment.BottomCenter))
    }
}

/**
 * A line at a cover's foot, in white on a darkened fade, as the library's mosaic draws its stars:
 * what the book's way in says of it, or the day an edition comes, after the calendar as in the rails.
 */
@Composable
private fun MosaicFoot(foot: WishlistFoot, modifier: Modifier = Modifier) {
    Row(
        modifier.fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.55f))))
            .padding(start = 2.dp, end = 2.dp, top = 10.dp, bottom = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (foot.isReleaseDay) Icon(Symbol("calendar"), null, Modifier.size(9.dp), tint = Color.White)
        Text(
            foot.text,
            style = Shiori.type.caption2.copy(fontSize = 10.sp, fontWeight = FontWeight.SemiBold, shadow = Shadow(Color.Black.copy(alpha = 0.45f), blurRadius = 4f)),
            color = Color.White,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
        )
    }
}

/**
 * The way in, then what is not to be had yet, as the library's menu puts "Coups de cœur" under the
 * statuses: the genres hold the pills. Only what the list holds is offered; nothing to choose offers
 * no menu. Its button says what narrows the page, "Tout" when nothing does. [unavailable] is the
 * "Non disponible" switch; null offers none, as on a list with nothing to wait for.
 */
@Composable
fun WishlistBooksFilterMenu(
    sources: List<WishlistSource>,
    selectedSource: WishlistSource?,
    unavailable: Boolean?,
    onAction: (WishlistBooksAction) -> Unit,
) {
    if (sources.size <= 1 && unavailable == null) return
    val entries = buildList {
        if (sources.size > 1) {
            add(MenuEntry.Item(L("Toutes"), checked = selectedSource == null) { onAction(WishlistBooksAction.SelectSource(null)) })
            sources.forEach { source ->
                add(MenuEntry.Item(source.label, checked = selectedSource == source) { onAction(WishlistBooksAction.SelectSource(source)) })
            }
        }
        if (unavailable != null) {
            if (isNotEmpty()) add(MenuEntry.Divider)
            add(MenuEntry.Item(L("Non disponible"), "hourglass", checked = unavailable) { onAction(WishlistBooksAction.SelectUnavailable(!unavailable)) })
        }
    }
    val title = listOfNotNull(selectedSource?.label, if (unavailable == true) L("Non disponible") else null).joinToString(" · ").ifEmpty { L("Tout") }
    ToolbarFilterMenu(if (unavailable == true) "hourglass" else "line.3.horizontal.decrease", title, entries)
}

@Preview(showBackground = true)
@Composable
private fun WishlistBooksPagePreview() = PreviewSurface {
    WishlistBooksPage(WishlistFixtures.wishlist.months(), WishlistFixtures.wishlist.genres, null) {}
}

@Preview(showBackground = true)
@Composable
private fun WishlistBooksFilterMenuPreview() = PreviewSurface {
    WishlistBooksFilterMenu(WishlistFixtures.wishlist.sources, null, unavailable = false) {}
}
