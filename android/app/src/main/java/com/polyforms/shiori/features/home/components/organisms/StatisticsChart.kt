package com.polyforms.shiori.features.home.components.organisms

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import com.polyforms.shiori.shared.components.styles.reduceMotion
import kotlinx.coroutines.delay
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.ui.semantics.contentDescription
import android.content.Context
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.DebugFixtures
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.home.Dashboard
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.styles.ActionButton
import com.polyforms.shiori.shared.components.styles.ActionFill
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.grouped
import java.time.Month
import java.time.format.TextStyle as DateStyle
import java.util.Locale

/** The measure the statistics' chart draws. */
enum class StatisticsMetric(val key: String) {
    BOOKS("books"), PAGES("pages"), HOURS("hours");

    val label: String
        get() = when (this) {
            BOOKS -> L("Livres")
            PAGES -> L("Pages")
            HOURS -> L("Heures")
        }
}

private const val BAR_HEIGHT = 84

/**
 * The year's figure and its record above a row of thin white bars, then the measure to show, as
 * capsules: books per year, pages or hours per month.
 *
 * Monochrome, as the player and the book pages are: the record's bar in full white, the others
 * half, every bar on a faint track of the same height so an empty month still has its place. The
 * figure that matters is written above; the bars give the shape of the year, so they carry no
 * axis. The books per year are the exception: the hero already says the year's books, so each bar
 * carries its own count and nothing stands above them.
 */
@Composable
fun StatisticsChart(
    currentYear: Int,
    booksPerYear: List<Dashboard.YearCount>,
    pagesPerMonth: List<Dashboard.MonthPages>,
    hoursPerMonth: List<Dashboard.MonthHours>,
    /** Without a recording on the shelf the hours are twelve empty bars, so their capsule is left out rather than drawn at zero. */
    hasAudiobooks: Boolean = true,
    /** A library of recordings only has no pages to chart, likewise. */
    hasPrintedBooks: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    // Pages first, as the home's line of figures; the choice survives a relaunch, so a reader who
    // listens finds the hours every time.
    val preferences = remember { context.getSharedPreferences("shiori", Context.MODE_PRIVATE) }
    var stored by remember { mutableStateOf(preferences.getString("home.chart.metric", null)) }
    val metrics = StatisticsMetric.entries.filter {
        when (it) {
            StatisticsMetric.BOOKS -> true
            StatisticsMetric.PAGES -> hasPrintedBooks
            StatisticsMetric.HOURS -> hasAudiobooks
        }
    }
    val fallback = if (hasPrintedBooks) StatisticsMetric.PAGES else if (hasAudiobooks) StatisticsMetric.HOURS else StatisticsMetric.BOOKS
    val wanted = StatisticsMetric.entries.firstOrNull { it.key == stored } ?: fallback
    val metric = if (wanted in metrics) wanted else fallback

    // The bars of the measure shown: a label under each, the value it stands for.
    val bars: List<Pair<String, Int>> = when (metric) {
        StatisticsMetric.BOOKS -> booksPerYear.map { it.year.toString().takeLast(2) to it.count }
        StatisticsMetric.PAGES -> pagesPerMonth.map { monthLetter(it.month) to it.pages }
        StatisticsMetric.HOURS -> hoursPerMonth.map { monthLetter(it.month) to it.hours }
    }
    val total = when (metric) {
        StatisticsMetric.BOOKS -> booksPerYear.firstOrNull { it.year == currentYear }?.count ?: 0
        StatisticsMetric.PAGES -> pagesPerMonth.sumOf { it.pages }
        StatisticsMetric.HOURS -> hoursPerMonth.sumOf { it.hours }
    }
    val totalLabel = when (metric) {
        StatisticsMetric.BOOKS -> L("Livres lus en %@", currentYear.toString())
        StatisticsMetric.PAGES -> L("Pages lues en %@", currentYear.toString())
        StatisticsMetric.HOURS -> L("Heures écoutées en %@", currentYear.toString())
    }
    // The best period of the chart, named: a month of this year, or a year. None until something was read.
    val recordIndex = bars.indices.maxByOrNull { bars[it].second }?.takeIf { bars[it].second > 0 }
    val record = recordIndex?.let { best ->
        val name = when (metric) {
            StatisticsMetric.BOOKS -> booksPerYear[best].year.toString()
            StatisticsMetric.PAGES -> monthName(pagesPerMonth[best].month)
            StatisticsMetric.HOURS -> monthName(hoursPerMonth[best].month)
        }
        L("%@, record", name) to bars[best].second
    }

    Column(modifier.fillMaxWidth().padding(horizontal = 28.dp)) {
        AnimatedVisibility(metric != StatisticsMetric.BOOKS, enter = fadeIn() + expandVertically(), exit = fadeOut() + shrinkVertically()) {
            Row(Modifier.fillMaxWidth().padding(bottom = 18.dp), verticalAlignment = Alignment.Bottom) {
                Figure(totalLabel, total, Alignment.Start)
                Spacer(Modifier.weight(1f).width(12.dp))
                AnimatedVisibility(record != null, enter = fadeIn(), exit = fadeOut()) {
                    record?.let { Figure(it.first, it.second, Alignment.End) }
                }
            }
        }
        BarRow(
            bars,
            recordIndex,
            counted = if (metric == StatisticsMetric.BOOKS) booksPerYear.map { it.year } else null,
        )
        Row(Modifier.padding(top = 26.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally)) {
            metrics.forEach { item ->
                ActionButton(
                    {
                        stored = item.key
                        preferences.edit().putString("home.chart.metric", item.key).apply()
                    },
                    Modifier.semantics { selected = item == metric },
                    fill = if (item == metric) ActionFill.WHITE else ActionFill.GLASS,
                    height = 40.dp,
                ) {
                    Text(item.label, style = Shiori.type.subheadline.copy(fontWeight = FontWeight.SemiBold), color = androidx.compose.material3.LocalContentColor.current, maxLines = 1)
                }
            }
        }
    }
}

@Composable
private fun Figure(label: String, value: Int, alignment: Alignment.Horizontal) {
    Column(horizontalAlignment = alignment, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
            label.uppercase(),
            style = Shiori.type.caption.copy(fontWeight = FontWeight.SemiBold, letterSpacing = androidx.compose.ui.unit.TextUnit(0.5f, androidx.compose.ui.unit.TextUnitType.Sp)),
            color = Color.White.copy(alpha = 0.7f),
            maxLines = 1,
        )
        Text(value.grouped(), style = Shiori.type.title.copy(fontWeight = FontWeight.Black), color = Color.White)
    }
}

/** `counted`: the years of the books per year, whose bars each carry their count; null for the months. */
@Composable
private fun BarRow(bars: List<Pair<String, Int>>, recordIndex: Int?, modifier: Modifier = Modifier, counted: List<Int>? = null) {
    val peak = maxOf(bars.maxOfOrNull { it.second } ?: 0, 1)
    val still = reduceMotion()
    // Whether the bars have risen: they grow from nothing, one after the other, the first time the
    // chart comes into view — as soon as a quarter of the row is on screen: with the page's opening
    // when the chart shows there, as the figure above counts up; further down, it waits for the reader.
    var risen by remember { mutableStateOf(still) }
    Row(
        modifier
            .fillMaxWidth()
            .onGloballyPositioned { coordinates ->
                if (risen) return@onGloballyPositioned
                val height = coordinates.size.height
                if (height > 0 && coordinates.boundsInWindow().height / height >= 0.25f) risen = true
            }
            // Read out as the figures above say it, except the books per year, whose counts only the bars carry.
            .then(if (counted == null) Modifier.clearAndSetSemantics {} else Modifier),
        verticalAlignment = Alignment.Bottom,
    ) {
        bars.forEachIndexed { index, (label, value) ->
            val isRecord = index == recordIndex
            val filled by animateDpAsState(if (value > 0) maxOf(8f, BAR_HEIGHT * value.toFloat() / peak).dp else 0.dp, label = "bar")
            val shade by animateFloatAsState(if (isRecord) 1f else 0.55f, label = "shade")
            val rise = remember { Animatable(if (still) 1f else 0f) }
            LaunchedEffect(risen) {
                if (!risen || rise.value == 1f) return@LaunchedEffect
                // Each bar a beat after the one before it.
                delay(index * 50L)
                rise.animateTo(1f, spring(dampingRatio = 0.65f, stiffness = Spring.StiffnessVeryLow))
            }
            val year = counted?.getOrNull(index)
            Column(
                Modifier.weight(1f).then(if (year != null) Modifier.clearAndSetSemantics { contentDescription = L("%@ : %lld livres", year.toString(), value) } else Modifier),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (counted != null) {
                    Text(
                        value.grouped(),
                        style = if (isRecord) Shiori.type.subheadline.copy(fontWeight = FontWeight.Black) else Shiori.type.footnote.copy(fontWeight = FontWeight.Bold),
                        color = Color.White.copy(alpha = if (isRecord) 1f else if (value > 0) 0.75f else 0.3f),
                        maxLines = 1,
                        softWrap = false,
                    )
                }
                Box(Modifier.size(8.dp, BAR_HEIGHT.dp).background(Color.White.copy(alpha = 0.14f), CircleShape), contentAlignment = Alignment.BottomCenter) {
                    if (filled > 0.dp) {
                        Box(
                            Modifier.width(8.dp).height(filled * rise.value.coerceAtLeast(0f))
                                .graphicsLayer { alpha = rise.value.coerceIn(0f, 1f) }
                                .background(Color.White.copy(alpha = shade), CircleShape),
                        )
                    }
                }
                Text(
                    label,
                    style = Shiori.type.caption2.copy(fontWeight = FontWeight.SemiBold),
                    color = Color.White.copy(alpha = if (isRecord) 0.95f else 0.5f),
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                )
            }
        }
    }
}

private fun monthLetter(month: Int): String = Month.of(month).getDisplayName(DateStyle.NARROW_STANDALONE, Locale.getDefault())

private fun monthName(month: Int): String =
    Month.of(month).getDisplayName(DateStyle.FULL_STANDALONE, Locale.getDefault()).replaceFirstChar { it.titlecase(Locale.getDefault()) }

@Preview(showBackground = true)
@Composable
private fun StatisticsChartPreview() = PreviewSurface(dark = true) {
    Box(Modifier.background(Color.Black).padding(vertical = 16.dp)) {
        StatisticsChart(2026, DebugFixtures.dashboard.booksPerYear, DebugFixtures.dashboard.pagesPerMonth, DebugFixtures.dashboard.hoursPerMonth)
    }
}
