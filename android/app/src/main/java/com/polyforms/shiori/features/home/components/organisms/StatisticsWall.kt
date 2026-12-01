package com.polyforms.shiori.features.home.components.organisms

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas as AndroidCanvas
import android.graphics.Paint
import android.graphics.Path as AndroidPath
import android.graphics.RectF
import android.util.LruCache
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import coil3.SingletonImageLoader
import coil3.request.ImageRequest
import coil3.request.SuccessResult
import coil3.request.allowHardware
import coil3.toBitmap
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.shared.CoverEffectTransformation
import com.polyforms.shiori.shared.CoverImages
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.styles.Shiori
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlin.math.max
import kotlin.math.roundToInt

/** The wall's height, in dp. */
const val STATISTICS_WALL_HEIGHT = 560

/**
 * The top of the statistics: the covers of the books read laid as a tilted wall, its foot melting
 * into a blur of itself, the figures set on the blur.
 *
 * The wall and its blur are each drawn once into a plain bitmap, off the main thread, when the
 * covers are in: a live blur over two dozen covers would be computed again on every frame of the
 * scroll. Until they are, the tiles stand as faint shapes, which is also the wall of a reader with
 * nothing read yet.
 */
@Composable
fun StatisticsWall(
    /** The covers to lay, the last read first. Fewer than the wall holds are laid again; none leaves the empty shapes. */
    covers: List<String>,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val context = LocalContext.current
    val density = LocalDensity.current.density
    BoxWithConstraints(modifier.fillMaxWidth().height(STATISTICS_WALL_HEIGHT.dp)) {
        val width = maxWidth.value
        val height = STATISTICS_WALL_HEIGHT.toFloat()
        val key = CoverWallRender.key(covers, width, height)
        var rendered by remember { mutableStateOf(CoverWallRender.cached(key)) }
        LaunchedEffect(key) {
            rendered = if (covers.isEmpty()) null else CoverWallRender.images(context, covers, width, height, density)
        }
        Box(Modifier.fillMaxSize().clearAndSetSemantics {}) {
            CoverWallShapes(width, height)
            AnimatedVisibility(rendered != null, enter = fadeIn(tween(400)), exit = fadeOut(tween(400))) {
                rendered?.let { images ->
                    Box(Modifier.fillMaxSize()) {
                        Image(images.sharp, null, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds)
                        Image(images.blurred, null, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds)
                    }
                }
            }
            // Clears to the page along a smoothstep at the wall's foot, as a hero does: a straight
            // ramp shows its two ends as lines.
            Box(
                Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(60.dp).background(
                    Brush.verticalGradient(*(0..12).map { step ->
                        val t = step / 12f
                        t to Color.Black.copy(alpha = t * t * (3 - 2 * t))
                    }.toTypedArray()),
                ),
            )
        }
        Box(Modifier.align(Alignment.BottomStart).padding(start = 20.dp, end = 20.dp, bottom = 40.dp)) { content() }
    }
}

/** The wall as faint shapes: while the covers load, and for a reader who has finished no book yet. */
@Composable
private fun CoverWallShapes(width: Float, height: Float) {
    Canvas(Modifier.fillMaxSize()) {
        val unit = size.width / width
        val anchor = Offset(size.width * 0.5f, size.height * 0.4f)
        rotate(CoverWallLayout.ANGLE, anchor) {
            scale(CoverWallLayout.SCALE, anchor) {
                CoverWallLayout.place(width) { rect, _ ->
                    drawRoundRect(
                        Color.White.copy(alpha = 0.08f),
                        Offset(rect.left * unit, rect.top * unit),
                        Size(rect.width() * unit, rect.height() * unit),
                        CornerRadius(4 * unit),
                    )
                }
            }
        }
    }
}

/**
 * Where each tile of the wall stands: five rows of five, every other row pushed half a tile along,
 * the whole turned a little and scaled up past the edges so no corner shows.
 */
object CoverWallLayout {
    const val TILE_WIDTH = 88f
    const val TILE_HEIGHT = 132f
    const val GAP = 8f
    const val ROWS = 5
    const val COLUMNS = 5
    const val ANGLE = -6f
    const val SCALE = 1.12f
    const val TILE_COUNT = ROWS * COLUMNS

    /** Calls `draw` with each tile's rectangle in the wall's own frame (dp), and its index, under the turn and scale. */
    fun place(width: Float, draw: (RectF, Int) -> Unit) {
        var index = 0
        // Spread over the width the phone gives, the layout's 402 points kept as its scale.
        val stretch = width / 402f
        for (row in 0 until ROWS) {
            for (column in 0 until COLUMNS) {
                val x = -34f + column * (TILE_WIDTH + GAP) + (if (row % 2 == 0) 0f else 24f)
                val y = -30f + row * (TILE_HEIGHT + GAP)
                draw(RectF(x * stretch, y, (x + TILE_WIDTH) * stretch, y + TILE_HEIGHT), index)
                index += 1
            }
        }
    }
}

/**
 * The wall drawn into two bitmaps: the covers sharp, and the same wall blurred, transparent above
 * its foot. Kept in memory by the covers and the size, so coming back to the page draws it again
 * on the first frame.
 */
object CoverWallRender {
    class Images(val sharp: ImageBitmap, val blurred: ImageBitmap)

    private val cache = LruCache<String, Images>(4)

    fun key(covers: List<String>, width: Float, height: Float): String =
        covers.take(CoverWallLayout.TILE_COUNT).joinToString("|") { CoverImages.key(it) } + "@${width.roundToInt()}x${height.roundToInt()}"

    fun cached(key: String): Images? = cache.get(key)

    suspend fun images(context: Context, covers: List<String>, width: Float, height: Float, density: Float): Images? {
        val key = key(covers, width, height)
        cache.get(key)?.let { return it }
        val urls = covers.take(CoverWallLayout.TILE_COUNT)
        // Decoded at the size a tile is drawn; the covers already on the shelves come from the
        // disk cache, the others in parallel.
        val pixels = (CoverWallLayout.TILE_HEIGHT * density).roundToInt()
        val loader = SingletonImageLoader.get(context)
        val loaded = coroutineScope {
            urls.map { url ->
                async {
                    val request = ImageRequest.Builder(context)
                        .data(url)
                        .diskCacheKey(CoverImages.key(url))
                        .size(pixels)
                        .allowHardware(false)
                        .build()
                    (loader.execute(request) as? SuccessResult)?.image?.toBitmap()
                }
            }.awaitAll()
        }.filterNotNull()
        if (loaded.isEmpty()) return null
        val images = withContext(Dispatchers.Default) { drawn(loaded, width, height, density) }
        cache.put(key, images)
        return images
    }

    private fun drawn(covers: List<Bitmap>, width: Float, height: Float, density: Float): Images {
        val sharp = Bitmap.createBitmap(max(1, (width * density).roundToInt()), max(1, (height * density).roundToInt()), Bitmap.Config.ARGB_8888)
        val canvas = AndroidCanvas(sharp)
        canvas.drawColor(android.graphics.Color.BLACK)
        canvas.scale(density, density)
        val anchorX = width * 0.5f
        val anchorY = height * 0.4f
        canvas.rotate(CoverWallLayout.ANGLE, anchorX, anchorY)
        canvas.scale(CoverWallLayout.SCALE, CoverWallLayout.SCALE, anchorX, anchorY)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        CoverWallLayout.place(width) { rect, index ->
            val cover = covers[index % covers.size]
            canvas.save()
            canvas.clipPath(AndroidPath().apply { addRoundRect(rect, 4f, 4f, AndroidPath.Direction.CW) })
            canvas.drawBitmap(cover, null, filling(rect, cover.width.toFloat(), cover.height.toFloat()), paint)
            canvas.restore()
        }
        return Images(sharp.asImageBitmap(), melted(sharp, width.roundToInt(), height.roundToInt()).asImageBitmap())
    }

    /** The image's rectangle filling `rect`, centred, as a crop draws it. */
    private fun filling(rect: RectF, width: Float, height: Float): RectF {
        val ratio = max(rect.width() / width, rect.height() / height)
        val drawnWidth = width * ratio
        val drawnHeight = height * ratio
        return RectF(rect.centerX() - drawnWidth / 2, rect.centerY() - drawnHeight / 2, rect.centerX() + drawnWidth / 2, rect.centerY() + drawnHeight / 2)
    }

    /**
     * The wall blurred at one pixel a dp — a blur keeps no detail to lose — faded in from 38 % of
     * its height to 76 %, along a smoothstep: the figures sit on the blur of the covers, nothing
     * darkens them.
     */
    private fun melted(wall: Bitmap, width: Int, height: Int): Bitmap {
        val reduced = Bitmap.createScaledBitmap(wall, max(1, width), max(1, height), true)
        val pixels = IntArray(width * height)
        reduced.getPixels(pixels, 0, width, 0, 0, width, height)
        CoverEffectTransformation.gaussianBlur(pixels, width, height, 22f)
        val start = height * 0.38f
        val end = height * 0.76f
        for (y in 0 until height) {
            val t = ((y - start) / (end - start)).coerceIn(0f, 1f)
            val alpha = (t * t * (3 - 2 * t) * 255).roundToInt()
            for (x in 0 until width) {
                val index = y * width + x
                pixels[index] = (alpha shl 24) or adjusted(pixels[index])
            }
        }
        return Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888)
    }

    /** Saturation raised by 30 %, brightness lowered by 6 %, as the iOS blur's colour controls. */
    private fun adjusted(pixel: Int): Int {
        val r = (pixel shr 16) and 0xFF
        val g = (pixel shr 8) and 0xFF
        val b = pixel and 0xFF
        val grey = 0.299f * r + 0.587f * g + 0.114f * b
        fun channel(value: Int) = (grey + (value - grey) * 1.3f - 0.06f * 255).roundToInt().coerceIn(0, 255)
        return (channel(r) shl 16) or (channel(g) shl 8) or channel(b)
    }
}

@Preview(showBackground = true)
@Composable
private fun StatisticsWallPreview() = PreviewSurface(dark = true) {
    Box(Modifier.background(Color.Black)) {
        StatisticsWall(emptyList()) {
            Text(L("Aucun livre lu"), style = Shiori.type.largeTitle.copy(fontWeight = FontWeight.Black), color = Color.White)
        }
    }
}
