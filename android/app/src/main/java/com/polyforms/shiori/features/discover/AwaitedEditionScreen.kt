package com.polyforms.shiori.features.discover

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.polyforms.shiori.features.discover.components.pages.AwaitedEditionAction
import com.polyforms.shiori.features.discover.components.pages.AwaitedEditionPage
import com.polyforms.shiori.features.discover.components.pages.UnownedBookAddition
import com.polyforms.shiori.features.wishlist.Wish
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.components.molecules.TakenState
import com.polyforms.shiori.shared.isCancellation
import com.polyforms.shiori.shared.platform.ShioriAlert
import com.polyforms.shiori.shared.platform.currentNavigator
import com.polyforms.shiori.shared.reportError

/** An awaited edition's page: its description, asked for when it opens, and the saga of the reader's copy. */
class AwaitedEditionViewModel(val edition: AwaitedEdition, private val client: DiscoverClient) {
    private val describer = ReleaseDescriber(edition.release) { client.describe(ReleaseItem.AwaitedEdition(edition.id)) }

    /** The saga of the reader's copy, else the saga the server names on the edition: its row, this edition or the copy ringed in it. */
    val saga = ReleaseSaga(client::sagaVolumes, client::cataloguedSagaVolumes)

    /** The reader's copy, read once for its saga's row. */
    private var copy: Book? = null

    /** The edition as its list drew it, then as the server described it, in the saga of the row. */
    val shown: Book
        get() {
            val book = describer.release.book("awaited-${edition.id}")
            return saga.series?.let { book.copy(series = it) } ?: book
        }

    /** The saga the server names on the edition, which its description may only bring: its row is read again when it changes. */
    val namedSeriesId: String? get() = describer.release.series?.id
    val isDescribing: Boolean get() = describer.isDescribing
    val releaseKey: String get() = describer.release.key

    fun drawCover(url: String) = describer.drawCover(url)

    var added by mutableStateOf(false)
        private set
    var taken by mutableStateOf<TakenState?>(null)
        private set
    var isWished by mutableStateOf(false)
        private set
    var refusals by mutableStateOf(0)
        private set
    private var bookAdded: String? = null
    private var wishId: String? = null

    /** Why adding it or giving it up failed, for the alert; null once read. */
    var actionError by mutableStateOf<String?>(null)

    suspend fun describe() = describer.describe()

    /**
     * The reader's copy, then its saga's row off the catalogue already built; the saga named on the
     * edition when no copy is on the reader's shelf — one awaited from a scan, or at a friend's.
     * Nothing when neither can be read, the page whole without it.
     */
    suspend fun loadSaga() {
        if (copy == null) edition.bookId?.let { bookId -> copy = runCatching { client.book(bookId) }.getOrNull() }
        saga.load(describer.release.book("awaited-${edition.id}"), copy)
    }

    /** No longer awaited, given up from the page itself. Says whether it went; a failure is said in the alert. */
    suspend fun stopAwaiting(): Boolean = try {
        client.stopAwaiting(edition.id)
        true
    } catch (error: Throwable) {
        if (isCancellation(error)) throw error
        actionError = reportError(error)
        false
    }

    /** Onto the pile as shown, or read already. */
    suspend fun add(addition: UnownedBookAddition = UnownedBookAddition.PILE) {
        if (addition == UnownedBookAddition.WISHLIST) return toggleWish()
        try {
            var draft = edition.draft(shown)
            if (addition == UnownedBookAddition.READ) draft = draft.copy(status = ReadingStatus.READ)
            bookAdded = client.addSuggestion(draft)
            val isAudio = edition.format == ReleaseFormat.AUDIOBOOK
            taken = if (addition == UnownedBookAddition.READ) TakenState.Read(isAudio) else TakenState.ToRead(isAudio)
            added = true
        } catch (error: Throwable) {
            if (isCancellation(error)) throw error
            refusals += 1
            actionError = reportError(error)
        }
    }

    /** The capsule pressed again: the edition leaves the shelf. */
    suspend fun undoAdd() {
        try {
            bookAdded?.let { client.deleteBook(it) }
            bookAdded = null
            taken = null
            added = false
        } catch (error: Throwable) {
            if (isCancellation(error)) throw error
            refusals += 1
            actionError = reportError(error)
        }
    }

    /** "Envies": onto the wishlist, or off it again. */
    suspend fun toggleWish() {
        try {
            val id = wishId
            if (id != null) {
                client.removeWish(id)
                wishId = null
                isWished = false
            } else {
                wishId = client.wish(edition.draft(shown), Wish.Origin.DISCOVERY, null)
                isWished = true
            }
        } catch (error: Throwable) {
            if (isCancellation(error)) throw error
            refusals += 1
            actionError = reportError(error)
        }
    }
}

/**
 * An awaited edition, connected: opened from the home page, Actu, the wishlist, an author's page or
 * a book's. Describes it as it opens. Giving it up is the opener's when it holds the list the
 * edition leaves and passes `onStop`; otherwise the screen gives it up itself, and the lists read it
 * again on the notice the call posts.
 */
@Composable
fun AwaitedEditionScreen(
    edition: AwaitedEdition,
    client: DiscoverClient = DiscoverClient.live,
    coverClient: ReleaseCoverClient = ReleaseCoverClient.live,
    onStop: (() -> Unit)? = null,
) {
    val viewModel = remember(edition.id) { AwaitedEditionViewModel(edition, client) }
    val navigator = currentNavigator
    var choosesCover by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { viewModel.describe() }
    LaunchedEffect(viewModel.namedSeriesId) { viewModel.loadSaga() }
    AwaitedEditionPage(
        edition = viewModel.edition,
        shown = viewModel.shown,
        isDescribing = viewModel.isDescribing,
        added = viewModel.added,
        taken = viewModel.taken,
        refusals = viewModel.refusals,
        sagaVolumes = viewModel.saga.volumes,
        sagaCurrentId = viewModel.saga.currentId,
    ) { action ->
        when (action) {
            AwaitedEditionAction.Close -> navigator.pop()
            is AwaitedEditionAction.Add -> viewModel.add(action.addition)
            AwaitedEditionAction.UndoAdd -> viewModel.undoAdd()
            AwaitedEditionAction.StopAwaiting -> if (onStop != null) {
                onStop()
                navigator.pop()
            } else if (viewModel.stopAwaiting()) {
                navigator.pop()
            }
            is AwaitedEditionAction.OpenVolume -> viewModel.saga.open(ReleaseSaga.Destination.Volume(action.book), navigator)
            is AwaitedEditionAction.OpenLacking -> viewModel.saga.open(ReleaseSaga.Destination.Lacking(action.volume), navigator)
            AwaitedEditionAction.OpenSaga -> viewModel.saga.open(viewModel.saga.destination, navigator)
            AwaitedEditionAction.ChooseCover -> choosesCover = true
        }
    }
    if (choosesCover) {
        ReleaseCoverPicker(viewModel.shown, viewModel.releaseKey, onDismiss = { choosesCover = false }, client = coverClient, onChosen = viewModel::drawCover)
    }
    viewModel.actionError?.let { ShioriAlert(L("Action impossible"), it, onDismiss = { viewModel.actionError = null }) }
}
