package com.polyforms.shiori.features.friends.components.organisms

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.discover.ReleaseFormat
import com.polyforms.shiori.features.friends.CopiedStatus
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.components.molecules.AddMenuButton
import com.polyforms.shiori.shared.components.molecules.AddMenuSize
import com.polyforms.shiori.shared.components.molecules.EditionWatch
import com.polyforms.shiori.shared.components.molecules.OwnedCapsule
import com.polyforms.shiori.shared.components.molecules.TakenState
import com.polyforms.shiori.shared.components.organisms.AddMenuRow
import com.polyforms.shiori.shared.components.organisms.AddMenuSection
import com.polyforms.shiori.shared.components.organisms.addMenuEntries
import com.polyforms.shiori.shared.components.organisms.bookFormat
import com.polyforms.shiori.shared.platform.MenuEntry

/**
 * The first button of a friend's book hero, where the reader's own book has its next step: "+
 * Ajouter", in a section per format, onto the pile, or among the books read, or onto the wish
 * list — a reader who never listens takes a friend's recording as a book, and a printed book is
 * offered heard once Audible confirms it sells it. Its edition in the app's language may be awaited
 * from here too, one action at a time. Once the reader holds the book it says so, "✓ Ajouté" on
 * glass, and still opens what is left to await.
 */
@Composable
fun FriendBookAddMenu(
    formats: List<BookFormat>,
    owned: Boolean,
    awaitable: List<ReleaseFormat>,
    onAdd: (CopiedStatus, BookFormat) -> Unit,
    onAwait: (ReleaseFormat) -> Unit,
    modifier: Modifier = Modifier,
    wished: Boolean = false,
    onWish: (ReleaseFormat) -> Unit = {},
    /** What may be awaited and what is: an edition awaited is the action the "+ Ajouter" says. */
    watch: EditionWatch? = null,
    /** The capsule of an edition awaited pressed: it is given up. */
    onStopAwaiting: (ReleaseFormat) -> Unit = {},
) {
    if (owned) {
        // "✓ Ajouté" on glass, which still opens the editions left to await, and takes no tap once none is.
        OwnedCapsule(modifier, AddMenuSize.PAGE, if (awaitable.isEmpty()) emptyList() else bookAddMenu(formats, true, awaitable, wished, onAdd, onWish, onAwait))
        return
    }
    val done: TakenState? = when {
        wished -> TakenState.Wished
        else -> watch?.offered?.firstOrNull { it in watch.awaited }?.let { TakenState.Awaited(it) }
    }
    AddMenuButton(
        bookAddMenu(formats, false, awaitable, wished, onAdd, onWish, onAwait),
        modifier,
        size = AddMenuSize.PAGE,
        done = done,
        isDisabled = formats.isEmpty() && awaitable.isEmpty(),
        onUndo = {
            when (done) {
                TakenState.Wished -> onWish(ReleaseFormat.BOOK)
                is TakenState.Awaited -> onStopAwaiting(done.format)
                else -> Unit
            }
        },
    )
}

/**
 * What a book the reader does not hold may become, a section per format — « Livre », then « Livre
 * audio » — as every "+ Ajouter" draws it (`addMenuEntries`): onto the pile or among the books read,
 * onto the wish list, its edition awaited. A book the reader holds keeps only the editions to await,
 * with no sections, each saying its format. The friend's book hero, a recommendation and
 * Actualités' large cards open these same items. [wishable] are the formats it may be wished for
 * in; by default those it may be taken in, empty where the wish list is a button of its own.
 */
fun bookAddMenu(
    formats: List<BookFormat>,
    owned: Boolean,
    awaitable: List<ReleaseFormat>,
    wished: Boolean,
    onAdd: (CopiedStatus, BookFormat) -> Unit,
    onWish: (ReleaseFormat) -> Unit,
    onAwait: (ReleaseFormat) -> Unit,
    wishable: List<ReleaseFormat>? = null,
): List<MenuEntry> {
    if (owned) return awaitable.map { format -> MenuEntry.Item(format.awaitLabel, "binoculars") { onAwait(format) } }
    val sections = AddMenuSection.of(
        taken = formats,
        wishable = wishable ?: formats.map { if (it == BookFormat.AUDIOBOOK) ReleaseFormat.AUDIOBOOK else ReleaseFormat.BOOK },
        awaitable = awaitable,
        takesEveryFormat = formats.isNotEmpty(),
    )
    return addMenuEntries(sections, wished = if (wished) ReleaseFormat.entries.toSet() else emptySet()) { row, section ->
        val taken = section.taken ?: section.format.bookFormat
        when (row) {
            AddMenuRow.TAKE -> onAdd(CopiedStatus.TO_READ, taken)
            AddMenuRow.READ, AddMenuRow.READING -> onAdd(CopiedStatus.READ, taken)
            AddMenuRow.WISH -> onWish(section.format)
            AddMenuRow.AWAIT -> onAwait(section.format)
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun FriendBookAddMenuPreview() = PreviewSurface(dark = true) {
    Column(Modifier.background(Color.Black).padding(20.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
        FriendBookAddMenu(listOf(BookFormat.BOOK, BookFormat.AUDIOBOOK), owned = false, awaitable = listOf(ReleaseFormat.AUDIOBOOK), onAdd = { _, _ -> }, onAwait = {})
        FriendBookAddMenu(listOf(BookFormat.BOOK), owned = false, awaitable = emptyList(), onAdd = { _, _ -> }, onAwait = {}, wished = true)
        FriendBookAddMenu(listOf(BookFormat.BOOK), owned = true, awaitable = emptyList(), onAdd = { _, _ -> }, onAwait = {})
    }
}
