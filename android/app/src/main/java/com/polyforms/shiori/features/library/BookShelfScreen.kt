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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import com.polyforms.shiori.features.library.components.organisms.ShareListsSheet
import com.polyforms.shiori.features.library.components.pages.BookMosaicPage
import com.polyforms.shiori.features.library.components.pages.BookShelfAction
import com.polyforms.shiori.features.library.components.pages.MosaicStatusMenu
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.DataChanges
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.atoms.ToolbarIconButton
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.platform.PushedScrollAwayBar
import com.polyforms.shiori.shared.platform.rememberScrollAwayState
import com.polyforms.shiori.shared.platform.currentNavigator
import com.polyforms.shiori.shared.platform.shareText
import kotlinx.coroutines.launch

/**
 * "Livres", connected: owns its view model, pushes the books it opens, carries out the long press,
 * and opens "Partager". Every shelf of the reader's books opens here, narrowed to its status or its
 * favourites: [shelf] is the one it was opened from, whose status or favourites the menu starts on;
 * [status] overrides its status.
 */
@Composable
fun BookShelfScreen(
    shelf: BookShelf = BookShelf.ALL,
    view: ShelvesView = ShelvesView(),
    status: ReadingStatus? = null,
    formats: List<BookFormat> = emptyList(),
    client: LibraryClient = LibraryClient.live,
    shareClient: ShareListsClient = ShareListsClient.live,
) {
    val scope = rememberCoroutineScope()
    val viewModel = remember { BookShelfViewModel(client, scope, view, status ?: shelf.status, shelf.favorite, formats) }
    val navigator = currentNavigator
    val context = LocalContext.current
    val shareLists = remember { ShareListsViewModel(shareClient) }
    var isChoosingShare by remember { mutableStateOf(false) }
    fun open(destination: LibraryDestination) = navigator.push { LibraryDestinationScreen(destination, client) }
    val quick = rememberBookQuickActions(client, ::open)

    LaunchedEffect(Unit) { viewModel.loadOnAppear() }
    LaunchedEffect(Unit) { DataChanges.notices.collect { viewModel.load(keepingDepth = true) } }

    val handle: suspend (BookShelfAction) -> Unit = { action ->
        when (action) {
            is BookShelfAction.OpenBook -> open(LibraryDestination.BookPage(action.book))
            is BookShelfAction.SelectStatus -> viewModel.select(action.status)
            is BookShelfAction.SelectFavorite -> viewModel.select(action.favorite)
            is BookShelfAction.SelectFormat -> viewModel.select(action.format)
            is BookShelfAction.Menu -> quick(action.book, action.action)
            is BookShelfAction.Reached -> viewModel.prefetchIfNeeded(action.id)
            BookShelfAction.LoadMore -> viewModel.loadMore()
            BookShelfAction.Refresh -> viewModel.load()
            BookShelfAction.Share -> { isChoosingShare = true }
        }
    }

    val bar = rememberScrollAwayState()
    Box(Modifier.fillMaxSize().background(Shiori.colors.groupedBackground).nestedScroll(bar.connection)) {
        BookMosaicPage(
            viewModel.sections,
            viewModel.shownFormats,
            viewModel.query.view.format,
            viewModel.query.status,
            viewModel.isLoading,
            viewModel.errorMessage,
            viewModel.hasMore,
            viewModel.loadMoreFailed,
            title = viewModel.title,
            favorite = viewModel.query.favorite,
            onAction = handle,
        )
        PushedScrollAwayBar(bar) {
            ToolbarIconButton(L("Partager"), "square.and.arrow.up", Modifier.testTag("all-books-share")) { isChoosingShare = true }
            MosaicStatusMenu(
                viewModel.query.status,
                favorite = viewModel.query.favorite,
                onFavorite = { viewModel.select(it) },
            ) { viewModel.select(it) }
        }
    }
    if (isChoosingShare) {
        LaunchedEffect(Unit) { shareLists.load() }
        ShareListsSheet(
            state = shareLists::state,
            onShare = { message ->
                isChoosingShare = false
                context.shareText(message.text)
            },
            onRetry = { scope.launch { shareLists.load() } },
            onDismiss = { isChoosingShare = false },
        )
    }
}
