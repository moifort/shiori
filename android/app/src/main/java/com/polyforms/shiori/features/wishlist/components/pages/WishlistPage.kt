package com.polyforms.shiori.features.wishlist.components.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.discover.AwaitedEdition
import com.polyforms.shiori.features.home.components.organisms.PosterRow
import com.polyforms.shiori.features.home.components.organisms.PosterRowItem
import com.polyforms.shiori.features.library.components.organisms.LibraryLinkRow
import com.polyforms.shiori.features.library.shelfLabel
import com.polyforms.shiori.features.wishlist.Wish
import com.polyforms.shiori.features.wishlist.Wishlist
import com.polyforms.shiori.features.wishlist.WishlistEntry
import com.polyforms.shiori.features.wishlist.WishlistFixtures
import com.polyforms.shiori.features.wishlist.WishlistSource
import com.polyforms.shiori.features.wishlist.entries
import com.polyforms.shiori.features.wishlist.isUnavailable
import com.polyforms.shiori.features.wishlist.narrowed
import com.polyforms.shiori.features.wishlist.mosaicCaption
import com.polyforms.shiori.features.wishlist.addedAt
import com.polyforms.shiori.features.wishlist.originCaption
import com.polyforms.shiori.features.wishlist.wishlistCaption
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.DateText
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.book.PosterLabel
import com.polyforms.shiori.shared.components.molecules.EmptyState
import com.polyforms.shiori.shared.components.molecules.FailureState
import com.polyforms.shiori.shared.components.molecules.FilterPill
import com.polyforms.shiori.shared.components.molecules.FilterPills
import com.polyforms.shiori.shared.components.molecules.RowHeader
import com.polyforms.shiori.shared.components.molecules.RowHeaderStyle
import com.polyforms.shiori.shared.platform.MenuEntry
import com.polyforms.shiori.shared.platform.ToolbarFilterMenu
import com.polyforms.shiori.shared.platform.pageEndRoom
import java.time.Instant
import kotlinx.coroutines.launch

/** Everything the wishlist's page can ask for. */
sealed interface WishlistAction {
    data class OpenEdition(val edition: AwaitedEdition) : WishlistAction
    data class OpenWish(val wish: Wish) : WishlistAction

    /** "Retirer", from a cover's long press: off the list. */
    data class DropWish(val wish: Wish) : WishlistAction
    data class DropEdition(val edition: AwaitedEdition) : WishlistAction
    data class SelectGenre(val genre: BookGenre?) : WishlistAction
    /** "Livres", narrowed to one way in when a rail's header asked. */
    data class OpenBooks(val source: WishlistSource?) : WishlistAction

    /** "Livres", narrowed to what is not to be had yet: the last rail's header. */
    data object OpenUnavailable : WishlistAction
    data object OpenSeries : WishlistAction
    data object Refresh : WishlistAction
}

/**
 * "Liste d'envies", cut as the pile is: what came on last — an edition awaited coming back up the
 * day the watch sees it announced, dated or out — then a rail per way a book came onto the list:
 * the reader's own shelf, a friend's, the discoveries, the award winners, a followed author's, the
 * scans, the Goodreads import. An edition awaited sits in the rail of the page it was awaited from,
 * under its day; those not to be had yet leave their rail for the last one, "Non disponibles", every
 * way in together, greyed, each saying where it came from. The pills narrow every rail to a genre;
 * a book with none shows under "Tout" alone. A section with nothing in it is not drawn. The screen's bar draws the title.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WishlistPage(
    wishlist: Wishlist,
    genres: List<BookGenre>,
    selectedGenre: BookGenre?,
    isLoading: Boolean,
    errorMessage: String?,
    now: Instant = Instant.now(),
    /** Whether the list holds a saga: the "Séries" row only then. */
    hasSeries: Boolean = true,
    onAction: suspend (WishlistAction) -> Unit,
) {
    val scope = rememberCoroutineScope()
    fun send(action: WishlistAction) {
        scope.launch { onAction(action) }
    }
    var refreshing by remember { mutableStateOf(false) }

    fun wish(wish: Wish, caption: String) =
        PosterRowItem(wish.cover, caption, dropWished = { send(WishlistAction.DropWish(wish)) }, open = { send(WishlistAction.OpenWish(wish)) })
    // An edition not to be had yet is drawn in black and white and dimmed, as a volume a series still lacks.
    fun edition(edition: AwaitedEdition, caption: String) = PosterRowItem(
        edition.cover,
        if (edition.isUnavailable) PosterLabel(caption, dimming = PosterLabel.SET_ASIDE_DIMMING, isGreyed = true) else PosterLabel(caption),
        dropWished = { send(WishlistAction.DropEdition(edition)) },
        open = { send(WishlistAction.OpenEdition(edition)) },
    )
    fun dated(instant: Instant) = DateText.dayMonthShort(DateText.local(instant))
    fun recentItem(entry: WishlistEntry): PosterRowItem = when (entry) {
        is WishlistEntry.OfWish -> wish(entry.wish, entry.addedAt?.let(::dated) ?: "")
        // An edition still to come says where it stands rather than the day it came up; one out is dated as a wish is.
        is WishlistEntry.OfEdition -> edition(entry.edition, entry.edition.wishlistCaption ?: entry.addedAt?.let(::dated) ?: "")
    }
    // Under a cover in a way in's rail: where it came from for a book wished for — the friend, the award, the author, the day it
    // was scanned —, where it stands for an edition awaited not out yet.
    fun sourceItem(entry: WishlistEntry): PosterRowItem = when (entry) {
        is WishlistEntry.OfWish -> wish(
            entry.wish,
            if (entry.wish.origin == Wish.Origin.SCAN || entry.wish.origin == Wish.Origin.GOODREADS) dated(entry.wish.wishedAt) else entry.originCaption,
        )
        is WishlistEntry.OfEdition -> edition(entry.edition, entry.originCaption)
    }
    // One way in's rail: its books and editions to be had, as they came, the latest first.
    fun items(source: WishlistSource): List<PosterRowItem> = wishlist.narrowed(source).entries.filter { !it.isUnavailable }.map(::sourceItem)
    // The last rail: every edition not to be had yet, whatever its way in, greyed, saying where it came from as its foot in "Livres" does.
    fun unavailableItems(): List<PosterRowItem> = wishlist.narrowed(unavailable = true).awaited
        .sortedByDescending { it.addedAt ?: Instant.MIN }
        .map { edition(it, it.mosaicCaption) }

    @Composable
    fun Rail(title: String, items: List<PosterRowItem>, opens: WishlistAction) {
        if (items.isEmpty()) return
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            RowHeader(title, Modifier.padding(horizontal = 20.dp), style = RowHeaderStyle.INLINE) { send(opens) }
            PosterRow(items) {}
        }
    }

    PullToRefreshBox(refreshing, onRefresh = {
        refreshing = true
        scope.launch {
            onAction(WishlistAction.Refresh)
            refreshing = false
        }
    }, Modifier.fillMaxSize()) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).statusBarsPadding().padding(top = 60.dp, bottom = pageEndRoom()),
            verticalArrangement = Arrangement.spacedBy(28.dp),
        ) {
            if (!wishlist.isEmpty || selectedGenre != null) {
                // As the library and a friend's page open their lists.
                Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 0.dp)) {
                    LibraryLinkRow("book.pages", L("Livres")) { send(WishlistAction.OpenBooks(null)) }
                    if (hasSeries) LibraryLinkRow("square.stack", L("Séries")) { send(WishlistAction.OpenSeries) }
                }
            }
            if (genres.isNotEmpty()) {
                FilterPills(genres.map { FilterPill(it.name, it.label) }, selectedGenre?.name, { id -> send(WishlistAction.SelectGenre(id?.let { BookGenre.valueOf(it) })) })
            }
            // Each header opens "Livres", the latest added first: the whole list from the newest rail, else its own way in.
            Rail(L("Récemment ajoutés"), wishlist.recentlyAdded(now).map(::recentItem), opens = WishlistAction.OpenBooks(null))
            Rail(L("Autres éditions de vos livres"), items(WishlistSource.LIBRARY), opens = WishlistAction.OpenBooks(WishlistSource.LIBRARY))
            Rail(L("Conseillés par vos amis"), items(WishlistSource.FRIEND), opens = WishlistAction.OpenBooks(WishlistSource.FRIEND))
            Rail(L("Découvertes"), items(WishlistSource.DISCOVERY), opens = WishlistAction.OpenBooks(WishlistSource.DISCOVERY))
            Rail(L("Primés"), items(WishlistSource.AWARD), opens = WishlistAction.OpenBooks(WishlistSource.AWARD))
            Rail(L("De vos auteurs"), items(WishlistSource.AUTHOR), opens = WishlistAction.OpenBooks(WishlistSource.AUTHOR))
            Rail(L("Scannés"), items(WishlistSource.SCAN), opens = WishlistAction.OpenBooks(WishlistSource.SCAN))
            Rail(L("Importés de Goodreads"), items(WishlistSource.GOODREADS), opens = WishlistAction.OpenBooks(WishlistSource.GOODREADS))
            Rail(L("Non disponibles"), unavailableItems(), opens = WishlistAction.OpenUnavailable)
        }
        if (wishlist.isEmpty) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                when {
                    isLoading -> CircularProgressIndicator()
                    errorMessage != null -> FailureState(L("Liste d'envies indisponible"), errorMessage) { onAction(WishlistAction.Refresh) }
                    else -> EmptyState("bookmark", L("Aucune envie"), L("Ajoutez-y un livre depuis Découvrir ou chez un ami, ou guettez sa traduction."))
                }
            }
        }
    }
}

/** The format, in the bar: the genres hold the pills, as on the wishlist's "Séries". Only when the list holds more than one. */
@Composable
fun WishlistFormatMenu(formats: List<BookFormat>, selected: BookFormat?, onSelect: (BookFormat?) -> Unit) {
    if (formats.size <= 1) return
    ToolbarFilterMenu(
        "line.3.horizontal.decrease",
        selected?.shelfLabel ?: L("Tout"),
        listOf(MenuEntry.Item(L("Tout"), null, checked = selected == null) { onSelect(null) }) +
            formats.map { format -> MenuEntry.Item(format.shelfLabel, null, checked = selected == format) { onSelect(format) } },
    )
}

@Preview(showBackground = true)
@Composable
private fun WishlistPagePreview() = PreviewSurface {
    WishlistPage(
        wishlist = WishlistFixtures.wishlist,
        genres = WishlistFixtures.wishlist.genres,
        selectedGenre = null,
        isLoading = false,
        errorMessage = null,
    ) {}
}

@Preview(showBackground = true)
@Composable
private fun WishlistFormatMenuPreview() = PreviewSurface {
    WishlistFormatMenu(listOf(BookFormat.BOOK, BookFormat.AUDIOBOOK), null) {}
}
