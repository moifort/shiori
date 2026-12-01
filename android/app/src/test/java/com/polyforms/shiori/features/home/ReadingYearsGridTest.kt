package com.polyforms.shiori.features.home

import com.polyforms.shiori.features.home.components.organisms.ReadingYearsLayout
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.ReadingStatus
import org.junit.Assert.assertEquals
import org.junit.Test

/** The years the statistics show before « Voir plus »: whole years, while the covers before them stay under eighty. */
class ReadingYearsGridTest {
    private fun years(vararg counts: Int): List<ReadingYear> = counts.mapIndexed { index, count ->
        val year = 2026 - index
        ReadingYear(year, count, (0 until count).map { Book(id = "$year-$it", title = "Livre", authors = emptyList(), status = ReadingStatus.READ) })
    }

    @Test
    fun `a year starting under eighty is shown whole`() {
        assertEquals(2, ReadingYearsLayout.shownCount(years(79, 20, 5), 1))
        assertEquals(3, ReadingYearsLayout.shownCount(years(40, 20, 25, 3), 1))
        assertEquals(6, ReadingYearsLayout.shownCount(years(15, 15, 15, 15, 15, 15), 1))
        assertEquals(3, ReadingYearsLayout.shownCount(years(56, 21, 4, 1, 1), 1))
    }

    @Test
    fun `the second year is always there`() {
        assertEquals(2, ReadingYearsLayout.shownCount(years(63, 63, 10), 1))
        assertEquals(3, ReadingYearsLayout.shownCount(years(63, 63, 10), 2))
    }

    @Test
    fun `voir plus adds the next page`() {
        assertEquals(5, ReadingYearsLayout.shownCount(years(56, 21, 4, 1, 1), 2))
        assertEquals(4, ReadingYearsLayout.shownCount(years(50, 50, 50, 50, 50), 2))
        assertEquals(0, ReadingYearsLayout.shownCount(emptyList(), 1))
    }
}
