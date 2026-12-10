package com.polyforms.shiori.features.discover

import com.polyforms.shiori.features.discover.components.molecules.SuggestionWhy
import org.junit.Assert.assertEquals
import org.junit.Test

/** What the home's discovery says of why it was chosen: the iOS `SuggestionWhyLineTests`. */
class SuggestionWhyLineTest {
    @Test
    fun `the short line is set as a sentence`() {
        assertEquals("Comme Gagner la guerre", SuggestionWhy.fallback("comme Gagner la guerre", "…"))
    }

    @Test
    fun `with no short line the reason stands in`() {
        assertEquals("Une raison.", SuggestionWhy.fallback("  ", "Une raison."))
    }

    @Test
    fun `the sentence names two titles and counts the others`() {
        assertEquals(listOf("Blood Song", "La Première Loi") to 1, SuggestionWhy.named(listOf("Blood Song", "La Première Loi", "Gagner la guerre")))
    }

    @Test
    fun `a single title is named alone`() {
        assertEquals(listOf("Blood Song") to 0, SuggestionWhy.named(listOf("Blood Song")))
    }
}
