package com.polyforms.shiori.features.home.components.organisms

import androidx.annotation.DrawableRes
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.R
import com.polyforms.shiori.features.import.ImportSource
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.styles.ActionButton
import com.polyforms.shiori.shared.components.styles.ActionFill
import com.polyforms.shiori.shared.components.styles.ActionLabel
import com.polyforms.shiori.shared.components.styles.ActionSize
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.ShioriTheme

/** How far the wall runs up under the bars and the status bar, as the carousel's backdrops run. */
private val UNDER_BARS = 120.dp

/** How tall the fade into the page is, at the foot. */
private val FADE_HEIGHT = 140.dp

/**
 * A phone's home screen before the first book, the reader's first look at the app: a wall of bold
 * covers, sharp under the status bar and melting below into their own colours, the promise over
 * it, the two scans that keep it — a whole shelf first, it fills the library in one photo, then a
 * single book — and the three libraries a reader can bring in at once. It fills the
 * screen; the shelves come with the first book.
 *
 * The wall is one image baked by `scripts/bake-empty-wall.swift`, blur included, so the page never
 * runs a live blur.
 */
@Composable
fun HomeEmptyHero(onScan: () -> Unit, onScanShelf: () -> Unit, onConnect: (ImportSource) -> Unit, onGoodreads: () -> Unit) {
    var appeared by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { appeared = true }
    val shown by animateFloatAsState(if (appeared) 1f else 0f, tween(600, delayMillis = 100), label = "emptyHero")
    val background = Shiori.colors.groupedBackground
    val screenHeight = with(LocalDensity.current) { LocalWindowInfo.current.containerSize.height.toDp() }
    // Drawn dark in either appearance, as iOS forces `.colorScheme(.dark)` on it.
    ShioriTheme(dark = true) {
        Box(Modifier.fillMaxWidth().heightIn(min = screenHeight - UNDER_BARS)) {
            // The baked wall, up under the bars, faded into the page at the foot; it takes no room.
            Box(Modifier.matchParentSize().risingAbove(UNDER_BARS).clipToBounds()) {
                Image(
                    painterResource(R.drawable.empty_home_wall),
                    null,
                    Modifier.matchParentSize(),
                    contentScale = ContentScale.Crop,
                    alignment = Alignment.TopCenter,
                )
                Box(
                    Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(FADE_HEIGHT).background(
                        // Into the page at the foot, eased at both ends.
                        Brush.verticalGradient(
                            *(0..12).map { step ->
                                val t = step / 12f
                                t to background.copy(alpha = t * t * (3 - 2 * t))
                            }.toTypedArray(),
                        ),
                    ),
                )
            }
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                Spacer(Modifier.height(150.dp))
                Promise(onScan, onScanShelf, Modifier.graphicsLayer {
                    alpha = shown
                    translationY = (1 - shown) * 12.dp.toPx()
                })
                Imports(onConnect, onGoodreads, Modifier.padding(top = 30.dp).graphicsLayer {
                    alpha = shown
                    translationY = (1 - shown) * 20.dp.toPx()
                })
                Spacer(Modifier.height(96.dp))
            }
        }
    }
}

/** The two scan buttons share one width, wide enough for the longer label. */
private val SCAN_BUTTON_WIDTH = 200.dp

/** What the app does for the reader, and the two gestures that start it. */
@Composable
private fun Promise(onScan: () -> Unit, onScanShelf: () -> Unit, modifier: Modifier) {
    Column(modifier.padding(horizontal = 26.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            L("Bienvenue dans Boukin").uppercase(),
            style = Shiori.type.footnote.copy(fontWeight = FontWeight.Bold, letterSpacing = 0.6.sp),
            color = Color.White.copy(alpha = 0.9f),
        )
        Text(
            L("Ne ratez plus jamais le prochain tome"),
            style = Shiori.type.title.copy(fontWeight = FontWeight.ExtraBold),
            color = Color.White,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 8.dp),
        )
        Text(
            L("Photographiez une étagère, ou un seul livre : Boukin suit vos séries et vous prévient dès que la suite sort."),
            style = Shiori.type.subheadline,
            color = Color.White.copy(alpha = 0.88f),
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 8.dp),
        )
        Column(Modifier.padding(top = 20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            ActionButton(onScanShelf, Modifier.width(SCAN_BUTTON_WIDTH), size = ActionSize.EXTRA_LARGE) {
                ActionLabel(L("Scanner une étagère"), "books.vertical.fill", ActionSize.LARGE.side)
            }
            ActionButton(onScan, Modifier.width(SCAN_BUTTON_WIDTH), size = ActionSize.EXTRA_LARGE, fill = ActionFill.GLASS) {
                ActionLabel(L("Scanner un livre"), "camera.fill", ActionSize.LARGE.side)
            }
        }
    }
}

/** Audible, Kindle and Goodreads side by side, each under its own app icon. */
@Composable
private fun Imports(onConnect: (ImportSource) -> Unit, onGoodreads: () -> Unit, modifier: Modifier) {
    Column(modifier.fillMaxWidth().padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(L("Ou importez tout d'un coup"), style = Shiori.type.title3.copy(fontWeight = FontWeight.Bold), color = Color.White)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            ImportCard(R.drawable.audible_app_icon, "Audible", L("Vos livres audio"), Modifier.weight(1f)) { onConnect(ImportSource.AUDIBLE) }
            ImportCard(R.drawable.kindle_app_icon, "Kindle", L("Vos ebooks"), Modifier.weight(1f)) { onConnect(ImportSource.KINDLE) }
            ImportCard(R.drawable.goodreads_app_icon, "Goodreads", L("Votre historique"), Modifier.weight(1f), onGoodreads)
        }
    }
}

/**
 * One library to bring in: its app icon, its name, what comes over, on a light pane over the
 * wall's colours — no live blur, the wall is blurred already.
 */
@Composable
private fun ImportCard(@DrawableRes icon: Int, title: String, line: String, modifier: Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(18.dp)
    Column(
        modifier
            .clip(shape)
            .background(Color.White.copy(alpha = 0.16f))
            .border(0.5.dp, Color.White.copy(alpha = 0.35f), shape)
            .clickable(onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = "$title, $line" }
            .padding(horizontal = 12.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Image(
            painterResource(icon),
            null,
            Modifier.padding(bottom = 8.dp).shadow(4.dp, RoundedCornerShape(9.dp)).size(40.dp).clip(RoundedCornerShape(9.dp)),
            contentScale = ContentScale.Fit,
        )
        Text(title, style = Shiori.type.subheadline.copy(fontWeight = FontWeight.SemiBold), color = Color.White)
        Text(line, style = Shiori.type.caption, color = Color.White.copy(alpha = 0.85f))
    }
}

/** As tall as its parent plus `rise`, drawn from `rise` above it: the wall up under the bars. */
private fun Modifier.risingAbove(rise: androidx.compose.ui.unit.Dp): Modifier = layout { measurable, constraints ->
    val up = rise.roundToPx()
    val placeable = measurable.measure(Constraints.fixed(constraints.maxWidth, constraints.maxHeight + up))
    layout(constraints.maxWidth, constraints.maxHeight) { placeable.place(0, -up) }
}

@Preview(showBackground = true)
@Composable
private fun HomeEmptyHeroPreview() = PreviewSurface {
    Column(Modifier.verticalScroll(rememberScrollState())) {
        HomeEmptyHero(onScan = {}, onScanShelf = {}, onConnect = {}, onGoodreads = {})
    }
}
