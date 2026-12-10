package com.polyforms.shiori.features.discover.components.molecules

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.DebugFixtures
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.discover.Suggestion
import com.polyforms.shiori.features.discover.SuggestionReference
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.organisms.BookCover
import com.polyforms.shiori.shared.components.styles.Shiori

private val COVER_WIDTH = 38.dp

/** How far the second cover sits right of the first, tilted behind it. */
private val STACK_OFFSET = 6.dp

/** What the why line says, apart from its drawing: the iOS `SuggestionWhyLine`'s statics. */
object SuggestionWhy {
    /** The titles the sentence names, two at most, and how many it only counts. */
    fun named(titles: List<String>): Pair<List<String>, Int> {
        val shown = titles.take(2)
        return shown to titles.size - shown.size
    }

    /** The model's "comme Gagner la guerre", set as a sentence; else the reason. */
    fun fallback(short: String, reason: String): String {
        val trimmed = short.trim()
        if (trimmed.isEmpty()) return reason
        return trimmed.replaceFirstChar { it.uppercase() }
    }
}

/**
 * Why a suggestion was chosen, at a glance, under its title in the home's hero: the reader's own
 * covers, small and stacked as the page's "Pourquoi ce livre" card sets them, and beside them one
 * sentence, "Parce que vous avez aimé" and the names of the books it draws on, centred against the
 * covers. It stays within the cover's height, so the discovery page is no taller than the hero's
 * other pages.
 *
 * With no reference matched back to the library, its "comme …" line stands in; with neither, the
 * reason, cut to three lines. The iOS `SuggestionWhyLine`.
 */
@Composable
fun SuggestionWhyLine(suggestion: Suggestion, modifier: Modifier = Modifier) {
    val references = suggestion.references
    if (references.isEmpty()) {
        Text(
            SuggestionWhy.fallback(suggestion.short, suggestion.reason),
            modifier,
            style = Shiori.type.subheadline,
            color = Color.White.copy(alpha = 0.85f),
            maxLines = 3,
            overflow = TextOverflow.Ellipsis,
        )
        return
    }
    val covers = references.filter { it.coverURL != null }.take(2)
    val (titles, others) = SuggestionWhy.named(references.map { it.title })
    val names = when {
        titles.size == 1 -> titles[0]
        others == 0 -> L("%@ et %@", titles[0], titles[1])
        else -> L("%@ et %@ +%lld", titles[0], titles[1], others)
    }
    val sentence = L("Parce que vous avez aimé %@", names)
    // The titles in semibold and brighter than the sentence around them.
    val text = buildAnnotatedString {
        append(sentence)
        var from = 0
        titles.forEach { title ->
            val at = sentence.indexOf(title, from)
            if (at >= 0) {
                addStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = Color.White.copy(alpha = 0.95f)), at, at + title.length)
                from = at + title.length
            }
        }
    }
    Row(
        modifier.semantics(mergeDescendants = true) { contentDescription = sentence },
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (covers.isNotEmpty()) CoverStack(covers)
        Text(
            text,
            Modifier.weight(1f).clearAndSetSemantics {},
            style = Shiori.type.footnote,
            color = Color.White.copy(alpha = 0.7f),
            maxLines = 4,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** The reader's covers, two at most, the first in front, the second tilted behind it. */
@Composable
private fun CoverStack(covers: List<SuggestionReference>) {
    val stacked = covers.size > 1
    Box(
        Modifier.size(COVER_WIDTH + if (stacked) STACK_OFFSET else 0.dp, COVER_WIDTH * 1.5f + if (stacked) 5.dp else 0.dp).clearAndSetSemantics {},
    ) {
        covers.withIndex().reversed().forEach { (index, reference) ->
            val front = index == 0
            Box(
                Modifier
                    .offset(x = if (front) 0.dp else STACK_OFFSET, y = if (front && stacked) 5.dp else 0.dp)
                    .rotate(if (front) 0f else 6f)
                    .shadow(5.dp),
            ) {
                BookCover(reference.cover, COVER_WIDTH, showsFormatBadge = false)
                // A touch darker behind, as iOS's brightness −0.12.
                if (!front) Box(Modifier.size(COVER_WIDTH, COVER_WIDTH * 1.5f).background(Color.Black.copy(alpha = 0.12f)))
            }
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun SuggestionWhyLinePreview() = PreviewSurface(dark = true) {
    Column(Modifier.background(Color.Black).padding(20.dp).width(220.dp), verticalArrangement = Arrangement.spacedBy(24.dp)) {
        DebugFixtures.discoveries.suggestions.forEach { SuggestionWhyLine(it) }
    }
}
