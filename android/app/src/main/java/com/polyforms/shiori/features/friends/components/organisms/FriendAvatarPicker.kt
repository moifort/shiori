package com.polyforms.shiori.features.friends.components.organisms

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.boundsInParent
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.account.AccountAvatar
import com.polyforms.shiori.shared.account.AvatarHero
import com.polyforms.shiori.shared.components.atoms.AccountAvatarView
import com.polyforms.shiori.shared.components.molecules.ConfettiBurst
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.platform.ConfirmationChoice
import com.polyforms.shiori.shared.platform.ConfirmationSheet
import com.polyforms.shiori.shared.platform.MenuEntries
import com.polyforms.shiori.shared.platform.MenuEntry
import com.polyforms.shiori.shared.components.styles.reduceMotion
import kotlinx.coroutines.delay

/** A friend of the row: who they are and what they wear. */
data class FriendAvatarItem(val id: String, val name: String, val avatar: AccountAvatar)

private const val ALL_ID = "friends-all"

/** Past this many friends, the faces shrink onto two rows. */
private const val ONE_ROW_LIMIT = 9

/**
 * The friends as avatars, the way the page is narrowed. "Tous" comes first and shows every friend;
 * an avatar tapped picks that friend alone, in place of the one picked before, and tapped again
 * goes back to "Tous". The pick wears a white ring, the others fade, and the row scrolls the pick
 * to its centre. The ring does not travel: it fades in on the avatar tapped, tightening onto it,
 * and fades out of the one let go.
 *
 * Up to nine friends, one row of large faces, which scrolls past the screen. From ten, the faces
 * shrink onto two rows, filled row by row: the first takes the larger half, the second the rest,
 * and both scroll together. "Tous" is one place like the others, first in the first row: a dark
 * disc with the first faces packed in it, of different sizes, as Messages draws a group. An only friend stands
 * picked: the row then has no "Tous".
 *
 * A friend an invitation just joined arrives with a welcome: their avatar grows into its place,
 * ringed in white, in a burst of confetti.
 *
 * An avatar held offers "Retirer", which asks before stopping the sharing.
 */
@Composable
fun FriendAvatarPicker(
    items: List<FriendAvatarItem>,
    selected: String?,
    modifier: Modifier = Modifier,
    welcomed: String? = null,
    /** A friend removed, once the reader confirmed. Null offers no menu. */
    onRemove: ((String) -> Unit)? = null,
    onToggle: (String) -> Unit,
) {
    val showsAll = items.size > 1
    val isGrid = items.size > ONE_ROW_LIMIT
    val size = if (isGrid) 44.dp else 62.dp
    // Every place in order, "Tous" first.
    val ids = (if (showsAll) listOf(ALL_ID) else emptyList()) + items.map { it.id }
    val scroll = rememberScrollState()
    // Where each place sits along the row, in pixels: what scrolling a pick to the centre reads.
    val spans = remember { mutableStateMapOf<String, Pair<Float, Float>>() }
    var viewport by remember { mutableStateOf(0) }

    suspend fun centre(id: String) {
        val (left, right) = spans[id] ?: return
        val target = ((left + right) / 2 - viewport / 2f).toInt().coerceIn(0, scroll.maxValue)
        scroll.animateScrollTo(target)
    }
    LaunchedEffect(welcomed, welcomed?.let { spans[it] }) { welcomed?.let { centre(it) } }
    LaunchedEffect(selected, isGrid, spans[selected ?: ALL_ID]) { centre(selected ?: ALL_ID) }

    @Composable
    fun Place(id: String) {
        val tracked = Modifier.onGloballyPositioned { spans[id] = it.boundsInParent().left to it.boundsInParent().right }
        if (id == ALL_ID) {
            Box(tracked) { AllPlace(items, selected, size, isGrid) { selected?.let(onToggle) } }
        } else {
            val item = items.firstOrNull { it.id == id } ?: return
            Box(tracked.zIndex(if (id == welcomed) 1f else 0f)) {
                FriendAvatar(item, selected, size, isGrid, id == welcomed, onRemove, onToggle)
            }
        }
    }

    Box(modifier.onSizeChanged { viewport = it.width }.horizontalScroll(scroll)) {
        if (isGrid) {
            // The first row filled first: it takes the larger half, the second the rest.
            val split = (ids.size + 1) / 2
            Column(Modifier.padding(horizontal = 20.dp, vertical = 2.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                listOf(ids.take(split), ids.drop(split)).forEach { row ->
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
                        row.forEach { Place(it) }
                    }
                }
            }
        } else {
            Row(Modifier.padding(horizontal = 20.dp, vertical = 2.dp), horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.Top) {
                ids.forEach { Place(it) }
            }
        }
    }
}

/** Every friend at once: a dark disc with the first faces packed in it, as Messages draws a group. */
@Composable
private fun AllPlace(items: List<FriendAvatarItem>, selected: String?, size: Dp, isGrid: Boolean, onPick: () -> Unit) {
    val isPicked = selected == null
    PlaceLabel(
        L("Tous"),
        isPicked = isPicked,
        isFaded = !isPicked,
        size = size,
        isGrid = isGrid,
        modifier = Modifier
            .combinedClickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = onPick)
            .semantics(mergeDescendants = true) {
                contentDescription = L("Tous")
                this.selected = isPicked
            },
    ) {
        // Five on the large faces, three on the small ones, where a fourth and a fifth would shrink to dots.
        GroupFaces(items.take(if (isGrid) 3 else 5), size)
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun FriendAvatar(
    item: FriendAvatarItem,
    selected: String?,
    size: Dp,
    isGrid: Boolean,
    isWelcomed: Boolean,
    onRemove: ((String) -> Unit)?,
    onToggle: (String) -> Unit,
) {
    val isPicked = selected == item.id
    val isFaded = selected != null && !isPicked
    var menu by remember { mutableStateOf(false) }
    var removing by remember { mutableStateOf(false) }
    val haptics = LocalHapticFeedback.current
    Box {
        PlaceLabel(
            item.name,
            isPicked = isPicked,
            isFaded = isFaded,
            size = size,
            isGrid = isGrid,
            modifier = Modifier
                .combinedClickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = { onToggle(item.id) },
                    onLongClick = if (onRemove != null) {
                        {
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            menu = true
                        }
                    } else {
                        null
                    },
                )
                .semantics(mergeDescendants = true) {
                    contentDescription = item.name
                    this.selected = isPicked
                },
        ) {
            Box(Modifier.welcome(isWelcomed), contentAlignment = Alignment.Center) {
                // Behind the avatar and past it, as iOS's background: it takes no room, or the
                // row would grow to its 420 points and part the avatar from its name.
                if (isWelcomed) {
                    Box(Modifier.matchParentSize().wrapContentSize(unbounded = true)) {
                        ConfettiBurst(Modifier.requiredSize(420.dp))
                    }
                }
                AccountAvatarView(item.avatar, item.name, size)
                if (isWelcomed) Box(Modifier.requiredSize(size).border(3.dp, Color.White, CircleShape))
            }
        }
        MenuEntries(listOf(MenuEntry.Item(L("Retirer"), "person.badge.minus", destructive = true) { removing = true }), menu) { menu = false }
    }
    if (removing) {
        ConfirmationSheet(
            L("Retirer %@ de vos amis ?", item.name),
            listOf(ConfirmationChoice(L("Retirer"), destructive = true) { onRemove?.invoke(item.id) }),
            message = L("Vos bibliothèques ne seront plus partagées."),
        ) { removing = false }
    }
}

/**
 * One place in the row: the disc, ringed in white when picked, its name under it. The ring appears
 * on the disc itself, closing in from a little wider, and fades where it was; a plain fade when
 * motion is reduced.
 */
@Composable
private fun PlaceLabel(
    name: String,
    isPicked: Boolean,
    isFaded: Boolean,
    size: Dp,
    isGrid: Boolean,
    modifier: Modifier = Modifier,
    disc: @Composable () -> Unit,
) {
    val still = reduceMotion()
    val fade by animateFloatAsState(if (isFaded) 0.4f else 1f, tween(350), label = "fade")
    val ring by animateFloatAsState(if (isPicked) 1f else 0f, tween(350), label = "ring")
    val colors = Shiori.colors
    Column(
        modifier.width(size + if (isGrid) 12.dp else 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Box(
                Modifier
                    .size(size + if (isGrid) 6.dp else 8.dp)
                    .graphicsLayer {
                        alpha = ring
                        val grown = if (still) 1f else 1f + 0.18f * (1 - ring)
                        scaleX = grown
                        scaleY = grown
                    }
                    .border(2.dp, Color.White, CircleShape),
            )
            Box(Modifier.padding(if (isGrid) 3.dp else 4.dp).graphicsLayer { alpha = fade }) { disc() }
        }
        Text(
            name,
            style = (if (isGrid) Shiori.type.caption2 else Shiori.type.caption).copy(fontWeight = FontWeight.SemiBold),
            color = if (isFaded) colors.secondaryLabel else colors.label,
            maxLines = 1,
            textAlign = TextAlign.Center,
        )
    }
}

// A face's centre and radius, as fractions of the disc's diameter, measured on Messages' own group pictures.
private val largest = Triple(0.357f, 0.353f, 0.24f)
private val right = Triple(0.742f, 0.583f, 0.179f)
private val below = Triple(0.432f, 0.765f, 0.148f)
private val topRight = Triple(0.728f, 0.264f, 0.112f)
private val left = Triple(0.186f, 0.656f, 0.08f)

/**
 * Up to five faces packed in a dark disc, as Messages draws a group's picture: the largest at the
 * top left, a middle one on the right, a smaller one below, and the fourth and fifth, small, in the
 * gaps left. The faces touch nothing and keep one arrangement per count, so the disc only changes
 * when a friend comes or goes, and then the faces glide to their new places.
 */
@Composable
private fun GroupFaces(items: List<FriendAvatarItem>, size: Dp) {
    val spots = when (items.size) {
        0, 1 -> listOf(Triple(0.5f, 0.5f, 0.3f))
        2 -> listOf(largest, Triple(0.682f, 0.678f, 0.19f))
        3 -> listOf(largest, right, below)
        4 -> listOf(largest, right, below, topRight)
        else -> listOf(largest, right, below, topRight, left)
    }
    // Messages' dark disc: grey on black.
    Box(Modifier.size(size).background(Color(0xFF303030).copy(alpha = 0.88f), CircleShape)) {
        items.zip(spots).forEach { (item, spot) ->
            key(item.id) {
                val x by animateFloatAsState(spot.first, tween(400), label = "groupFaceX")
                val y by animateFloatAsState(spot.second, tween(400), label = "groupFaceY")
                val r by animateFloatAsState(spot.third, tween(400), label = "groupFaceR")
                val diameter = size * r * 2
                AccountAvatarView(item.avatar, item.name, diameter, Modifier.offset(size * x - diameter / 2, size * y - diameter / 2))
            }
        }
    }
}

/**
 * A friend's arrival: the avatar grows in past its size and settles, with a soft glow; the ring
 * and the confetti are drawn by the avatar's box.
 */
@Composable
private fun Modifier.welcome(isOn: Boolean): Modifier {
    if (!isOn) return this
    val scale = remember { Animatable(0.3f) }
    LaunchedEffect(Unit) {
        scale.animateTo(1.18f, spring(dampingRatio = 0.55f, stiffness = Spring.StiffnessMediumLow))
        delay(420)
        scale.animateTo(1f, tween(500))
    }
    return this
        .scale(scale.value)
        .shadow(16.dp, CircleShape, clip = false, ambientColor = Color.Yellow.copy(alpha = 0.45f), spotColor = Color.Yellow.copy(alpha = 0.45f))
}

private val previewItems = listOf(
    FriendAvatarItem("marc", "Marc", AccountAvatar.Hero(AvatarHero.KVOTHE)),
    FriendAvatarItem("sophie", "Sophie", AccountAvatar.Hero(AvatarHero.ALICE)),
    FriendAvatarItem("lea", "Léa", AccountAvatar.Hero(AvatarHero.KATNISS)),
    FriendAvatarItem("camille", "Camille", AccountAvatar.Initials),
)

private val manyPreviewItems = previewItems + listOf("Hugo", "Julien", "Chloé", "Thomas", "Inès", "Lucas", "Manon", "Paul", "Nina", "Adam", "Zoé").map {
    FriendAvatarItem(it.lowercase(), it, AccountAvatar.Initials)
}

@Preview(showBackground = true, heightDp = 900)
@Composable
private fun FriendAvatarPickerPreview() = PreviewSurface(dark = true) {
    Column(verticalArrangement = Arrangement.spacedBy(24.dp)) {
        FriendAvatarPicker(previewItems, null) {}
        FriendAvatarPicker(previewItems, "sophie") {}
        FriendAvatarPicker(previewItems, null, welcomed = "camille") {}
        FriendAvatarPicker(manyPreviewItems.take(9), "chloé") {}
        FriendAvatarPicker(manyPreviewItems, "manon") {}
    }
}
