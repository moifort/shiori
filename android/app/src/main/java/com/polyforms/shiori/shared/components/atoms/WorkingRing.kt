package com.polyforms.shiori.shared.components.atoms

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.shared.components.styles.ActionButton
import com.polyforms.shiori.shared.components.styles.ActionFill
import com.polyforms.shiori.shared.components.styles.ActionLabel
import com.polyforms.shiori.shared.components.styles.ActionShape
import com.polyforms.shiori.shared.components.styles.ActionSize
import kotlinx.coroutines.delay

/**
 * The one sign that a button is waiting on the server, as the App Store's "Obtenir" does: a thin
 * ring turning, in the label's own colour, over a faint track. Its size comes from the button that
 * holds it ([LocalWorkingRingSize], which an action button sets from its height), 18 elsewhere.
 */
@Composable
fun WorkingRing(modifier: Modifier = Modifier, size: Dp = LocalWorkingRingSize.current, color: Color = LocalContentColor.current) {
    val turn by rememberInfiniteTransition(label = "workingRing").animateFloat(
        0f,
        360f,
        infiniteRepeatable(tween(900, easing = LinearEasing), RepeatMode.Restart),
        label = "workingTurn",
    )
    val line = maxOf(1.5.dp, size * 0.09f)
    Canvas(modifier.size(size - line)) {
        val stroke = line.toPx()
        val inset = stroke / 2
        val arc = Size(this.size.width - stroke, this.size.height - stroke)
        drawCircle(color.copy(alpha = color.alpha * 0.22f), radius = arc.width / 2, style = Stroke(stroke))
        rotate(turn) {
            drawArc(color, -90f, 360f * 0.28f, false, Offset(inset, inset), arc, style = Stroke(stroke, cap = StrokeCap.Round))
        }
    }
}

/** The ring's diameter in the button that holds it. */
val LocalWorkingRingSize = staticCompositionLocalOf { 18.dp }

/**
 * The button is waiting on the server and has waited long enough to say so: an action button
 * contracts into a circle, a label turns into the ring. Set by [ActionWorking].
 */
val LocalActionWorking = staticCompositionLocalOf { false }

/**
 * The timing every working state shares: true 300 ms after [isWorking] turned on only (an action
 * shorter than that shows nothing) and, once on, half a second at least, so a call settling just
 * past the threshold does not flash the ring.
 */
@Composable
fun rememberWorkingShown(isWorking: Boolean): Boolean {
    var shown by remember { mutableStateOf(false) }
    var shownAt by remember { mutableLongStateOf(0L) }
    LaunchedEffect(isWorking) {
        if (isWorking) {
            delay(300)
            shown = true
            shownAt = System.currentTimeMillis()
        } else if (shown) {
            val left = 500 - (System.currentTimeMillis() - shownAt)
            if (left > 0) delay(left)
            shown = false
        }
    }
    return shown
}

/**
 * The working state every button of the app shares, around [content]: while [isWorking] the
 * buttons inside read [LocalActionWorking] once [rememberWorkingShown] says so. The caller blocks
 * the taps (an action button's `working`); nothing greys, the button keeps its look.
 */
@Composable
fun ActionWorking(isWorking: Boolean, content: @Composable () -> Unit) {
    androidx.compose.runtime.CompositionLocalProvider(LocalActionWorking provides rememberWorkingShown(isWorking), content = content)
}

/**
 * A button's label that gives way to the ring while the button works ([LocalActionWorking]). The
 * label stays laid out underneath, faded out, so a button that does not contract keeps its width.
 */
@Composable
fun WorkingLabel(modifier: Modifier = Modifier, label: @Composable () -> Unit) {
    val working = LocalActionWorking.current
    Box(modifier, contentAlignment = Alignment.Center) {
        Box(Modifier.graphicsLayer { alpha = if (working) 0f else 1f }) { label() }
        AnimatedVisibility(working, enter = fadeIn() + scaleIn(initialScale = 0.6f), exit = fadeOut() + scaleOut(targetScale = 0.6f)) { WorkingRing() }
    }
}

/** A list row's trailing sign that its action works: the ring alone, nothing at rest. */
@Composable
fun WorkingAccessory(isWorking: Boolean) {
    AnimatedVisibility(rememberWorkingShown(isWorking), enter = fadeIn(), exit = fadeOut()) { WorkingRing() }
}

@Preview(showBackground = true)
@Composable
private fun WorkingRingPreview() = PreviewSurface(dark = true) {
    Row(Modifier.padding(20.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        ActionButton({}, height = 50.dp, working = true, workingShown = true) { ActionLabel("Ajouter", "plus", ActionSize.LARGE.side) }
        ActionButton({}, fill = ActionFill.GLASS, shape = ActionShape.CIRCLE, height = 50.dp) { ActionLabel("Pas intéressé", "eye.slash", iconOnly = true) }
        WorkingRing(color = Color.White)
        Text("…")
    }
}
