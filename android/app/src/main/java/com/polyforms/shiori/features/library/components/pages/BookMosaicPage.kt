package com.polyforms.shiori.features.library.components.pages

import com.polyforms.shiori.shared.platform.pageEndRoom
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.polyforms.shiori.features.library.BookShelf
import com.polyforms.shiori.features.library.shelfLabel
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ListSection
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.book.BookContextMenuBox
import com.polyforms.shiori.shared.book.FriendBookContextMenuBox
import com.polyforms.shiori.shared.CoverEffect
import com.polyforms.shiori.shared.CoverEffectImage
import com.polyforms.shiori.shared.components.styles.saturation
import com.polyforms.shiori.shared.platform.MenuEntry
import com.polyforms.shiori.shared.platform.ToolbarFilterMenu
import com.polyforms.shiori.shared.book.BookQuickAction
import com.polyforms.shiori.shared.book.PosterLabel
import com.polyforms.shiori.shared.components.atoms.RatingStars
import com.polyforms.shiori.shared.components.molecules.EmptyState
import com.polyforms.shiori.shared.components.molecules.FailureState
import com.polyforms.shiori.shared.components.molecules.FilterPill
import com.polyforms.shiori.shared.components.molecules.FilterPills
import com.polyforms.shiori.shared.components.molecules.LoadMoreRow
import com.polyforms.shiori.shared.components.organisms.BookCover
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.Symbol
import com.polyforms.shiori.shared.platform.LargeTitle
import kotlinx.coroutines.launch
import androidx.compose.ui.tooling.preview.Preview
import com.polyforms.shiori.DebugFixtures
import com.polyforms.shiori.PreviewSurface

sealed interface BookShelfAction {
    data class OpenBook(val book: Book) : BookShelfAction
    data class SelectStatus(val status: ReadingStatus?) : BookShelfAction
    data class SelectFavorite(val favorite: Boolean) : BookShelfAction
    data class SelectFormat(val format: BookFormat?) : BookShelfAction
    data class Menu(val book: Book, val action: BookQuickAction) : BookShelfAction
    data class Reached(val id: String) : BookShelfAction
    data object LoadMore : BookShelfAction
    data object Refresh : BookShelfAction
}

/** A grid page under a large title, pulled to refresh. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ShelfGrid(columns: Int, spacing: Dp, onRefresh: suspend () -> Unit, inset: Dp = 0.dp, content: LazyGridScope.() -> Unit) {
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    PullToRefreshBox(refreshing, onRefresh = {
        refreshing = true
        scope.launch {
            onRefresh()
            refreshing = false
        }
    }, Modifier.fillMaxSize()) {
        LazyVerticalGrid(
            GridCells.Fixed(columns),
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = inset, end = inset, bottom = pageEndRoom()),
            horizontalArrangement = Arrangement.spacedBy(spacing),
            verticalArrangement = Arrangement.spacedBy(spacing),
            content = content,
        )
    }
}

/** A row across the whole grid, drawn edge to edge past the grid's inset. */
fun LazyGridScope.fullWidth(key: Any, inset: Dp = 0.dp, contentType: Any? = null, content: @Composable () -> Unit) =
    item(key = key, span = { GridItemSpan(maxLineSpan) }, contentType = contentType) {
    Box(
        Modifier.layout { measurable, constraints ->
            val extra = (inset * 2).roundToPx()
            val width = constraints.maxWidth + extra
            val placeable = measurable.measure(constraints.copy(minWidth = width, maxWidth = width))
            layout(constraints.maxWidth, placeable.height) { placeable.place(-extra / 2, 0) }
        },
    ) { content() }
}

/**
 * "Livres": every book, five covers to a row, month by month, narrowed from the bar
 * ([MosaicStatusMenu]) to one reading status and to the favourites — then titled "Coups de cœur",
 * under their year, with the share at the menu's foot. Every shelf of the reader's books opens
 * here: the rails' headers, the pile's, the statistics. A friend's "Livres" is this same page over
 * their books, with the friend's long press, which leaves their record alone.
 *
 * [ownedByReader]: on a friend's shelf, whether the reader holds a book already; the long press
 * is then the friend's. Null on the reader's own.
 */
@Composable
fun BookMosaicPage(
    sections: List<ListSection<Book>>,
    formats: List<BookFormat>,
    selectedFormat: BookFormat?,
    selectedStatus: ReadingStatus?,
    isLoading: Boolean,
    errorMessage: String?,
    hasMore: Boolean,
    loadMoreFailed: Boolean,
    ownedByReader: ((Book) -> Boolean)? = null,
    title: String = BookShelf.ALL.title,
    /** Whether the favourites alone are kept; null where the menu offers no such choice, on a friend's shelf. */
    favorite: Boolean? = null,
    onAction: suspend (BookShelfAction) -> Unit,
) {
    val scope = rememberCoroutineScope()
    fun send(action: BookShelfAction) {
        scope.launch { onAction(action) }
    }
    val isShowingDropped = selectedStatus == ReadingStatus.DROPPED
    ShelfGrid(5, 2.dp, { onAction(BookShelfAction.Refresh) }) {
        fullWidth("title", contentType = "title") { LargeTitle(title) }
        if (formats.size > 1) {
            fullWidth("pills", contentType = "pills") {
                Box(Modifier.padding(bottom = 8.dp)) {
                    FilterPills(formats.map { FilterPill(it.name, it.shelfLabel) }, selectedFormat?.name, { id ->
                        send(BookShelfAction.SelectFormat(id?.let { BookFormat.valueOf(it) }))
                    })
                }
            }
        }
        if (isShowingDropped) {
            fullWidth("explanation", contentType = "explanation") {
                Text(
                    L("Les livres arrêtés en cours de route. Ils ne comptent pas comme lus et n'apparaissent nulle part ailleurs dans la bibliothèque."),
                    style = Shiori.type.subheadline,
                    color = Shiori.colors.secondaryLabel,
                    modifier = Modifier.padding(start = 20.dp, end = 20.dp, bottom = 8.dp),
                )
            }
        }
        if (sections.isEmpty()) {
            fullWidth("empty", contentType = "empty") {
                Box(Modifier.fillMaxWidth().padding(top = 60.dp), contentAlignment = Alignment.Center) {
                    when {
                        isLoading -> CircularProgressIndicator()
                        errorMessage != null -> FailureState(L("Bibliothèque indisponible"), errorMessage) { onAction(BookShelfAction.Refresh) }
                        favorite == true -> EmptyState("heart", L("Aucun coup de cœur"), L("Les livres que vous aimez s'afficheront ici."))
                        selectedStatus != null -> EmptyState(selectedStatus.symbol, L("Aucun livre"), L("Aucun livre de la bibliothèque n'a ce statut."))
                    }
                }
            }
        }
        sections.forEach { section ->
            fullWidth("header-${section.id}", contentType = "monthHeader") {
                Text(
                    section.title,
                    style = Shiori.type.subheadline.copy(fontWeight = FontWeight.SemiBold),
                    color = Shiori.colors.label,
                    modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 8.dp),
                )
            }
            items(section.rows, key = { "${section.id}-${it.id}" }, contentType = { "cover" }) { book ->
                LaunchedEffect(book.id) { onAction(BookShelfAction.Reached(book.id)) }
                MosaicCover(book, isShowingDropped, ownedByReader, { send(BookShelfAction.OpenBook(book)) }) { send(BookShelfAction.Menu(book, it)) }
            }
        }
        if (hasMore) {
            fullWidth("more", contentType = "more") {
                Box(Modifier.padding(top = 20.dp)) { LoadMoreRow(loadMoreFailed, L("Chargement de la suite")) { onAction(BookShelfAction.LoadMore) } }
            }
        }
    }
}

/**
 * The status menu over "Livres", in the bar's corner: every book, or one reading status, in the
 * order a book lives through them, then the "Coups de cœur" toggle. A friend's "Livres" carries the
 * statuses alone ([favorite] null). "Partager" is a button of its own beside it.
 */
@Composable
fun MosaicStatusMenu(
    selected: ReadingStatus?,
    favorite: Boolean? = null,
    onFavorite: (Boolean) -> Unit = {},
    onSelect: (ReadingStatus?) -> Unit,
) {
    val favorites = if (favorite == null) {
        emptyList()
    } else {
        listOf(MenuEntry.Divider, MenuEntry.Item(L("Coups de cœur"), "heart.fill", checked = favorite) { onFavorite(!favorite) })
    }
    // The favourites wear the heart beside the status: the title already says "Coups de cœur".
    ToolbarFilterMenu(
        if (favorite == true) "heart.fill" else selected?.symbol ?: "tray.full",
        selected?.shelfTitle ?: L("Tous"),
        listOf(MenuEntry.Item(L("Tous"), "tray.full", checked = selected == null) { onSelect(null) }) +
            listOf(ReadingStatus.READING, ReadingStatus.TO_READ, ReadingStatus.READ, ReadingStatus.DROPPED).map { status ->
                MenuEntry.Item(status.shelfTitle, status.symbol, checked = selected == status) { onSelect(status) }
            } + favorites,
    )
}

/**
 * A cover of the mosaic. A book given up on is drawn in black and white and dimmed, as a poster
 * draws one; its stars stay white.
 */
@Composable
private fun MosaicCover(book: Book, isDimmed: Boolean, ownedByReader: ((Book) -> Boolean)?, onOpen: () -> Unit, onMenu: (BookQuickAction) -> Unit) {
    var width by remember { mutableStateOf(0.dp) }
    val density = LocalDensity.current
    val modifier = Modifier.fillMaxWidth().aspectRatio(2f / 3f).clipToBounds().onSizeChanged { width = with(density) { it.width.toDp() } }
    val content: @Composable () -> Unit = {
        Box(Modifier.fillMaxSize()) {
            Box(Modifier.fillMaxSize().saturation(if (isDimmed) 0f else 1f)) {
                if (width > 0.dp) BookCover(book, width, showsFormatBadge = false, cornerRadius = 0.dp)
            }
            if (isDimmed) Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = PosterLabel.SET_ASIDE_DIMMING.toFloat())))
            MosaicRating(book, Modifier.align(Alignment.BottomCenter))
        }
    }
    if (ownedByReader != null) {
        FriendBookContextMenuBox(book, ownedByReader(book), onOpen, onMenu, modifier, content)
    } else {
        BookContextMenuBox(book, onOpen, onMenu, modifier, content)
    }
}

/**
 * What a cover's foot says in the mosaic: how far a book under way has got, "60%", even one read
 * before and rated; else a white heart for a favourite, else its stars. Nothing on a book not rated
 * yet, nor on one under way whose progress nobody knows: never a "0%" that is not true.
 */
sealed interface LibraryMosaicFoot {
    data class Progress(val label: String) : LibraryMosaicFoot
    data object Favorite : LibraryMosaicFoot
    data class Stars(val rating: Double) : LibraryMosaicFoot

    companion object {
        fun of(book: Book): LibraryMosaicFoot? {
            book.progressUnderWayLabel?.let { return Progress(it) }
            if (book.status == com.polyforms.shiori.shared.ReadingStatus.READING) return null
            if (book.favorite) return Favorite
            return book.shownRating?.let { Stars(it) }
        }
    }
}

/** A cover's foot, in white on a blur of the cover. */
@Composable
private fun MosaicRating(book: Book, modifier: Modifier = Modifier) {
    val foot = LibraryMosaicFoot.of(book) ?: return
    Box(modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        val url = book.coverURL
        if (url != null) {
            CoverEffectImage(
                url,
                CoverEffect.Melt(blur = 12, fadeStart = 0.0, fadeEnd = 0.5, dimming = 0.0),
                Modifier.matchParentSize(),
            )
        } else {
            Box(Modifier.matchParentSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.35f)))))
        }
        Box(Modifier.padding(top = 10.dp, bottom = 4.dp)) {
            when (foot) {
                is LibraryMosaicFoot.Progress -> Text(
                    foot.label,
                    color = Color.White,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"),
                )
                LibraryMosaicFoot.Favorite ->
                    Icon(Symbol("heart.fill"), L("Coup de cœur"), Modifier.size(10.dp), tint = Color.White)
                is LibraryMosaicFoot.Stars ->
                    RatingStars(foot.rating, size = 8.dp, monochrome = true, tint = Color.White)
            }
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun BookMosaicPageLovedPreview() = PreviewSurface {
    BookMosaicPage(
        sections = com.polyforms.shiori.shared.ListSection.byYear(DebugFixtures.reading.map { it.copy(favorite = true) }) { it.shelvedAt },
        formats = emptyList(),
        selectedFormat = null,
        selectedStatus = null,
        isLoading = false,
        errorMessage = null,
        hasMore = false,
        loadMoreFailed = false,
        title = com.polyforms.shiori.features.library.BookShelf.LOVED.title,
        favorite = true,
    ) {}
}
