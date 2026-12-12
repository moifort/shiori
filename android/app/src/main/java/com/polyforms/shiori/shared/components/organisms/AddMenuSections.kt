package com.polyforms.shiori.shared.components.organisms

import com.polyforms.shiori.features.discover.ReleaseFormat
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.platform.MenuEntry

/**
 * What one format's section of a "+ Ajouter" offers: taking the book in that format (on the pile or
 * among the books read) and wishing for it. Every add menu of the app draws its sections from these
 * (validated on the board on 2026-12-09, the wish standing for the await on 2026-12-11): « Livre »,
 * then « Livre audio », each with its own wish. The iOS `AddMenuSection`.
 */
data class AddMenuSection(
    val format: ReleaseFormat,
    /**
     * The format the book is taken in from here — a manga stays a manga in « Livre » — offering
     * "À lire" / "À écouter" and "Déjà lu" / "Déjà écouté". Null when it may not be taken.
     */
    val taken: BookFormat? = null,
    /** The edition exists: "Ajouter aux envies" puts it on the wish list. */
    val wishes: Boolean = false,
    /**
     * The edition is still to come: "Ajouter aux envies" awaits it, which shows it among the wishes
     * and says when it is out.
     */
    val awaits: Boolean = false,
) {
    /**
     * What "Ajouter aux envies" does here: a wish for an edition that exists, an await for one to
     * come. Null when the section offers neither.
     */
    val wishRow: AddMenuRow?
        get() = when {
            wishes -> AddMenuRow.WISH
            awaits -> AddMenuRow.AWAIT
            else -> null
        }

    companion object {
        /**
         * The sections a book's menu holds, the book first: a format appears once it has something
         * to offer. A wish needs the edition to exist, an await an edition still to come; both read
         * "Ajouter aux envies". [takesEveryFormat]: where the menu takes the book in any format,
         * each section offers its own "À lire" / "Déjà lu" or "À écouter" / "Déjà écouté", the
         * edition out or not (the user's word of 2026-12-11).
         */
        fun of(
            taken: List<BookFormat>,
            wishable: List<ReleaseFormat>,
            awaitable: List<ReleaseFormat>,
            takesEveryFormat: Boolean = false,
        ): List<AddMenuSection> =
            ReleaseFormat.entries.mapNotNull { format ->
                val section = AddMenuSection(
                    format = format,
                    taken = taken.firstOrNull { (it == BookFormat.AUDIOBOOK) == (format == ReleaseFormat.AUDIOBOOK) },
                    wishes = format in wishable,
                    awaits = format in awaitable,
                )
                if (section.taken == null && !section.wishes && !section.awaits) return@mapNotNull null
                if (takesEveryFormat && section.taken == null) section.copy(taken = format.bookFormat) else section
            }
    }
}

/** A row of a "+ Ajouter" section. */
enum class AddMenuRow {
    TAKE,

    /** "En cours": the scan only, the book in hand. */
    READING,
    READ,
    WISH,

    /** "Ajouter aux envies" for an edition still to come: it is awaited. */
    AWAIT,
}

/** The book's format this edition stands for. */
val ReleaseFormat.bookFormat: BookFormat get() = if (this == ReleaseFormat.AUDIOBOOK) BookFormat.AUDIOBOOK else BookFormat.BOOK

/**
 * The entries of a "+ Ajouter": « Livre » and « Livre audio », each holding what the reader may do
 * with the book in that format. One builder for every add menu — a discovery, a prize, a friend's
 * book, a book's page, a scan — so they all read the same. A row says nothing of the format: its
 * section's title does. [offersReading] adds "En cours" to the book's section (the scan, whose
 * book is in hand); [wished] are the formats already on the wish list, their row ticked and idle.
 * The iOS `AddMenuSections`.
 */
fun addMenuEntries(
    sections: List<AddMenuSection>,
    offersReading: Boolean = false,
    wished: Set<ReleaseFormat> = emptySet(),
    onChoose: (AddMenuRow, AddMenuSection) -> Unit,
): List<MenuEntry> = buildList {
    sections.forEachIndexed { index, section ->
        if (index > 0) add(MenuEntry.Divider)
        add(MenuEntry.Header(section.format.bookFormat.label))
        val isAudio = section.format == ReleaseFormat.AUDIOBOOK
        if (section.taken != null) {
            add(MenuEntry.Item(if (isAudio) L("À écouter") else L("À lire"), if (isAudio) "headphones" else "book") { onChoose(AddMenuRow.TAKE, section) })
            if (offersReading && !isAudio) {
                add(MenuEntry.Item(L("En cours"), ReadingStatus.READING.symbol) { onChoose(AddMenuRow.READING, section) })
            }
            add(MenuEntry.Item(if (isAudio) L("Déjà écouté") else L("Déjà lu"), "checkmark") { onChoose(AddMenuRow.READ, section) })
        }
        val wishRow = section.wishRow
        if (wishRow != null) {
            val isWished = section.wishes && section.format in wished
            add(MenuEntry.Item(L("Ajouter aux envies"), if (isWished) "checkmark" else "bookmark", enabled = !isWished) { onChoose(wishRow, section) })
        }
    }
}
