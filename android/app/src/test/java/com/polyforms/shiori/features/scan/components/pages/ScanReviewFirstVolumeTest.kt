package com.polyforms.shiori.features.scan.components.pages

import com.polyforms.shiori.features.book.BookDraft
import com.polyforms.shiori.shared.BookLanguage
import com.polyforms.shiori.shared.SeriesMembership
import com.polyforms.shiori.shared.SeriesStripItem
import com.polyforms.shiori.shared.VolumeKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ScanReviewFirstVolumeTest {
    private fun scanned(volume: Int?) = BookDraft(
        title = "Tome $volume",
        authors = listOf("Christopher Ruocchio"),
        language = BookLanguage.FR,
        series = SeriesMembership("sun-eater~fr", "Sun Eater", volume, VolumeKind.MAIN),
    )
    private val row = listOf(
        SeriesStripItem.Missing("v1", 1, "L'Empire du silence", forthcoming = false, coverURL = "https://example.com/1.jpg"),
        SeriesStripItem.Missing("v2", 2, "La Marque du hurleur", forthcoming = false),
    )

    @Test
    fun `a later volume offers the saga's first, in the scanned edition`() {
        val first = firstVolume(scanned(3), renamed = false, sagaVolumes = row)!!
        assertEquals("L'Empire du silence", first.title)
        assertEquals("https://example.com/1.jpg", first.coverURL)
        assertEquals(BookLanguage.FR, first.language)
        assertEquals(SeriesMembership("sun-eater~fr", "Sun Eater", 1, VolumeKind.MAIN), first.series)
    }

    @Test
    fun `nothing on the first volume, a renamed saga or an unknown first volume`() {
        assertNull(firstVolume(scanned(1), renamed = false, sagaVolumes = row))
        assertNull(firstVolume(scanned(3), renamed = true, sagaVolumes = row))
        assertNull(firstVolume(scanned(3), renamed = false, sagaVolumes = row.drop(1)))
        assertNull(firstVolume(scanned(null), renamed = false, sagaVolumes = row))
    }
}
