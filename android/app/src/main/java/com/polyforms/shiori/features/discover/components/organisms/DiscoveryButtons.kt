package com.polyforms.shiori.features.discover.components.organisms

import androidx.compose.foundation.background
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.DebugFixtures
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.book.BookDraft
import com.polyforms.shiori.features.discover.Discovery
import com.polyforms.shiori.features.discover.ReleaseFormat
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookMedium
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.components.molecules.AddMenuButton
import com.polyforms.shiori.shared.components.molecules.AddMenuSize
import com.polyforms.shiori.shared.components.molecules.NotInterestedToggle
import com.polyforms.shiori.shared.components.molecules.TakenState
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.plainClickable
import com.polyforms.shiori.shared.components.organisms.AddMenuRow
import com.polyforms.shiori.shared.components.organisms.AddMenuSection
import com.polyforms.shiori.shared.components.organisms.addMenuEntries
import com.polyforms.shiori.shared.components.organisms.bookFormat
import com.polyforms.shiori.shared.platform.MenuEntry
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.Optional

/** What the server says the reader made of it already: an edition awaited. */
val Discovery.serverMark: DiscoveryMark? get() = if (awaitedEditionId == null) null else DiscoveryMark.Awaited(format)

/** The formats it may be taken in: the book and its recording, whatever the format it is listed in. */
val Discovery.takenFormats: List<BookFormat> get() = listOf(BookFormat.BOOK, BookFormat.AUDIOBOOK)

/**
 * The draft with what its page showed once described: the summary, the genre, the saga, and — for
 * the format the page described — the ISBN, pages and publisher. What the draft says already
 * stands. Without it a suggestion or a prize taken from its page landed with its title and cover
 * alone, the description just read thrown away (2026-12-03).
 */
fun BookDraft.filled(from: Book): BookDraft {
    val described = copy(
        genre = genre ?: from.genre,
        subgenres = subgenres.ifEmpty { from.subgenres },
        synopsis = synopsis ?: from.synopsis,
        firstPublishedIn = firstPublishedIn ?: from.firstPublishedIn,
        series = series ?: from.series,
    )
    // The edition's facts are the described format's: a printed book's ISBN and pages are no
    // recording's.
    if (format != from.format) return described
    return described.copy(
        isbn13 = isbn13 ?: from.isbn13,
        pageCount = pageCount ?: from.pageCount,
        publisher = publisher ?: from.publisher,
    )
}

/**
 * The book as it goes onto the shelf in the format chosen: a recording holds no medium, a printed
 * book the paper one unless it says another.
 */
fun BookDraft.taken(format: BookFormat, status: ReadingStatus): BookDraft = copy(
    format = format,
    media = if (format == BookFormat.AUDIOBOOK) emptyList() else media.ifEmpty { listOf(BookMedium.PRINT) },
    status = status,
)

/**
 * The book as it goes onto the wish list from a format's section: the recording, or the book
 * whatever the draft was listed in. A manga wished from « Livre » stays a manga.
 */
fun BookDraft.wished(format: ReleaseFormat): BookDraft = when {
    format == ReleaseFormat.AUDIOBOOK -> copy(format = BookFormat.AUDIOBOOK, media = emptyList())
    this.format == BookFormat.AUDIOBOOK -> copy(format = BookFormat.BOOK, media = listOf(BookMedium.PRINT))
    else -> this
}

/**
 * What the reader decides about a discovery from its "+ Ajouter" and its closed eye: one action at
 * a time, which the same button takes back.
 */
sealed interface DiscoveryChoice {
    /** On the pile, in the format chosen. */
    data class Add(val format: BookFormat) : DiscoveryChoice

    /** Among the books read, in the format chosen. */
    data class AlreadyRead(val format: BookFormat) : DiscoveryChoice

    /** Onto the reader's wishlist, in the format chosen. */
    data class Wish(val format: ReleaseFormat) : DiscoveryChoice

    /** The "Envie" capsule pressed: off the wishlist. */
    data object Unwish : DiscoveryChoice

    /** The "Lu" capsule pressed: the book leaves the shelf. */
    data object UndoAlreadyRead : DiscoveryChoice

    /** The "À lire" capsule pressed: the book leaves the pile. */
    data object UndoAdd : DiscoveryChoice
    data class Await(val format: ReleaseFormat) : DiscoveryChoice

    /** An edition awaited given up, from its capsule. */
    data class Unawait(val format: ReleaseFormat) : DiscoveryChoice
    data object NotInterested : DiscoveryChoice

    /** The eye pressed again, or the greyed "Ajouter": the book interests the reader after all. */
    data object Reconsider : DiscoveryChoice
}

/** What a discovery's buttons say of the reader's choice. */
sealed interface DiscoveryMark {
    data class Added(val format: BookFormat) : DiscoveryMark
    data class Read(val format: BookFormat) : DiscoveryMark
    data object Wished : DiscoveryMark
    data class Awaited(val format: ReleaseFormat) : DiscoveryMark

    /** Turned down from the eye: the book goes black and white. */
    data object NotInterested : DiscoveryMark

    /** Said in the "+ Ajouter"'s capsule. */
    val taken: TakenState?
        get() = when (this) {
            is Added -> TakenState.ToRead(isAudio = format == BookFormat.AUDIOBOOK)
            is Read -> TakenState.Read(isAudio = format == BookFormat.AUDIOBOOK)
            Wished -> TakenState.Wished
            is Awaited -> TakenState.Awaited(format)
            NotInterested -> null
        }

    /** What a tap on the capsule sends: the choice taken back. */
    val undo: DiscoveryChoice?
        get() = when (this) {
            is Added -> DiscoveryChoice.UndoAdd
            is Read -> DiscoveryChoice.UndoAlreadyRead
            Wished -> DiscoveryChoice.Unwish
            is Awaited -> DiscoveryChoice.Unawait(format)
            NotInterested -> null
        }
}

/** The two buttons of a discovery that ask the server. */
enum class DiscoveryButton { ADD, EYE }

/**
 * What the reader decided about each discovery, held apart from the views so the home's hero and
 * the page it opens say the same thing.
 */
class DiscoveryChoices {
    /** The choices made here; a null value is one taken back, over what the server listed. */
    private val marks = mutableStateMapOf<String, Optional<DiscoveryMark>>()

    /** The discoveries whose choice is on its way: a second tap waits. */
    val sending = mutableStateMapOf<String, Boolean>()

    /** Bumped each time the server refused a choice: the buttons shake. */
    val refusals = mutableStateMapOf<String, Int>()

    /** What the reader made of the discovery: here, else as the server listed it. */
    fun mark(item: Discovery): DiscoveryMark? {
        val local = marks[item.id] ?: return item.serverMark
        return local.orElse(null)
    }

    /** Turned down here: drawn black and white. */
    fun isTurnedDown(item: Discovery): Boolean = mark(item) == DiscoveryMark.NotInterested

    /**
     * Sets the mark a choice leaves at once, as if the server had taken it, and sends it behind:
     * nothing here needs the server's answer, so no button turns. From the "+", the mark waits for
     * the menu to fold back into the button (drawn while it folds, it went unseen). Refused, the
     * mark goes back to what it was and the buttons shake.
     */
    fun <Item : Discovery> choose(
        scope: CoroutineScope,
        choice: DiscoveryChoice,
        item: Item,
        button: DiscoveryButton,
        mark: DiscoveryMark?,
        ask: suspend (Item, DiscoveryChoice) -> Boolean,
    ) {
        val id = item.id
        if (sending[id] == true) return
        sending[id] = true
        val before = marks[id]
        scope.launch {
            val accepted = async { ask(item, choice) }
            if (button == DiscoveryButton.ADD) delay(450)
            marks[id] = Optional.ofNullable(mark)
            val taken = accepted.await()
            sending.remove(id)
            if (!taken) {
                if (before == null) marks.remove(id) else marks[id] = before
                refusals[id] = (refusals[id] ?: 0) + 1
            }
        }
    }
}

/**
 * What a discovery's "+ Ajouter" offers, on its page and on the home's hero — the menu a friend's
 * book and a large card offer too: a section per format, « Livre » then « Livre audio », each with
 * the pile, the books read, the wish list and the edition to await, as `addMenuEntries` lays them.
 * Each choice names the mark it leaves on the button.
 */
fun discoveryAddEntries(item: Discovery, onChoose: (DiscoveryChoice, DiscoveryMark) -> Unit): List<MenuEntry> =
    addMenuEntries(AddMenuSection.of(item.takenFormats, item.wishableFormats, item.awaitableFormats, takesEveryFormat = true)) { row, section ->
        val format = section.format
        val taken = section.taken ?: format.bookFormat
        when (row) {
            AddMenuRow.TAKE -> onChoose(DiscoveryChoice.Add(taken), DiscoveryMark.Added(taken))
            AddMenuRow.READ, AddMenuRow.READING -> onChoose(DiscoveryChoice.AlreadyRead(taken), DiscoveryMark.Read(taken))
            AddMenuRow.WISH -> onChoose(DiscoveryChoice.Wish(format), DiscoveryMark.Wished)
            AddMenuRow.AWAIT -> onChoose(DiscoveryChoice.Await(format), DiscoveryMark.Awaited(format))
        }
    }

/** How a discovery's "+" is drawn. */
enum class DiscoveryAddLook {
    /** The round "+": on the hero, where the row has no room for words. */
    ROUND,

    /** "+ Ajouter" white, as the page's call to action: on the page, where nothing else leads. */
    FULL,

    /**
     * The home's hero beside the white "Découvrir": "+ Ajouter" on glass; once a choice is made its
     * icon alone, round; turned down, it leaves, the eye alone bringing the book back.
     */
    HERO,
}

/**
 * A discovery's buttons, side by side in whatever row holds them: on its page the white
 * "+ Ajouter" and the closed eye; on the home's hero, which leads with "Découvrir", "+ Ajouter" on
 * glass and the eye — the round "+" where the row has no room for the word. The "+" opens every
 * way to take the book — on the pile or read, in print or as a recording, on the wish list, an
 * edition awaited — and says the one chosen. The eye turns the book down in one tap, black and
 * white, and a second tap, or one on the greyed "+", takes it back.
 */
@Composable
fun <Item : Discovery> RowScope.DiscoveryButtons(
    item: Item,
    choices: DiscoveryChoices,
    onChoice: suspend (Item, DiscoveryChoice) -> Boolean,
    look: DiscoveryAddLook = DiscoveryAddLook.ROUND,
) {
    val scope = rememberCoroutineScope()
    val mark = choices.mark(item)
    val isSending = choices.sending[item.id] == true
    val isTurnedDown = mark == DiscoveryMark.NotInterested
    fun choose(choice: DiscoveryChoice, button: DiscoveryButton, leaving: DiscoveryMark?) {
        choices.choose(scope, choice, item, button, leaving, onChoice)
    }
    // On the hero, round or in words, the "+" leaves once the book is turned down; on the page it
    // greys and takes the refusal back.
    if (look == DiscoveryAddLook.FULL || !isTurnedDown) {
        AddMenuButton(
            entries = discoveryAddEntries(item) { choice, leaving -> choose(choice, DiscoveryButton.ADD, leaving) },
            size = AddMenuSize.PAGE,
            isRound = look == DiscoveryAddLook.ROUND,
            done = mark?.taken,
            isTurnedDown = isTurnedDown,
            onReconsider = { choose(DiscoveryChoice.Reconsider, DiscoveryButton.ADD, null) },
            refusals = choices.refusals[item.id] ?: 0,
            onUndo = { mark?.undo?.let { choose(it, DiscoveryButton.ADD, null) } },
            isGlass = look == DiscoveryAddLook.HERO,
            saysDoneByIcon = look != DiscoveryAddLook.FULL,
        )
    }
    // Offered while nothing else was chosen: a book taken is not turned down.
    val taken = mark != null && !isTurnedDown
    Box(Modifier.graphicsLayer { alpha = if (taken) 0.45f else 1f }) {
        NotInterestedToggle(isOn = isTurnedDown, size = AddMenuSize.PAGE) { turnDown ->
            choose(if (turnDown) DiscoveryChoice.NotInterested else DiscoveryChoice.Reconsider, DiscoveryButton.EYE, if (turnDown) DiscoveryMark.NotInterested else null)
        }
        // Waits while a choice is on its way, without greying, and once something else was chosen: the taps stop here.
        if (isSending || taken) {
            Box(Modifier.matchParentSize().clickable(remember { MutableInteractionSource() }, null) {})
        }
    }
}

/** A round glass button of a hero, 52 points across: the home hero's "Vu" until its own port. */
@Composable
fun RoundGlass(title: String, tint: Color? = null, enabled: Boolean = true, onClick: () -> Unit, content: @Composable () -> Unit) {
    Box(
        Modifier.size(52.dp).clip(CircleShape).heroGlass(tint).graphicsLayer { alpha = if (enabled) 1f else 0.45f }
            .plainClickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { content() }
}

/** Glass over a dark hero: a light veil with a white rim, or a solid tint. */
fun Modifier.heroGlass(tint: Color? = null, shape: androidx.compose.ui.graphics.Shape = CircleShape): Modifier =
    if (tint != null) {
        background(tint.copy(alpha = 0.92f), shape)
    } else {
        background(Color.White.copy(alpha = 0.16f), shape).border(0.5.dp, Color.White.copy(alpha = 0.28f), shape)
    }

@Preview(showBackground = true)
@Composable
private fun DiscoveryButtonsPreview() = PreviewSurface(dark = true) {
    Column(Modifier.background(Color.Black).padding(16.dp), verticalArrangement = Arrangement.spacedBy(24.dp)) {
        // The home's hero: "+ Ajouter" on glass and the eye.
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            DiscoveryButtons(DebugFixtures.discoveries.suggestions[0], remember { DiscoveryChoices() }, { _, _ -> true }, look = DiscoveryAddLook.HERO)
        }
        // The hero without room: the round "+" and the eye.
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            DiscoveryButtons(DebugFixtures.discoveries.suggestions[0], remember { DiscoveryChoices() }, { _, _ -> true })
        }
        // The page: "+ Ajouter" in full, then the eye.
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            DiscoveryButtons(DebugFixtures.discoveries.suggestions[0], remember { DiscoveryChoices() }, { _, _ -> true }, look = DiscoveryAddLook.FULL)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            RoundGlass("Vu", onClick = {}) { Text("✓") }
        }
    }
}
