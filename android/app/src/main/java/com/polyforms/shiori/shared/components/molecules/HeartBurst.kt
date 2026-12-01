package com.polyforms.shiori.shared.components.molecules

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.shared.components.styles.Symbol
import com.polyforms.shiori.shared.components.styles.reduceMotion
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.random.Random

private const val DURATION = 1.9f

private val heartColors = listOf(Color(0xFFFF3B30), Color(0xFFFF2D55), Color.White, Color(1f, 0.42f, 0.5f))

/** One heart: where it is thrown, and how it looks. Sizes in dp. */
private class Heart(val dx: Float, val dy: Float, val size: Float, val color: Color, val tilt: Float, val sway: Float) {
    companion object {
        fun random(reach: Float): Heart {
            val direction = Random.nextDouble(0.0, 2 * PI)
            val speed = Random.nextDouble(0.4, 1.0).toFloat() * reach * 3.2f
            return Heart(
                // More up than down: hearts rise.
                dx = cos(direction).toFloat() * speed,
                dy = sin(direction).toFloat() * speed - reach * 0.8f,
                size = Random.nextDouble(11.0, 22.0).toFloat(),
                color = heartColors.random(),
                tilt = Random.nextDouble(-24.0, 24.0).toFloat(),
                sway = Random.nextDouble(3.0, 7.0).toFloat(),
            )
        }
    }
}

/**
 * A burst of hearts from one point, once: for a book just given five stars or just hearted. The
 * hearts fly out, float up and fade within two seconds, then nothing is drawn. It catches no
 * touch, and with the phone's animations removed it draws nothing at all. One canvas draws every
 * heart per frame, as [ConfettiBurst] does its pieces.
 */
@Composable
fun HeartBurst(modifier: Modifier = Modifier, reach: Dp = 150.dp, count: Int = 26) {
    if (reduceMotion()) return
    val hearts = remember { List(count) { Heart.random(reach.value) } }
    val progress = remember { Animatable(0f) }
    val painter = rememberVectorPainter(Symbol("heart.fill"))
    LaunchedEffect(Unit) { progress.animateTo(1f, tween((DURATION * 1000).toInt(), easing = LinearEasing)) }
    Canvas(modifier.fillMaxSize().clearAndSetSemantics {}) {
        val p = progress.value
        if (p <= 0f || p >= 1f) return@Canvas
        val t = p * DURATION
        val centre = Offset(size.width / 2, size.height / 2)
        val unit = density
        hearts.forEach { heart ->
            // Thrown out fast, slowed by the air, then floating up.
            val drag = (1 - exp(-3.4f * t)) / 3.4f
            val x = centre.x + (heart.dx * drag + sin(t * heart.sway) * 6) * unit
            val y = centre.y + (heart.dy * drag - 46 * t * t) * unit
            val alpha = max(0f, 1 - max(0f, t - 0.8f) / 1.0f)
            // Each pops to its size, a touch past it, then settles.
            val pop = min(1f, t / 0.18f)
            val grown = pop * (1 + 0.18f * sin(PI.toFloat() * pop))
            val side = heart.size * unit
            translate(x, y) {
                rotate(heart.tilt, pivot = Offset.Zero) {
                    scale(grown, grown, pivot = Offset.Zero) {
                        translate(-side / 2, -side / 2) {
                            with(painter) { draw(Size(side, side), alpha = alpha, colorFilter = ColorFilter.tint(heart.color)) }
                        }
                    }
                }
            }
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun HeartBurstPreview() = PreviewSurface(dark = true) {
    Box(Modifier.size(360.dp).background(Color.Black), contentAlignment = Alignment.Center) {
        Icon(Symbol("heart.fill"), null, tint = Color.White)
        HeartBurst()
    }
}
