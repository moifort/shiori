package com.polyforms.shiori.shared

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The edition a scan's review proposes: the cover's language, checked against the ISBN's registration group, the app's only when the cover said nothing. */
class BookLanguageTest {
    @Test
    fun `an English cover stays English in a French app`() {
        // 2026-12-06: Backyard Starship, scanned in English with no ISBN, went to the wishlist as a French book.
        assertEquals(BookLanguage.EN, BookLanguage.presumed(BookLanguage.EN, app = BookLanguage.FR))
        assertEquals(BookLanguage.EN, BookLanguage.presumed(BookLanguage.EN, "9781035057795", BookLanguage.FR))
    }

    @Test
    fun `a French ISBN overrides an English title`() {
        // « Blood of Hercules » keeps its English title on its 978-2 edition.
        assertEquals(BookLanguage.FR, BookLanguage.presumed(BookLanguage.EN, "9782386432255", BookLanguage.FR))
        assertEquals(BookLanguage.FR, BookLanguage.presumed(BookLanguage.EN, "979-10-1234-567-8", BookLanguage.FR))
    }

    @Test
    fun `a cover that said nothing is in the app's language`() {
        assertEquals(BookLanguage.FR, BookLanguage.presumed(null, "9780553380958", BookLanguage.FR))
    }

    @Test
    fun `a language the review does not offer is kept`() {
        assertEquals(BookLanguage.JA, BookLanguage.presumed(BookLanguage.JA, "9782505000000", BookLanguage.FR))
    }

    @Test
    fun `an ISBN outside the French and English groups says nothing`() {
        assertNull(BookLanguage.registered("9783596000000"))
        assertNull(BookLanguage.registered(null))
        assertNull(BookLanguage.registered("97822"))
    }

    // 2026-12-11: a Serbian shelf came back Spanish and French, the list carrying no Serbian. Every
    // ISO 639-1 language now has its case, mapped to the schema's by name.
    @Test
    fun `every schema language has its domain twin`() {
        val schema = com.polyforms.shiori.graphql.type.BookLanguage.entries.filter { it.name != "UNKNOWN__" }
        for (language in schema) assertEquals(language.name, language.asDomain?.name)
        assertEquals(schema.size, BookLanguage.entries.size)
    }

    @Test
    fun `a language is named by the system and tagged by its code`() {
        assertEquals("SR", BookLanguage.SR.code)
        org.junit.Assert.assertNotEquals("SR", BookLanguage.SR.label)
        org.junit.Assert.assertTrue(BookLanguage.HR.label.first().isUpperCase())
    }
}
