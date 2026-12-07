package com.polyforms.shiori.features.home.components.pages

import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextStyle
import com.polyforms.shiori.shared.components.styles.reduceMotion
import kotlinx.coroutines.delay
import kotlin.math.pow
import kotlin.math.roundToInt
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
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
import com.polyforms.shiori.features.home.ReadingYear
import com.polyforms.shiori.features.home.components.organisms.GenrePosters
import com.polyforms.shiori.features.home.components.organisms.GenrePostersPlaceholder
import com.polyforms.shiori.features.home.components.organisms.ReadingYearsGrid
import com.polyforms.shiori.features.home.components.organisms.ReadingYearsPlaceholder
import com.polyforms.shiori.features.home.components.organisms.StatisticsChart
import com.polyforms.shiori.features.home.components.organisms.StatisticsWall
import com.polyforms.shiori.features.library.LibraryFilter
import com.polyforms.shiori.features.library.LibraryRequest
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.CoverEffect
import com.polyforms.shiori.shared.CoverEffectImage
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.account.AccountAvatar
import com.polyforms.shiori.shared.account.AvatarColor
import com.polyforms.shiori.shared.components.styles.ActionButton
import com.polyforms.shiori.shared.components.styles.ActionFill
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.ShioriTheme
import com.polyforms.shiori.shared.components.styles.Symbol
import com.polyforms.shiori.shared.components.styles.plainClickable
import com.polyforms.shiori.shared.grouped
import com.polyforms.shiori.shared.platform.pageEndRoom

private enum class YearsState { PLACEHOLDER, LOADING, SHOWN }

/** Everything the statistics page can ask for. */
sealed interface StatisticsAction {
    data class ShowLibrary(val request: LibraryRequest) : StatisticsAction
    data object OpenGenres : StatisticsAction
    data class OpenBook(val book: Book) : StatisticsAction
}

/** The friend a statistics page belongs to, as their tag draws them. */
data class StatisticsOwner(val name: String, val avatar: AccountAvatar)

/**
 * The library's figures in full, behind the line of figures under the home screen's hero, drawn as
 * the home and the book pages are now: the covers read laid as a wall, the books read and the two
 * shelves on its blur; the year's figure, its record and its bars; every year as the covers of its
 * books; the genres as posters. Each figure opens the list it counts. Stateless: the years come
 * from the screen, null while they load.
 */
@Composable
fun StatisticsPage(
    dashboard: Dashboard,
    /** The years read, a cover per book. Null while they are fetched: the wall stands as its shapes, the years' place is left empty. */
    years: List<ReadingYear>?,
    /**
     * Whose statistics these are: null for the reader's own, a friend for theirs, worked out from
     * the books they share. A friend's page opens neither their favourites nor the genres, which
     * are the reader's own screens; its screen wears their tag in the bar.
     */
    friend: StatisticsOwner? = null,
    onAction: (StatisticsAction) -> Unit,
) {
    val hasRead = dashboard.readCount > 0
    val booksRead = years?.flatMap { it.books } ?: emptyList()
    // Drawn dark in either appearance, as iOS forces the dark scheme on it.
    ShioriTheme(dark = true) {
        Column(
            Modifier.fillMaxSize().background(Color.Black).verticalScroll(rememberScrollState()).padding(bottom = pageEndRoom() + 32.dp),
        ) {
            // The wall runs up under the status bar and the back button's glass.
            StatisticsWall(booksRead.mapNotNull { it.coverURL }) { Hero(dashboard, hasRead, friend, onAction) }
            Box(Modifier.padding(top = 24.dp)) {
                booksRead.firstNotNullOfOrNull { it.coverURL }?.let { Tint(it) }
                StatisticsChart(
                    dashboard.currentYear,
                    dashboard.booksPerYear,
                    dashboard.pagesPerMonth,
                    dashboard.hoursPerMonth,
                    dashboard.hasAudiobooks,
                    dashboard.hasPrintedBooks,
                )
            }
            // A failed fetch leaves the years out rather than a title alone.
            if (!hasRead || years?.isEmpty() != true) Column(Modifier.padding(top = 44.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Header(L("Livres lus, année par année"))
                val state = when {
                    !hasRead -> YearsState.PLACEHOLDER
                    years == null -> YearsState.LOADING
                    else -> YearsState.SHOWN
                }
                AnimatedContent(state, Modifier.padding(horizontal = 20.dp), transitionSpec = { fadeIn() togetherWith fadeOut() }, label = "years") { shown ->
                    when (shown) {
                        YearsState.PLACEHOLDER -> ReadingYearsPlaceholder(dashboard.currentYear)
                        YearsState.LOADING -> Box(Modifier.fillMaxWidth().heightIn(min = 120.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Color.White) }
                        YearsState.SHOWN -> ReadingYearsGrid(years ?: emptyList(), dashboard.currentYear) { onAction(StatisticsAction.OpenBook(it)) }
                    }
                }
            }
            Column(Modifier.padding(top = 40.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                val openGenres = if (friend == null) ({ onAction(StatisticsAction.OpenGenres) }) else null
                Header(L("Genres lus"), openGenres)
                if (dashboard.genres.isEmpty()) {
                    GenrePostersPlaceholder()
                } else {
                    GenrePosters(dashboard.genres, booksRead, onOpen = openGenres)
                }
            }
        }
    }
}

@Composable
private fun Hero(dashboard: Dashboard, hasRead: Boolean, friend: StatisticsOwner?, onAction: (StatisticsAction) -> Unit) {
    Column {
        Text(
            L("Statistiques").uppercase(),
            style = Shiori.type.caption.copy(fontWeight = FontWeight.SemiBold, letterSpacing = 0.5.sp),
            color = Color.White.copy(alpha = 0.8f),
        )
        if (hasRead) {
            Row(
                Modifier.plainClickable { onAction(StatisticsAction.ShowLibrary(LibraryRequest(filter = LibraryFilter.Status(ReadingStatus.READ)))) },
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                // The year's books, as the chart's headline and its last bar count them: the list behind it holds every year's.
                val year = dashboard.currentYear.toString()
                CountUp(
                    dashboard.readThisYear,
                    Shiori.type.largeTitle.copy(fontSize = 64.sp, lineHeight = 70.sp, fontWeight = FontWeight.Black),
                    Color.White.copy(alpha = if (dashboard.readThisYear == 0) 0.35f else 1f),
                )
                Text(
                    if (dashboard.readThisYear > 1) L("livres lus en %@", year) else L("livre lu en %@", year),
                    style = Shiori.type.title2.copy(fontWeight = FontWeight.Bold),
                    color = Color.White,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Icon(Symbol("chevron.right"), null, Modifier.size(17.dp), tint = Color.White.copy(alpha = 0.7f))
            }
        } else {
            Text(L("Aucun livre lu"), style = Shiori.type.largeTitle.copy(fontWeight = FontWeight.Black), color = Color.White, modifier = Modifier.padding(top = 4.dp))
            Text(
                if (friend == null) L("Terminez un livre : sa couverture prendra place ici.") else L("Rien de terminé parmi ses livres partagés."),
                style = Shiori.type.subheadline,
                color = Color.White.copy(alpha = 0.85f),
                modifier = Modifier.padding(top = 2.dp),
            )
        }
        Row(Modifier.padding(top = if (hasRead) 10.dp else 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val favorites = dashboard.favoriteCount
            // A friend's favourites are a figure, not a list: shown at full strength, as the pile beside it, but not tapped.
            Pill(
                if (favorites > 0) L("%lld favoris", favorites) else L("– favoris"),
                "heart.fill",
                enabled = friend != null || favorites > 0,
                inert = friend != null,
            ) { onAction(StatisticsAction.ShowLibrary(LibraryRequest(filter = LibraryFilter.Favorites))) }
            Pill(
                if (friend == null) L("%lld sur la pile", dashboard.toReadCount) else L("%lld sur sa pile", dashboard.toReadCount),
                "bookmark.fill",
                enabled = dashboard.toReadCount > 0,
            ) {
                onAction(StatisticsAction.ShowLibrary(LibraryRequest(filter = LibraryFilter.Status(ReadingStatus.TO_READ))))
            }
        }
    }
}

/**
 * A figure that counts up to its value when it appears, slowing as it arrives, and stands at a new
 * value afterwards. Under "Remove animations" it stands at its value at once.
 */
@Composable
private fun CountUp(value: Int, style: TextStyle, color: Color) {
    val still = reduceMotion()
    var shown by remember { mutableIntStateOf(0) }
    var counted by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        if (still || value <= 0) {
            counted = true
            return@LaunchedEffect
        }
        val beats = minOf(value, 28)
        for (beat in 1..beats) {
            // Ease-out: quick at first, each beat a little longer.
            val progress = beat.toDouble() / beats
            shown = (value * (1 - (1 - progress).pow(2))).roundToInt()
            delay(18L + (34 * progress).toLong())
        }
        counted = true
    }
    val figure = if (counted) value else shown
    Text(figure.grouped(), style = style.copy(fontFeatureSettings = "tnum"), color = color, modifier = Modifier.clearAndSetSemantics { contentDescription = value.grouped() })
}

/** A shelf the hero opens: its count, and the chevron of a list behind it. */
@Composable
private fun Pill(title: String, symbol: String, enabled: Boolean, inert: Boolean = false, onClick: () -> Unit) {
    ActionButton(onClick, fill = ActionFill.GLASS, height = 40.dp, enabled = enabled, inert = inert) {
        Icon(Symbol(symbol), null, Modifier.size(15.dp), tint = LocalContentColor.current)
        Text(title, style = Shiori.type.subheadline.copy(fontWeight = FontWeight.SemiBold), color = LocalContentColor.current, maxLines = 1)
        if (enabled && !inert) Icon(Symbol("chevron.right"), null, Modifier.size(11.dp).graphicsLayer { alpha = 0.7f }, tint = LocalContentColor.current)
    }
}

/**
 * The colours of the last book read under the figures, faded in from the wall's black foot and
 * out again: one cover blurred once, as a hero's.
 */
@Composable
private fun Tint(url: String) {
    Box(
        Modifier
            .fillMaxWidth()
            .height(380.dp)
            .offset(y = (-90).dp)
            .clearAndSetSemantics {}
            .graphicsLayer {
                alpha = 0.45f
                compositingStrategy = CompositingStrategy.Offscreen
            }
            .drawWithContent {
                drawContent()
                // Eased in from the wall's black foot and out again: a straight ramp showed its two ends as lines.
                val stops = (0..12).map { step ->
                    val t = step / 12f
                    fun ease(x: Float) = x * x * (3 - 2 * x)
                    t to Color.Black.copy(alpha = ease(minOf(1f, t / 0.4f)) * ease(minOf(1f, (1 - t) / 0.4f)))
                }
                drawRect(Brush.verticalGradient(*stops.toTypedArray()), blendMode = BlendMode.DstIn)
            },
    ) {
        CoverEffectImage(url, CoverEffect.Backdrop, Modifier.fillMaxSize().scale(1.5f))
    }
}

@Composable
private fun Header(title: String, onOpen: (() -> Unit)? = null) {
    Row(
        Modifier.padding(horizontal = 20.dp).semantics { heading() }.then(if (onOpen != null) Modifier.plainClickable(onClick = onOpen) else Modifier),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, style = Shiori.type.title2.copy(fontWeight = FontWeight.Bold), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (onOpen != null) Icon(Symbol("chevron.right"), null, Modifier.size(17.dp), tint = Color.White.copy(alpha = 0.7f))
    }
}

@Preview(showBackground = true, heightDp = 1600)
@Composable
private fun StatisticsPagePreview() = PreviewSurface(dark = true) {
    StatisticsPage(DebugFixtures.dashboard, HomeFixtures.readingYears) {}
}

@Preview(showBackground = true, heightDp = 1600)
@Composable
private fun StatisticsPageFriendPreview() = PreviewSurface(dark = true) {
    StatisticsPage(DebugFixtures.dashboard, HomeFixtures.readingYears, StatisticsOwner("Camille", AccountAvatar.Tinted(AvatarColor.GREEN))) {}
}

@Preview(showBackground = true, heightDp = 1200)
@Composable
private fun StatisticsPageFirstBookPreview() = PreviewSurface(dark = true) {
    StatisticsPage(HomeFixtures.emptyDashboard, emptyList()) {}
}
