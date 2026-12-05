package com.polyforms.shiori.shared.components.organisms

import androidx.compose.foundation.background
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.BookFormat
import com.polyforms.shiori.shared.CoverImage
import com.polyforms.shiori.shared.components.atoms.AudiobookBadge
import com.polyforms.shiori.shared.components.styles.Shiori
import kotlin.math.max
import kotlin.math.min
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.foundation.layout.Row
import com.polyforms.shiori.DebugFixtures
import com.polyforms.shiori.PreviewSurface

/** A hue drawn from the title, stable across launches: the placeholder's colour. */
private val Book.coverHue: Float
    get() {
        var hash = 5381UL
        for (scalar in title.codePoints()) hash = hash * 33UL + scalar.toULong()
        return (hash % 360UL).toFloat()
    }

val Book.coverTint: Color get() = Color.hsv(coverHue, 0.45f, 0.55f)

fun Book.coverGround(dark: Boolean): Color {
    val hue = (coverHue + 30f) % 360f
    return if (dark) Color.hsv(hue, 0.5f, 0.3f) else Color.hsv(hue, 0.42f, 0.42f)
}

/**
 * A book's cover at a width, 2:3, rounded in proportion; the typographic placeholder when there
 * is no cover or it fails to load. A recording wears the headphones badge.
 */
@Composable
fun BookCover(
    book: Book,
    width: Dp = 56.dp,
    modifier: Modifier = Modifier,
    showsFormatBadge: Boolean = true,
    formatBadgeSize: Dp? = null,
    coverOpacity: Float = 1f,
    minHeight: Dp? = null,
    cornerRadius: Dp? = null,
    showsPlaceholderAuthor: Boolean = true,
    isBound: Boolean = false,
    /**
     * The bands of the stand-in something else covers, as a friend's pill across a poster's top and
     * its line at the foot. Set, the title and the author move to the free band between them,
     * centred, the author dropped when it does not fit; null keeps the title at the top.
     */
    placeholderBand: PlaceholderBand? = null,
) {
    val height = max(width.value * 1.5f, minHeight?.value ?: 0f).dp
    val radius = cornerRadius ?: (width * if (isBound) 0.02f else 0.07f)
    val shape = RoundedCornerShape(radius)
    val colors = Shiori.colors
    Box(modifier.size(width, height)) {
        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer { alpha = coverOpacity }
                .clip(shape)
                .border(0.5.dp, colors.separator, shape),
        ) {
            val url = book.coverURL
            if (url != null) {
                CoverImage(
                    url,
                    Modifier.fillMaxSize(),
                    loading = { Box(Modifier.fillMaxSize().background(colors.quaternaryLabel)) },
                    fallback = { CoverPlaceholder(book, width, showsPlaceholderAuthor, placeholderBand) },
                )
            } else {
                CoverPlaceholder(book, width, showsPlaceholderAuthor, placeholderBand)
            }
            if (isBound) BindingRelief()
        }
        if (showsFormatBadge && book.format == BookFormat.AUDIOBOOK) {
            val size = formatBadgeSize ?: max(16f, width.value * 0.32f).dp
            Box(Modifier.align(Alignment.TopEnd).offset(x = size * 0.3f, y = -size * 0.3f).zIndex(1f)) {
                AudiobookBadge(size)
            }
        }
    }
}

/** The top and bottom of a stand-in that something else covers. */
data class PlaceholderBand(val top: Dp, val bottom: Dp)

@Composable
private fun CoverPlaceholder(book: Book, width: Dp, showsAuthor: Boolean, band: PlaceholderBand?) {
    val authorLine = book.authors.joinToString(", ")
    val density = LocalDensity.current
    fun fitted(text: String, largest: Float, smallest: Float, longWordFloor: Float, shrink: Float): Float {
        val byLength = min(largest, max(smallest, largest - shrink * text.length))
        val longest = text.split(" ").maxOfOrNull { it.length }?.coerceAtLeast(1) ?: 1
        val byWord = width.value * 0.84f / (longest * 0.62f)
        return min(width.value * byLength, max(byWord, width.value * longWordFloor))
    }
    val titleSize = with(density) { fitted(book.title, 0.22f, 0.155f, 0.12f, 0.0046f).dp.toSp() }
    val authorSize = with(density) { fitted(authorLine, 0.13f, 0.105f, 0.09f, 0.001f).dp.toSp() }
    val titleStyle = TextStyle(fontSize = titleSize, fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Serif, color = Color.White, lineHeight = titleSize * 1.1f)
    val authorStyle = TextStyle(
        fontSize = authorSize,
        fontWeight = FontWeight.Bold,
        fontFamily = FontFamily.Serif,
        color = Color.White,
        shadow = Shadow(Color.Black.copy(alpha = 0.3f), Offset(0f, 1f), 2f),
    )
    Box(
        Modifier.fillMaxSize().background(
            Brush.linearGradient(listOf(book.coverTint, book.coverTint.copy(alpha = 0.65f))),
        ),
    ) {
        if (band != null) {
            BandPrint(book.title, authorLine.takeIf { showsAuthor }.orEmpty(), titleStyle, authorStyle, width, band)
        } else Column(
            Modifier.fillMaxSize().padding(horizontal = width * 0.08f, vertical = width * 0.12f),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(width * 0.06f),
        ) {
            Text(
                book.title,
                style = titleStyle,
                textAlign = TextAlign.Center,
                maxLines = 8,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.weight(1f))
            if (showsAuthor && authorLine.isNotEmpty()) {
                Text(
                    authorLine,
                    style = authorStyle,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/**
 * The print in a band left free: the title, then the author under it when the band holds both, as
 * on a title page.
 */
@Composable
private fun BandPrint(title: String, author: String, titleStyle: TextStyle, authorStyle: TextStyle, width: Dp, band: PlaceholderBand) {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    BoxWithConstraints(
        Modifier.fillMaxSize().padding(top = band.top, bottom = band.bottom).padding(horizontal = width * 0.08f),
        contentAlignment = Alignment.Center,
    ) {
        val spacing = width * 0.06f
        val fitsAuthor = author.isNotEmpty() && with(density) {
            val textWidth = constraints.maxWidth
            val titleHeight = measurer.measure(title, titleStyle, maxLines = 3, constraints = Constraints(maxWidth = textWidth)).size.height
            val authorHeight = measurer.measure(author, authorStyle, maxLines = 2, constraints = Constraints(maxWidth = textWidth)).size.height
            titleHeight + spacing.roundToPx() + authorHeight <= constraints.maxHeight
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(spacing)) {
            Text(title, style = titleStyle, textAlign = TextAlign.Center, maxLines = 3, overflow = TextOverflow.Ellipsis)
            if (fitsAuthor) Text(author, style = authorStyle, textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** The hinge pressed into a paperback's front board, at its left edge. */
@Composable
private fun BindingRelief() {
    Box(
        Modifier.fillMaxSize().background(
            Brush.horizontalGradient(
                0f to Color.Black.copy(alpha = 0.42f),
                0.012f to Color.Black.copy(alpha = 0.12f),
                0.022f to Color.White.copy(alpha = 0.28f),
                0.036f to Color.White.copy(alpha = 0.06f),
                0.05f to Color.Black.copy(alpha = 0.26f),
                0.075f to Color.Black.copy(alpha = 0.06f),
                0.11f to Color.White.copy(alpha = 0.08f),
                0.3f to Color.Transparent,
                0.94f to Color.Transparent,
                1f to Color.Black.copy(alpha = 0.12f),
            ),
        ),
    )
}

@Preview(showBackground = true)
@Composable
private fun BookCoverPreview() = PreviewSurface {
    Row(Modifier.padding(16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        BookCover(DebugFixtures.reading[0])
        BookCover(DebugFixtures.reading[1])
        BookCover(DebugFixtures.reading[0].copy(coverURL = null))
    }
}

@Preview(showBackground = true)
@Composable
private fun BookCoverUnderPillPreview() = PreviewSurface {
    Row(Modifier.padding(16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        BookCover(DebugFixtures.reading[0].copy(coverURL = null), 102.dp, placeholderBand = PlaceholderBand(34.dp, 34.dp))
        BookCover(DebugFixtures.reading[1].copy(coverURL = null), 102.dp, placeholderBand = PlaceholderBand(34.dp, 10.dp))
    }
}
