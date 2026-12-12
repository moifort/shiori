package com.polyforms.shiori.features.wishlist

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import com.polyforms.shiori.features.discover.AwaitedEditionScreen
import com.polyforms.shiori.features.wishlist.components.pages.WishlistBooksAction
import com.polyforms.shiori.features.wishlist.components.pages.WishlistBooksFilterMenu
import com.polyforms.shiori.features.wishlist.components.pages.WishlistBooksPage
import com.polyforms.shiori.features.wishlist.components.pages.WishlistFormatMenu
import com.polyforms.shiori.features.wishlist.components.pages.WishlistSeriesAction
import com.polyforms.shiori.features.wishlist.components.pages.WishlistSeriesPage
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookGenre
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.platform.ScrollAwayBar
import com.polyforms.shiori.shared.platform.currentNavigator
import com.polyforms.shiori.shared.platform.rememberScrollAwayState

/**
 * The wishlist's "Livres", connected: the list the wishlist screen loaded, narrowed here by genre,
 * way in and what is not to be had yet; a cover opens its page. Given a saga, it shows that saga's books alone,
 * without filters.
 */
@Composable
fun WishlistBooksScreen(
    viewModel: WishlistViewModel,
    series: String? = null,
    /**
     * A rail's header opens it narrowed to that rail's way in, and to the genre the list's pills hold.
     */
    initialSource: WishlistSource? = null,
    initialGenre: BookGenre? = null,
) {
    val navigator = currentNavigator
    val bar = rememberScrollAwayState()
    var genre by remember { mutableStateOf(if (series == null) initialGenre else null) }
    var source by remember { mutableStateOf(initialSource) }
    var unavailable by remember { mutableStateOf(false) }
    val base = series?.let { viewModel.wishlist.narrowed(series = it) } ?: viewModel.wishlist
    // What the menu leaves, before the genre.
    fun filtered(): Wishlist = base.narrowed(source).narrowed(unavailable = unavailable)
    // The pills: the genres left once the menu's filters are picked.
    fun genres(): List<BookGenre> {
        if (series != null) return emptyList()
        val genres = filtered().genres
        return if (genres.size > 1) genres else emptyList()
    }
    // A genre the new filters leave no book in lets go, as the list's does.
    fun dropGenreLeftOut() {
        genre?.let { if (it !in genres()) genre = null }
    }
    val onAction: suspend (WishlistBooksAction) -> Unit = { action ->
        when (action) {
            is WishlistBooksAction.Open -> when (val entry = action.entry) {
                is WishlistEntry.OfWish -> navigator.push { WishScreen(entry.wish) }
                is WishlistEntry.OfEdition -> navigator.push { AwaitedEditionScreen(entry.edition) }
            }
            is WishlistBooksAction.Drop -> when (val entry = action.entry) {
                is WishlistEntry.OfWish -> viewModel.remove(entry.wish)
                is WishlistEntry.OfEdition -> viewModel.stopAwaiting(entry.edition)
            }
            is WishlistBooksAction.SelectGenre -> genre = action.genre
            is WishlistBooksAction.SelectSource -> {
                source = action.source
                dropGenreLeftOut()
            }
            is WishlistBooksAction.SelectUnavailable -> {
                unavailable = action.on
                dropGenreLeftOut()
            }
        }
    }
    // Offered while there is something to wait for, or it is on.
    val unavailableSwitch = if (series == null && (unavailable || base.awaited.any { it.isUnavailable })) unavailable else null
    Box(Modifier.fillMaxSize().background(Shiori.colors.groupedBackground).nestedScroll(bar.connection)) {
        WishlistBooksPage(filtered().narrowed(null, genre).months(), genres(), genre, onAction)
        ScrollAwayBar(
            series ?: L("Livres"),
            bar,
            showsAccount = false,
            onBack = { navigator.pop() },
            pinned = {
                if (series == null) {
                    // "Partager" beside the filter; a saga's page offers none.
                    com.polyforms.shiori.features.library.ShareListsButton()
                    WishlistBooksFilterMenu(base.sources, source, unavailableSwitch) { action ->
                        when (action) {
                            is WishlistBooksAction.SelectSource -> {
                                source = action.source
                                dropGenreLeftOut()
                            }
                            is WishlistBooksAction.SelectUnavailable -> {
                                unavailable = action.on
                                dropGenreLeftOut()
                            }
                            else -> Unit
                        }
                    }
                }
            },
        )
    }
}

/** The wishlist's "Séries", connected: a saga opens its books. */
@Composable
fun WishlistSeriesScreen(
    viewModel: WishlistViewModel,
    /** Opened from the list, narrowed to the genre its pills hold. */
    initialGenre: BookGenre? = null,
) {
    val navigator = currentNavigator
    val bar = rememberScrollAwayState()
    var genre by remember { mutableStateOf(initialGenre) }
    var format by remember { mutableStateOf<BookFormat?>(null) }
    fun genres(): List<BookGenre> {
        val genres = viewModel.wishlist.narrowed(format, null).genres
        return if (genres.size > 1) genres else emptyList()
    }
    Box(Modifier.fillMaxSize().background(Shiori.colors.groupedBackground).nestedScroll(bar.connection)) {
        WishlistSeriesPage(viewModel.wishlist.narrowed(format, genre).series, genres(), genre) { action ->
            when (action) {
                is WishlistSeriesAction.Open -> navigator.push { WishlistBooksScreen(viewModel, series = action.series.name) }
                is WishlistSeriesAction.SelectGenre -> genre = action.genre
            }
        }
        ScrollAwayBar(
            L("Séries"),
            bar,
            showsAccount = false,
            onBack = { navigator.pop() },
            pinned = {
                WishlistFormatMenu(viewModel.wishlist.formats, format) {
                    format = it
                    genre?.let { picked -> if (picked !in genres()) genre = null }
                }
            },
        )
    }
}
