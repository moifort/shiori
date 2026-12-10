package com.polyforms.shiori.features.discover.components.pages

import com.polyforms.shiori.shared.platform.pageEndRoom
import com.polyforms.shiori.features.discover.ReleaseFormat
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.DebugFixtures
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.R
import com.polyforms.shiori.features.discover.components.organisms.UnownedBookActionsMenu
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.DiscoveredVolume
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReleaseDateText
import com.polyforms.shiori.shared.SeriesStripItem
import com.polyforms.shiori.shared.book.BookHero
import com.polyforms.shiori.shared.book.BookState
import com.polyforms.shiori.shared.book.BookSynopsisBlock
import com.polyforms.shiori.shared.book.FactGrid
import com.polyforms.shiori.shared.book.FactGroup
import com.polyforms.shiori.shared.book.FactLink
import com.polyforms.shiori.shared.book.FactTile
import com.polyforms.shiori.shared.book.SeriesVolumesRow
import com.polyforms.shiori.shared.book.readOnlyFactTiles
import com.polyforms.shiori.shared.components.molecules.AddMenuButton
import com.polyforms.shiori.shared.components.molecules.AddMenuSize
import com.polyforms.shiori.shared.components.molecules.GeneratingPillHost
import com.polyforms.shiori.shared.components.molecules.MessageBubble
import com.polyforms.shiori.shared.components.molecules.RowHeader
import com.polyforms.shiori.shared.components.molecules.TakenState
import com.polyforms.shiori.shared.components.styles.ActionButton
import com.polyforms.shiori.shared.components.styles.ActionFill
import com.polyforms.shiori.shared.components.styles.ActionShape
import com.polyforms.shiori.shared.components.styles.IconGesture
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.Symbol
import com.polyforms.shiori.shared.components.styles.actionLabelStyle
import com.polyforms.shiori.shared.components.styles.iconGesture
import com.polyforms.shiori.shared.components.styles.refusalShake
import com.polyforms.shiori.shared.platform.MenuEntry
import com.polyforms.shiori.shared.platform.ScreenBar
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Where a book the reader does not hold is ordered: the recording on Audible, the printed edition on Amazon. */
data class UnownedBookStore(val url: String, val isAudible: Boolean) {
    val logo: Int get() = if (isAudible) R.drawable.audible_logo else R.drawable.amazon_logo

    /** The link closing the facts, as a book's page words it. */
    val factLink: FactLink
        get() = if (isAudible) FactLink("audible", L("Écouter sur Audible"), logo, url) else FactLink("amazon", L("Voir sur Amazon"), logo, url)
}

/** What the "+" of a book not in the library makes of it: on the pile, read already, or on the wishlist. */
enum class UnownedBookAddition { PILE, READ, WISHLIST }

/** The height of the hero's buttons, the saga page's. */
private val ButtonHeight: Dp = 50.dp

/**
 * A book that is not in the reader's library — a volume announced or out, an edition awaited —
 * opened from "Nouveautés", Découvrir or a saga, and drawn as the reader's own book page is, so
 * nothing new is to be learnt: the hero over the cover's colours, then the summary, the saga, the
 * facts. What it adds is in the hero alone, its first button always white with its label and icon,
 * the others round on glass: the day as a calendar leaf on glass in its corner while it is to
 * come, how long is left tagged after the format, and the saga page's row of actions — the white
 * button that orders it from its store, the "+" once it is out, which opens the suggestion's menu
 * where more than the pile is offered, and the bell that alerts on the day while it is to come,
 * which swings when tapped. Pure and previewable.
 */
@Composable
fun UnownedBookPage(
    /** The book as described, or as the look on the web knows it until then. */
    book: Book,
    /** `YYYY`, `YYYY-MM` or `YYYY-MM-DD`; null for one announced with no date. */
    releaseDate: String?,
    store: UnownedBookStore?,
    /** Whether the bell alerts on the day. */
    isAlerted: Boolean,
    onToggleBell: () -> Unit,
    isDescribing: Boolean = false,
    /** Said on the detail line: once added, once out. */
    state: BookState? = null,
    /** Where the edition stands, as an outlined tag beside the format's: "Pas annoncé" while nothing is. */
    stateTag: String? = null,
    /** Whether it is out, when its store said so; null reads it off the date. */
    isOut: Boolean? = null,
    /** Null where the reader has the book already: no "+". None either while the book is to come. */
    isAdded: Boolean? = null,
    /** Tiles heading the facts: the title in its own language. */
    leadingTiles: List<FactTile> = emptyList(),
    sagaName: String? = null,
    sagaVolumes: List<SeriesStripItem> = emptyList(),
    /** The volume of the row the page is about, ringed: the reader's copy an edition is awaited of. */
    currentVolumeId: String? = null,
    /** What the "+" offers: one, it adds at once; more, it opens a menu. */
    additions: List<UnownedBookAddition> = listOf(UnownedBookAddition.PILE),
    onAdd: suspend (UnownedBookAddition) -> Unit = {},
    /**
     * Whether the book is on the wishlist, once it is out: "+ Ajouter" then offers it and says
     * "Envie" once there. Null draws the "+" alone.
     */
    isWished: Boolean? = null,
    onToggleWish: suspend () -> Unit = {},
    /** What the "+" made of the book, said in its capsule; a second tap undoes it. */
    taken: TakenState? = null,
    onUndo: suspend () -> Unit = {},
    /** Bumped by the caller on each refusal: the hero's buttons shake. */
    refusals: Int = 0,
    /** The editions the "+" offers to await, after the wish list, as a suggestion's does; its capsule then says the one awaited. */
    awaitable: List<ReleaseFormat> = emptyList(),
    onAwait: suspend (ReleaseFormat) -> Unit = {},
    onOpenSaga: () -> Unit = {},
    onOpenVolume: (Book) -> Unit = {},
    /** The page of a volume of the saga the reader lacks. Null opens the saga. */
    onOpenLacking: ((DiscoveredVolume) -> Unit)? = null,
    /**
     * "Retirer de la liste", last in the "…", in red and asked first, as a book's "Supprimer" is: an
     * edition awaited leaves the wish list. Given, the hero draws no bell: the wish is taken off here,
     * not silenced.
     */
    onRemoveFromList: (suspend () -> Unit)? = null,
    /** "Couverture" in the "…" of the bar: another cover picked for the book, for every reader. */
    onChooseCover: (() -> Unit)? = null,
    /** The friend the book was wished for or awaited at: their first name over their word on it. */
    recommendedBy: String? = null,
) {
    val scope = rememberCoroutineScope()
    // What the "+" says while its choice is on its way: drawn at once, as if the server had said
    // yes, and dropped once it answered, the caller's own state then saying the same (or, refused,
    // what was before, with a shake). An empty Optional is a choice taken back.
    var shownTaken by remember { mutableStateOf<java.util.Optional<TakenState>?>(null) }
    // "Ajouté" drawn at once, the same way.
    var shownAdded by remember { mutableStateOf<Boolean?>(null) }
    // A choice is on its way: a second tap does nothing until it settled.
    var isSending by remember { mutableStateOf(false) }
    var rings by remember { mutableIntStateOf(0) }
    // To come, unless its store says it is out: an edition out may carry no date, or only its year.
    val isUpcoming = isOut?.let { !it } ?: (releaseDate?.let { ReleaseDateText.isUpcoming(it) } ?: true)
    // The "+", once the book is out: whether it is on the pile already.
    val offeredAddition = if (isUpcoming) null else (shownAdded ?: isAdded)

    // The row's first button, white with its label and icon: the store, else the "+", else the bell; none when the row is empty.
    // Nothing left to alert on once it is out, and no bell on a wish: it is taken off the list from the "…".
    val showsBell = isUpcoming && onRemoveFromList == null
    val lead = when {
        store != null -> Lead.STORE
        offeredAddition != null -> Lead.ADD
        showsBell -> Lead.BELL
        else -> null
    }

    // A choice that needs nothing back from the server: the button says it at once, once the menu
    // has folded (drawn while it folds, it went unseen), and the call goes out behind it without a
    // ring. Refused, the caller's state never changed: the button goes back to it and shakes.
    fun send(taken: java.util.Optional<TakenState>? = null, added: Boolean? = null, call: suspend () -> Unit) {
        if (isSending) return
        isSending = true
        scope.launch {
            val sent = launch { call() }
            delay(450)
            shownTaken = taken
            shownAdded = added
            sent.join()
            shownTaken = null
            shownAdded = null
            isSending = false
        }
    }

    fun add(addition: UnownedBookAddition) {
        val audio = book.format == BookFormat.AUDIOBOOK
        when (addition) {
            UnownedBookAddition.PILE -> send(java.util.Optional.of<TakenState>(TakenState.ToRead(audio)), added = true) { onAdd(addition) }
            UnownedBookAddition.READ -> send(java.util.Optional.of<TakenState>(TakenState.Read(audio)), added = true) { onAdd(addition) }
            UnownedBookAddition.WISHLIST -> send(java.util.Optional.of<TakenState>(TakenState.Wished)) { onAdd(addition) }
        }
    }

    fun ring() {
        rings += 1
        onToggleBell()
    }

    /** The choices of the "+": the wishlist only where no "Envies" holds it. */
    fun additionEntries(withWish: Boolean): List<MenuEntry> = buildList {
        val audio = book.format == BookFormat.AUDIOBOOK
        if (UnownedBookAddition.PILE in additions) add(MenuEntry.Item(if (audio) L("À écouter") else L("À lire"), "bookmark.fill") { add(UnownedBookAddition.PILE) })
        if (UnownedBookAddition.READ in additions) add(MenuEntry.Item(if (audio) L("Déjà écouté") else L("Déjà lu"), "checkmark") { add(UnownedBookAddition.READ) })
        if (withWish && UnownedBookAddition.WISHLIST in additions) {
            add(MenuEntry.Divider)
            add(MenuEntry.Item(L("Ajouter à la liste d'envies"), "bookmark") { add(UnownedBookAddition.WISHLIST) })
        }
    }

    /** "Guetter en français", "Guetter en audio": the editions the server says may be awaited, in its order, as a suggestion's "+" offers them. */
    fun awaitEntries(): List<MenuEntry> = if (awaitable.isEmpty()) {
        emptyList()
    } else {
        listOf(MenuEntry.Divider) + awaitable.map { format ->
            MenuEntry.Item(format.awaitLabel, if (format == ReleaseFormat.AUDIOBOOK) "headphones" else "binoculars") {
                send(java.util.Optional.of<TakenState>(TakenState.Awaited(format))) { onAwait(format) }
            }
        }
    }

    Box(Modifier.fillMaxSize().background(Shiori.colors.groupedBackground)) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            BookHero(
                book,
                state = state,
                stateTag = stateTag,
                showsLength = false,
                // The day pinned in the corner while it is to come only: once out, the detail line says when.
                releaseDate = if (isUpcoming) releaseDate else null,
                countdown = if (isUpcoming) releaseDate?.let { ReleaseDateText.countdown(it) } else null,
            ) {
                // No row at all when nothing is in it: an edition awaited and not announced, with no store yet, leaves the saga right under the hero.
                if (lead != null) Row(Modifier.refusalShake(refusals), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (store != null) StoreButton(store, isUpcoming)
                    if (offeredAddition != null && isWished != null) {
                        // "+ Ajouter", as on a prize's page: its menu holds the pile, the books read and
                        // the wish list, and its capsule says the choice made; a second tap undoes it.
                        AddMenuButton(
                            entries = additionEntries(withWish = false) + MenuEntry.Divider +
                                MenuEntry.Item(L("Ajouter à la liste d'envies"), "bookmark") { send(java.util.Optional.of<TakenState>(TakenState.Wished)) { onToggleWish() } } +
                                awaitEntries(),
                            size = AddMenuSize.PAGE,
                            isRound = store != null,
                            done = shownTaken?.let { it.orElse(null) } ?: (taken ?: if (isWished) TakenState.Wished else null),
                            onUndo = {
                                if (taken == null && isWished) {
                                    send(java.util.Optional.empty<TakenState>()) { onToggleWish() }
                                } else {
                                    send(java.util.Optional.empty<TakenState>()) { onUndo() }
                                }
                            },
                        )
                    } else if (offeredAddition != null && additions.size > 1) {
                        AddMenu(offeredAddition, lead == Lead.ADD, isSending, additionEntries(withWish = true) + awaitEntries())
                    } else if (offeredAddition != null) {
                        HeroAddButton(
                            title = if (offeredAddition) L("Ajouté") else L("Ajouter"),
                            symbol = if (offeredAddition) "checkmark" else "plus",
                            isPrimary = lead == Lead.ADD,
                            enabled = !offeredAddition,
                        ) { add(UnownedBookAddition.PILE) }
                    }
                    if (showsBell) Bell(isAlerted, isAlone = lead == Lead.BELL, rings = rings) { ring() }
                }
            }
            Column(
                Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 4.dp, bottom = pageEndRoom()),
                verticalArrangement = Arrangement.spacedBy(28.dp),
            ) {
                // The summary once the model wrote it; nothing while it writes, the bar saying so.
                if (!isDescribing) book.synopsis?.takeIf { it.isNotEmpty() }?.let { BookSynopsisBlock(it) }
                if (sagaName != null && sagaVolumes.isNotEmpty()) {
                    // The row with this book drawn in its own place, its cover bright and ringed.
                    val number = book.series?.volume
                    val volumes = if (currentVolumeId != null || number == null) {
                        sagaVolumes
                    } else {
                        sagaVolumes.map { item -> if (item is SeriesStripItem.Missing && item.number == number) SeriesStripItem.Owned(book) else item }
                    }
                    SeriesVolumesRow(sagaName, volumes, currentVolumeId ?: book.id, onOpenSaga, onOpenVolume, onOpenLacking)
                }
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    RowHeader(L("Informations"))
                    // The day it is out in full rather than its year.
                    val tiles = book.readOnlyFactTiles.map { tile ->
                        if (tile.id == "firstPublishedIn" && releaseDate != null) tile.copy(value = ReleaseDateText.full(releaseDate)) else tile
                    }
                    FactGrid(listOf(FactGroup(leadingTiles + tiles)), listOfNotNull(store?.factLink))
                }
                // Who recommended it, as the page of a book in the library says it.
                if (recommendedBy != null) {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        RowHeader(L("Commentaires"))
                        MessageBubble(L("Je te le conseille."), sender = recommendedBy)
                    }
                }
            }
        }
        // The bar's buttons float over the page as it scrolls, as on a book's.
        ScreenBar {
            if (onChooseCover != null) UnownedBookActionsMenu(onChooseCover, onRemoveFromList = onRemoveFromList)
        }
        GeneratingPillHost(isDescribing)
    }
}

private enum class Lead { STORE, ADD, BELL }

/**
 * The white button of the saga page's hero, at its content's width: "Précommander" while the book
 * is to come, "Commander" once out, with its store's logo.
 */
@Composable
private fun StoreButton(store: UnownedBookStore, isUpcoming: Boolean) {
    val uri = LocalUriHandler.current
    ActionButton(onClick = { uri.openUri(store.url) }, height = ButtonHeight, isRaised = true) {
        Text(if (isUpcoming) L("Précommander") else L("Commander"), style = actionLabelStyle(ButtonHeight), color = LocalContentColor.current, maxLines = 1)
        // Both marks at the width Audible's mark takes at this height.
        Image(painterResource(store.logo), null, Modifier.width(26.dp).height(16.dp))
    }
}

/** The suggestion's "+": on the pile, read already, or on the wishlist; a tick once added. */
@Composable
private fun AddMenu(isAdded: Boolean, isPrimary: Boolean, isSending: Boolean, entries: List<MenuEntry>) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        ActionButton(
            onClick = { expanded = true },
            fill = if (isPrimary) ActionFill.WHITE else ActionFill.GLASS,
            shape = if (isPrimary) ActionShape.CAPSULE else ActionShape.CIRCLE,
            height = ButtonHeight,
            isRaised = isPrimary,
            enabled = !isAdded,
            inert = isSending,
            contentDescription = if (isAdded) L("Ajouté") else L("Ajouter"),
        ) {
            Icon(Symbol(if (isAdded) "checkmark" else "plus"), null, Modifier.size(20.dp), tint = LocalContentColor.current)
            if (isPrimary) Text(if (isAdded) L("Ajouté") else L("Ajouter"), style = actionLabelStyle(ButtonHeight), color = LocalContentColor.current, maxLines = 1)
        }
        com.polyforms.shiori.shared.platform.MenuEntries(entries, expanded) { expanded = false }
    }
}

/**
 * Alerts on the day, or falls silent: a tap swings it as a bell rings, then strikes it through or
 * clears it. Alone in the row, with no store to buy from, it is the white button and says what it
 * does: "Suivi", "Suivre". Beside a store, the bell on white while it alerts and slashed on glass
 * once silent.
 */
@Composable
private fun Bell(isAlerted: Boolean, isAlone: Boolean, rings: Int, onClick: () -> Unit) {
    val label = if (isAlerted) L("Ne plus être prévenu") else L("Être prévenu de la sortie")
    ActionButton(
        onClick = onClick,
        fill = if (isAlone || isAlerted) ActionFill.WHITE else ActionFill.GLASS,
        shape = if (isAlone) ActionShape.CAPSULE else ActionShape.CIRCLE,
        height = ButtonHeight,
        isRaised = isAlone,
        contentDescription = label,
    ) {
        Icon(Symbol(if (isAlerted) "bell" else "bell.slash"), if (isAlone) null else label, Modifier.size(20.dp).iconGesture(IconGesture.SWING, rings), tint = LocalContentColor.current)
        if (isAlone) Text(if (isAlerted) L("Suivi") else L("Suivre"), style = actionLabelStyle(ButtonHeight), color = LocalContentColor.current, maxLines = 1)
    }
}

/**
 * The hero's "+" when it holds one choice only: white and worded first in the row, else round on
 * glass. Its call needs nothing back, so it shows no ring: the page says "Ajouté" at once.
 */
@Composable
private fun HeroAddButton(
    title: String,
    symbol: String,
    isPrimary: Boolean = false,
    enabled: Boolean = true,
    action: () -> Unit,
) {
    ActionButton(
        onClick = action,
        fill = if (isPrimary) ActionFill.WHITE else ActionFill.GLASS,
        shape = if (isPrimary) ActionShape.CAPSULE else ActionShape.CIRCLE,
        height = ButtonHeight,
        isRaised = isPrimary,
        enabled = enabled,
        contentDescription = title,
    ) {
        Icon(Symbol(symbol), if (isPrimary) null else title, Modifier.size(20.dp), tint = LocalContentColor.current)
        if (isPrimary) Text(title, style = actionLabelStyle(ButtonHeight), color = LocalContentColor.current, maxLines = 1)
    }
}

@Preview(showBackground = true)
@Composable
private fun UnownedBookPageAnnouncedPreview() = PreviewSurface {
    UnownedBookPage(
        DebugFixtures.reading[2].copy(title = "Frieren 16"),
        releaseDate = DebugFixtures.announcedVolume.date,
        store = UnownedBookStore("https://www.amazon.fr", isAudible = false),
        isAlerted = true,
        onToggleBell = {},
        isAdded = false,
        sagaName = "Frieren",
    )
}

@Preview(showBackground = true)
@Composable
private fun UnownedBookPageAwaitedPreview() = PreviewSurface {
    UnownedBookPage(
        DebugFixtures.discoverAwaited[0].cover,
        releaseDate = DebugFixtures.discoverAwaited[0].date,
        store = UnownedBookStore("https://www.audible.fr", isAudible = true),
        isAlerted = true,
        onToggleBell = {},
        isDescribing = true,
        recommendedBy = "Léa",
    )
}
