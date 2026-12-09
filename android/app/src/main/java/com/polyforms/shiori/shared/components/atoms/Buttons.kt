package com.polyforms.shiori.shared.components.atoms

import androidx.compose.foundation.clickable
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.Symbol
import com.polyforms.shiori.shared.components.styles.glass
import kotlinx.coroutines.launch
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.foundation.layout.Column
import com.polyforms.shiori.DebugFixtures
import com.polyforms.shiori.PreviewSurface
import androidx.compose.material3.Text

/**
 * A round glass button holding one icon, as iOS 26 draws toolbar buttons: close, confirm,
 * settings. `prominent` fills it with the accent, as a confirming action is.
 */
@Composable
fun ToolbarIconButton(
    title: String,
    symbol: String,
    modifier: Modifier = Modifier,
    prominent: Boolean = false,
    destructive: Boolean = false,
    enabled: Boolean = true,
    size: Dp = 44.dp,
    onClick: () -> Unit,
) {
    val colors = Shiori.colors
    val tint = when {
        prominent -> colors.onAccent
        destructive -> colors.red
        else -> colors.label
    }
    Box(
        modifier
            .size(size)
            .clip(CircleShape)
            .glass(CircleShape, tint = if (prominent) colors.accent else null)
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        // Dimmed through the icon's colour, never a layer: a sheet's confirm button turned
        // from 0.4 to full alpha by a graphics layer stopped drawing at all on a Pixel 8.
        // The ring in the icon's place while the caller's working state says the action waits.
        if (LocalActionWorking.current) {
            WorkingRing(size = size * 0.41f, color = tint)
        } else {
            Icon(Symbol(symbol), title, Modifier.size(size * 0.48f), tint = if (enabled) tint else tint.copy(alpha = tint.alpha * 0.4f))
        }
    }
}

/** One button of a [ToolbarIconGroup]: its accessible title, its symbol, its action. */
data class ToolbarIconItem(val title: String, val symbol: String, val onClick: () -> Unit)

/**
 * Toolbar buttons that share one glass capsule, as iOS 26 merges the items of one toolbar
 * placement: "Fermer" and "Reprendre" side by side in a single pill.
 */
@Composable
fun ToolbarIconGroup(items: List<ToolbarIconItem>, modifier: Modifier = Modifier, size: Dp = 44.dp) {
    val tint = Shiori.colors.label
    Row(modifier.height(size).clip(CircleShape).glass(CircleShape), verticalAlignment = Alignment.CenterVertically) {
        items.forEach { item ->
            Box(Modifier.size(size).clip(CircleShape).clickable(onClick = item.onClick), contentAlignment = Alignment.Center) {
                Icon(Symbol(item.symbol), item.title, Modifier.size(size * 0.48f), tint = tint)
            }
        }
    }
}

/**
 * A toolbar button whose action is a request: a second tap is refused until it ends and, past
 * 300 ms, its icon turns into the [WorkingRing], the round keeping its size. [showsRing] false for
 * an action that needs nothing back (a heart, a saga added): its effect is drawn at once by the
 * caller and the call goes out behind, so the icon never turns into the ring.
 */
@Composable
fun AsyncToolbarButton(
    title: String,
    symbol: String,
    modifier: Modifier = Modifier,
    prominent: Boolean = false,
    destructive: Boolean = false,
    enabled: Boolean = true,
    showsRing: Boolean = true,
    action: suspend () -> Unit,
) {
    var inProgress by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    ActionWorking(inProgress && showsRing) {
        ToolbarIconButton(title, symbol, modifier, prominent, destructive, enabled) {
            if (inProgress) return@ToolbarIconButton
            inProgress = true
            scope.launch {
                try {
                    action()
                } finally {
                    inProgress = false
                }
            }
        }
    }
}

/** The white glass capsule a hero's first action wears, 52 high. */
@Composable
fun HeroProminentButton(onClick: () -> Unit, modifier: Modifier = Modifier, content: @Composable RowScope.() -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Row(
        modifier
            .height(52.dp)
            .scale(if (pressed) 0.97f else 1f)
            .graphicsLayer { alpha = if (pressed) 0.85f else 1f }
            .clip(CircleShape)
            .glass(CircleShape, tint = Color.White)
            .clickable(interaction, null, onClick = onClick)
            .padding(horizontal = 20.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CompositionLocalProvider(LocalContentColor provides Color.Black) { content() }
    }
}

@Preview(showBackground = true)
@Composable
private fun ButtonsPreview() = PreviewSurface {
    Row(Modifier.padding(16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        ToolbarIconButton("Modifier", "pencil") {}
        ToolbarIconButton("Supprimer", "trash", destructive = true) {}
        AsyncToolbarButton("Valider", "checkmark", prominent = true) {}
        ToolbarIconGroup(listOf(ToolbarIconItem("Fermer", "xmark") {}, ToolbarIconItem("Reprendre", "arrow.counterclockwise") {}))
        HeroProminentButton({}) { Text("Découvrir") }
    }
}
