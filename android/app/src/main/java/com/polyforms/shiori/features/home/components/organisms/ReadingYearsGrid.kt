package com.polyforms.shiori.features.home.components.organisms

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import com.polyforms.shiori.shared.components.styles.ActionButton
import com.polyforms.shiori.shared.components.styles.ActionFill
import com.polyforms.shiori.shared.components.styles.Symbol
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.home.HomeFixtures
import com.polyforms.shiori.features.home.ReadingYear
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.LocalCoverMaxPixelSize
import com.polyforms.shiori.shared.components.organisms.BookCover
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.plainClickable
import com.polyforms.shiori.shared.grouped

/** The grid's measures, shared with its placeholder. */
object ReadingYearsLayout {
    const val COLUMNS = 9
    val spacing = 4.dp

    /** About the covers a page of years holds before « Voir plus ». */
    const val COVERS_PER_PAGE = 80

    /**
     * How many of `years` the first `pages` pages hold: a year joins a page while the covers before
     * it stay under [COVERS_PER_PAGE], whole even when it runs past them. A year holds 63 covers at
     * most, so the first page always shows two years when there are two.
     */
    fun shownCount(years: List<ReadingYear>, pages: Int): Int {
        var page = 1
        var covers = 0
        years.forEachIndexed { index, year ->
            if (covers >= COVERS_PER_PAGE) {
                page += 1
                covers = 0
                if (page > pages) return index
            }
            covers += year.books.size
        }
        return years.size
    }
}

/**
 * Every year read as the covers of its books, nine to a row, the latest year first: the figure
 * beside it, the covers drawing how big it was. The years past stand a little dimmer than the
 * running one.
 *
 * Each year shows all its books; the years are added, the latest first, while the covers already
 * shown stay under eighty: the year that starts below the line is shown whole, past it if need be.
 * « Voir plus » adds the next years by the same measure.
 *
 * Plain thumbnails, decoded at the size they are drawn: a few dozen of them cost no more to
 * scroll than a library row.
 */
@Composable
fun ReadingYearsGrid(years: List<ReadingYear>, currentYear: Int, modifier: Modifier = Modifier, onOpen: (Book) -> Unit) {
    CompositionLocalProvider(LocalCoverMaxPixelSize provides 120) {
        BoxWithConstraints(modifier.fillMaxWidth()) {
            val grid = maxWidth - 72.dp
            val tile = maxOf(0.dp, (grid - ReadingYearsLayout.spacing * (ReadingYearsLayout.COLUMNS - 1)) / ReadingYearsLayout.COLUMNS)
            var pages by rememberSaveable { mutableIntStateOf(1) }
            val shown = ReadingYearsLayout.shownCount(years, pages)
            Column(Modifier.animateContentSize(spring(dampingRatio = 0.9f, stiffness = Spring.StiffnessMediumLow)), verticalArrangement = Arrangement.spacedBy(22.dp)) {
                years.take(shown).forEach { year -> key(year.year) { YearRow(year, year.year == currentYear, tile, onOpen) } }
                if (shown < years.size) {
                    ActionButton({ pages += 1 }, Modifier.padding(start = 72.dp).offset(y = (-8).dp), fill = ActionFill.GLASS, height = 32.dp) {
                        Text(L("Voir plus"), style = Shiori.type.subheadline.copy(fontWeight = FontWeight.SemiBold), color = LocalContentColor.current, maxLines = 1)
                        Icon(Symbol("chevron.down"), null, Modifier.size(11.dp).graphicsLayer { alpha = 0.7f }, tint = LocalContentColor.current)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun YearRow(year: ReadingYear, isCurrent: Boolean, tile: androidx.compose.ui.unit.Dp, onOpen: (Book) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        YearFigure(year.count, year.year, isCurrent, Modifier.width(60.dp))
        Column(Modifier.graphicsLayer { alpha = if (isCurrent) 1f else 0.8f }, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(ReadingYearsLayout.spacing),
                verticalArrangement = Arrangement.spacedBy(ReadingYearsLayout.spacing),
                maxItemsInEachRow = ReadingYearsLayout.COLUMNS,
            ) {
                year.books.forEach { book ->
                    BookCover(
                        book,
                        tile,
                        Modifier.plainClickable { onOpen(book) }.semantics { contentDescription = book.title },
                        showsFormatBadge = false,
                        cornerRadius = 2.dp,
                    )
                }
            }
            val more = year.count - year.books.size
            if (more > 0) {
                Text(if (more == 1) L("et 1 autre") else L("et %lld autres", more), style = Shiori.type.caption, color = Color.White.copy(alpha = 0.6f))
            }
        }
    }
}

@Composable
private fun YearFigure(count: Int, year: Int, isCurrent: Boolean, modifier: Modifier = Modifier, faded: Boolean = false) {
    Column(modifier) {
        Text(
            count.grouped(),
            style = (if (isCurrent) Shiori.type.title else Shiori.type.title2).copy(fontWeight = FontWeight.Black),
            color = Color.White.copy(alpha = if (faded) 0.35f else 1f),
        )
        Text(
            year.toString(),
            style = Shiori.type.caption.copy(fontWeight = FontWeight.SemiBold, letterSpacing = 0.5.sp),
            color = Color.White.copy(alpha = 0.7f),
        )
    }
}

/** The section's place for a reader who has finished nothing yet: the year's row of empty covers, and what will fill it. */
@Composable
fun ReadingYearsPlaceholder(currentYear: Int, modifier: Modifier = Modifier) {
    Row(modifier.semantics(mergeDescendants = true) {}, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        YearFigure(0, currentYear, isCurrent = true, modifier = Modifier.width(60.dp), faded = true)
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(ReadingYearsLayout.spacing)) {
                repeat(ReadingYearsLayout.COLUMNS) {
                    androidx.compose.foundation.layout.Box(
                        Modifier.weight(1f).aspectRatio(2f / 3f).background(Color.White.copy(alpha = 0.08f), RoundedCornerShape(2.dp)),
                    )
                }
            }
            Text(L("Chaque livre terminé y pose sa couverture."), style = Shiori.type.footnote, color = Color.White.copy(alpha = 0.6f))
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun ReadingYearsGridPreview() = PreviewSurface(dark = true) {
    Column(Modifier.background(Color.Black).padding(20.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
        ReadingYearsGrid(HomeFixtures.readingYears, 2026) {}
        ReadingYearsPlaceholder(2026)
    }
}
