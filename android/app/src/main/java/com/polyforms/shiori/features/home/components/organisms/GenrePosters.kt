package com.polyforms.shiori.features.home.components.organisms

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.polyforms.shiori.DebugFixtures
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.home.Dashboard
import com.polyforms.shiori.features.home.HomeFixtures
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.book.PosterCover
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.Symbol
import com.polyforms.shiori.shared.components.styles.plainClickable
import com.polyforms.shiori.shared.grouped

private val POSTER_WIDTH = 132.dp

/**
 * The genres read as posters, the most read first: each the cover of the last book of its genre,
 * its count large in the blur of the foot, a dot of the genre's colour beside its name. The whole
 * rail opens the genres page.
 */
@Composable
fun GenrePosters(
    genres: List<Dashboard.GenreSlice>,
    /** The books read, the last finished first: where each genre finds its cover. */
    books: List<Book>,
    modifier: Modifier = Modifier,
    /** Null on a friend's page: the genres page is the reader's own, so the posters are shown, not tapped. */
    onOpen: (() -> Unit)?,
) {
    val palette = DashboardPalette.genres
    val others = DashboardPalette.others
    LazyRow(modifier, contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        itemsIndexed(genres, key = { _, slice -> slice.genre?.name ?: "others" }) { index, slice ->
            // The colour the genres chart gave it: the shipped palette, by rank.
            val color = if (slice.genre == null) others else palette[index % palette.size]
            Box(Modifier.then(if (onOpen != null) Modifier.plainClickable(onClick = onOpen) else Modifier).semantics(mergeDescendants = true) {}) {
                PosterCover(cover(slice, genres, books), "", width = POSTER_WIDTH, showsEditionTags = false, meltsFoot = true)
                Column(Modifier.align(Alignment.BottomStart).padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    val shadow = Shadow(Color.Black.copy(alpha = 0.4f), Offset.Zero, 8f)
                    Text(slice.count.grouped(), style = Shiori.type.title.copy(fontSize = 34.sp, fontWeight = FontWeight.Black, shadow = shadow), color = Color.White)
                    Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(8.dp).background(color, CircleShape))
                        Text(
                            name(slice),
                            style = Shiori.type.footnote.copy(fontWeight = FontWeight.SemiBold, shadow = shadow),
                            color = Color.White,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

private fun name(slice: Dashboard.GenreSlice): String = slice.genre?.label ?: L("Autres")

/**
 * The last book read of the genre with a cover, else its last book; for "Autres", of the genres
 * not named. None at all leaves a stand-in printed with the genre's name.
 */
private fun cover(slice: Dashboard.GenreSlice, genres: List<Dashboard.GenreSlice>, books: List<Book>): Book {
    val named = genres.mapNotNull { it.genre }.toSet()
    val ofGenre = books.filter { book ->
        val genre = slice.genre
        if (genre != null) book.genre == genre else book.genre?.let { it !in named } ?: true
    }
    return ofGenre.firstOrNull { it.coverURL != null }
        ?: ofGenre.firstOrNull()
        ?: Book(id = "genre-${slice.genre?.name ?: "others"}", title = name(slice), authors = emptyList(), status = ReadingStatus.READ)
}

/** The rail's place for a reader who has finished nothing yet. */
@Composable
fun GenrePostersPlaceholder(modifier: Modifier = Modifier) {
    Column(modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            repeat(3) {
                Box(
                    Modifier.size(POSTER_WIDTH, POSTER_WIDTH * 1.5f).background(Color.White.copy(alpha = 0.08f), RoundedCornerShape(8.dp)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Symbol("book.pages"), null, Modifier.size(26.dp), tint = Color.White.copy(alpha = 0.3f))
                }
            }
        }
        Text(
            L("Terminez un livre pour voir vos genres."),
            style = Shiori.type.subheadline,
            color = Color.White.copy(alpha = 0.6f),
            modifier = Modifier.padding(horizontal = 20.dp),
        )
    }
}

@Preview(showBackground = true)
@Composable
private fun GenrePostersPreview() = PreviewSurface(dark = true) {
    Column(Modifier.background(Color.Black).padding(vertical = 20.dp), verticalArrangement = Arrangement.spacedBy(30.dp)) {
        GenrePosters(DebugFixtures.dashboard.genres, HomeFixtures.readingYears.flatMap { it.books }) {}
        GenrePostersPlaceholder()
    }
}
