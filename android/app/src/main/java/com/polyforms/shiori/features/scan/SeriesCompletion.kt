package com.polyforms.shiori.features.scan

import com.polyforms.shiori.features.book.BookDraft
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.BookMedium
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.SeriesMembership
import com.polyforms.shiori.shared.SeriesStripItem
import com.polyforms.shiori.shared.VolumeKind

/** A volume of the scanned book's saga the reader lacks and may add at once: out already in the edition reviewed, at its number on the spine. */
data class LackingVolume(val number: Int, val title: String, val coverURL: String?)

/**
 * What "Ajouter la série" adds beside the scanned volume: every volume of the spine that is out
 * already, once each, in order. Nothing once the reader holds a volume of the saga: it is in their
 * library already, and its page is where it is completed. An announced one is left to the release
 * watch, which says when it comes out; an unnumbered work is not a volume of the cycle.
 */
fun List<SeriesStripItem>.volumesToComplete(besides: Int?): List<LackingVolume> {
    if (any { it is SeriesStripItem.Owned }) return emptyList()
    val seen = mutableSetOf<Int>()
    return mapNotNull { item ->
        val missing = item as? SeriesStripItem.Missing ?: return@mapNotNull null
        val number = missing.number ?: return@mapNotNull null
        if (missing.forthcoming || number == besides || !seen.add(number)) return@mapNotNull null
        LackingVolume(number, missing.title, missing.coverURL)
    }.sortedBy { it.number }
}

/**
 * A lacking volume as the scanned book's sibling: its author, format, medium and edition, filed
 * under the same saga at its number, with the catalogue's title and cover. Added bare, never looked
 * up: the catalogue already knows it, and a lookup per volume would spend a scan.
 */
fun BookDraft.sibling(volume: LackingVolume): BookDraft? {
    val series = series ?: return null
    return BookDraft(
        title = volume.title,
        authors = authors,
        format = format,
        media = media,
        language = language,
        coverURL = volume.coverURL,
        series = SeriesMembership(series.id, series.name, volume.number, VolumeKind.MAIN),
        status = ReadingStatus.TO_READ,
        origin = origin,
    )
}

/**
 * An edition of the saga "Ajouter la série" may put on the pile: the one scanned, the one in the
 * app's language, the recording in it. Each is a catalogue of its own on the server, built the
 * first time anyone asks.
 */
data class SeriesEdition(val language: BookLanguage?, val format: BookFormat) {
    val id: String get() = "${language?.name?.lowercase() ?: "-"}-${format.name.lowercase()}"

    val isAudio: Boolean get() = format == BookFormat.AUDIOBOOK

    /**
     * The id of this edition of the saga another id names: the saga's key, `--audio` for a
     * recording, then its language after the `~`.
     */
    fun seriesId(from: String): String {
        var saga = from
        val at = saga.lastIndexOf('~')
        if (at >= 0 && BookLanguage.of(saga.substring(at + 1)) != null) saga = saga.substring(0, at)
        saga = saga.removeSuffix("--audio")
        if (isAudio) saga += "--audio"
        return language?.let { "$saga~${it.name.lowercase()}" } ?: saga
    }

    companion object {
        /**
         * The editions offered for a book under review, the scanned one first: then the one in the
         * app's language when the book is in another, and the recording in that language.
         */
        fun offered(draft: BookDraft, appLanguage: BookLanguage? = BookLanguage.app): List<SeriesEdition> {
            val editions = mutableListOf(SeriesEdition(draft.language, draft.format))
            val spoken = appLanguage ?: draft.language
            if (appLanguage != null && draft.language != appLanguage) {
                editions += SeriesEdition(appLanguage, if (draft.format == BookFormat.AUDIOBOOK) BookFormat.BOOK else draft.format)
            }
            val heard = SeriesEdition(spoken, BookFormat.AUDIOBOOK)
            if (heard !in editions) editions += heard
            return editions
        }
    }
}

/** The book as it would be in another edition of its saga: its language and format, the series it is filed under named after that edition. */
fun BookDraft.inEdition(edition: SeriesEdition): BookDraft {
    var draft = copy(language = edition.language)
    if (draft.format != edition.format) {
        draft = draft.copy(format = edition.format, media = if (edition.isAudio) emptyList() else listOf(BookMedium.PRINT))
    }
    val series = series ?: return draft
    return draft.copy(series = SeriesMembership(edition.seriesId(series.id), series.name, series.volume, series.kind, series.annexNumber))
}

/** Whether this series id names the recording of a saga: its key ends in `--audio`, before the language. */
val String.heardSaga: Boolean get() = substringBeforeLast('~').endsWith("--audio")
