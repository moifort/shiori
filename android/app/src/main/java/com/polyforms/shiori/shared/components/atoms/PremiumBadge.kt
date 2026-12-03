package com.polyforms.shiori.shared.components.atoms

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.account.AccountAvatar
import com.polyforms.shiori.shared.account.AvatarHero
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.Symbol
import kotlin.math.roundToInt

/**
 * The one colour Shiori allows itself on a label: a warm gold that says the reader is Premium.
 * Every other pill stays monochrome; this exception is kept for the subscription alone, so it
 * keeps meaning one thing.
 */
object PremiumGold {
    val gradient: Brush = Brush.linearGradient(
        colors = listOf(Color(1.00f, 0.886f, 0.541f), Color(0.965f, 0.714f, 0.251f), Color(0.890f, 0.525f, 0.169f)),
        start = Offset.Zero,
        end = Offset.Infinite,
    )

    /** The text drawn on the gold: a near-black brown, legible in light and dark. */
    val ink = Color(0.10f, 0.063f, 0f)
}

/** "Premium" in gold, beside the reader's name. */
@Composable
fun PremiumBadge(modifier: Modifier = Modifier) {
    Row(
        modifier.background(PremiumGold.gradient, CircleShape).padding(horizontal = 7.dp, vertical = 3.dp),
        horizontalArrangement = Arrangement.spacedBy(3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Symbol("sparkles"), null, Modifier.size(10.dp), tint = PremiumGold.ink)
        Text(L("Premium"), style = Shiori.type.caption2.copy(fontWeight = FontWeight.Bold), color = PremiumGold.ink, maxLines = 1)
    }
}

/**
 * The reader's avatar, ringed in gold when they are Premium. The frame is the same in both
 * states, so the row does not move when the ring comes or goes.
 */
@Composable
fun PremiumAvatar(avatar: AccountAvatar, firstName: String?, isPremium: Boolean, size: Dp = 40.dp) {
    // The ring and the gap inside it.
    val inset = ((size.value / 20).roundToInt() * 2).dp
    val ring by animateFloatAsState(if (isPremium) 1f else 0f, label = "premiumRing")
    Box(Modifier.size(size), contentAlignment = Alignment.Center) {
        Box(
            Modifier
                .matchParentSize()
                .graphicsLayer {
                    alpha = ring
                    scaleX = 0.85f + 0.15f * ring
                    scaleY = 0.85f + 0.15f * ring
                }
                .border(inset / 2, PremiumGold.gradient, CircleShape),
        )
        AccountAvatarView(avatar, firstName, size = if (isPremium) size - inset * 2 else size)
    }
}

@Preview(showBackground = true)
@Composable
private fun PremiumBadgePreview() = PreviewSurface {
    Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
        PremiumBadge()
        Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
            PremiumAvatar(AccountAvatar.Hero(AvatarHero.HOLMES), "Thibaut", isPremium = true)
            PremiumAvatar(AccountAvatar.Hero(AvatarHero.HOLMES), "Thibaut", isPremium = false)
        }
    }
}
