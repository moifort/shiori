package com.polyforms.shiori.features.home.components.organisms

import androidx.compose.runtime.Composable
import com.polyforms.shiori.shared.components.styles.Shiori

/** The dashboard's colours, one per measure. */
object DashboardPalette {
    val books @Composable get() = Shiori.colors.pink
    val pages @Composable get() = Shiori.colors.green
    val duration @Composable get() = Shiori.colors.cyan
    val pile @Composable get() = Shiori.colors.orange
    val others @Composable get() = Shiori.colors.gray
    val genres @Composable get() = listOf(Shiori.colors.blue, Shiori.colors.orange, Shiori.colors.teal, Shiori.colors.brown)
}
