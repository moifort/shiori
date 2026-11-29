package com.polyforms.shiori.features.scan

import com.polyforms.shiori.features.book.BookDraft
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
