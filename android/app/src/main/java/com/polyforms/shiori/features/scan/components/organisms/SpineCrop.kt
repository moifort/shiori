package com.polyforms.shiori.features.scan.components.organisms

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.shared.components.styles.Shiori

/**
 * A book of a shelf photo the model could not read, as the reader sees it on the shelf: its spine
 * cut out of the photo, whole, in a cover's frame. A spine is tall and narrow, so it is fitted,
 * never stretched or cropped, over a blur of itself that fills the rest of the frame. The iOS
 * `SpineCrop`.
 */
@Composable
fun SpineCrop(image: ImageBitmap?, width: Dp = 40.dp) {
    Box(
        Modifier.size(width, width * 1.5f).clip(RoundedCornerShape(3.dp)).background(Shiori.colors.secondaryFill),
        contentAlignment = Alignment.Center,
    ) {
        if (image != null) {
            Image(image, null, Modifier.fillMaxSize().blur(8.dp), contentScale = ContentScale.Crop)
            Image(image, null, Modifier.fillMaxSize().padding(vertical = 2.dp).shadow(1.dp), contentScale = ContentScale.Fit)
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun SpineCropPreview() = PreviewSurface(dark = true) {
    Row(Modifier.padding(16.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        SpineCrop(null)
        SpineCrop(null, width = 64.dp)
    }
}
