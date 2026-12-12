package com.polyforms.shiori.shared

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate

/** One caption under every cover: the month alone for the coming one of its name, with its year when it is a later one or a past year's. */
class ReleaseDateCaptionTest {
    private val today = LocalDate.of(2026, 12, 11)

    private fun caption(date: String) = ReleaseDateText.short(date, today)

    private fun monthWide(year: Int, month: Int) =
        LocalDate.of(year, month, 1).format(java.time.format.DateTimeFormatter.ofPattern("LLLL", java.util.Locale.getDefault()))

    @Test
    fun theComingMonthOfItsNameStandsAlone() {
        assertEquals(monthWide(2027, 1), caption("2027-01"))
        assertEquals(monthWide(2027, 11), caption("2027-11"))
        assertEquals(monthWide(2026, 12), caption("2026-12"))
    }

    @Test
    fun aLaterOneOrAPastYearsCarriesItsYear() {
        assertEquals(DateText.monthShortYear(LocalDate.of(2027, 12, 1)), caption("2027-12"))
        assertEquals(DateText.monthShortYear(LocalDate.of(2028, 1, 1)), caption("2028-01"))
        assertEquals(DateText.monthShortYear(LocalDate.of(2025, 10, 1)), caption("2025-10"))
    }

    @Test
    fun aDayFollowsTheSameRule() {
        assertEquals(DateText.dayMonthShort(LocalDate.of(2027, 1, 14)), caption("2027-01-14"))
        assertEquals(DateText.dayMonthShort(LocalDate.of(2026, 3, 2)), caption("2026-03-02"))
        assertEquals(DateText.dayMonthShortYear(LocalDate.of(2028, 1, 14)), caption("2028-01-14"))
    }

    @Test
    fun aYearAloneStaysAYear() {
        assertEquals("2027", caption("2027"))
    }
}
