package com.polyforms.shiori.features.home.components.organisms

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import com.polyforms.shiori.features.friends.Friend
import com.polyforms.shiori.features.friends.FriendsFixtures
import com.polyforms.shiori.shared.components.atoms.AccountAvatarView
import com.polyforms.shiori.shared.components.styles.plainClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.atoms.InteractiveStarRating
import com.polyforms.shiori.shared.components.atoms.ToolbarIconButton
import com.polyforms.shiori.shared.components.organisms.BookCover
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.platform.SheetBar
import com.polyforms.shiori.shared.platform.ShioriSheet
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.foundation.layout.Row
import com.polyforms.shiori.DebugFixtures
import com.polyforms.shiori.PreviewSurface

/**
 * "Lecture terminée": the cover, and the stars to give before marking it read. For a reader with
 * friends, "Le conseiller à" and their avatars under the stars: those picked get the book
 * recommended once it is read.
 */
@Composable
fun FinishedBookSheet(
    book: Book,
    /** The book is finished: the stars given, or null when none were, and the friends to recommend it to, none when nobody was picked. */
    onDone: (Double?, List<String>) -> Unit,
    onCancel: () -> Unit,
    /** Who the reader may recommend it to: read as the sheet opens, and a failed read shows no row rather than an error. A book kept to oneself is never offered. */
    loadFriends: suspend () -> List<Friend> = { emptyList() },
) {
    var rating by remember { mutableDoubleStateOf(0.0) }
    var friends by remember { mutableStateOf<List<Friend>>(emptyList()) }
    val picked = remember { mutableStateListOf<String>() }
    val haptics = LocalHapticFeedback.current
    LaunchedEffect(Unit) { haptics.performHapticFeedback(HapticFeedbackType.Confirm) }
    LaunchedEffect(Unit) { if (!book.hidden) friends = runCatching { loadFriends() }.getOrDefault(emptyList()) }
    ShioriSheet(onCancel) { _ ->
        SheetBar(
            leading = { ToolbarIconButton(L("Annuler"), "xmark", onClick = onCancel) },
            trailing = { ToolbarIconButton(L("Marquer lu"), "checkmark", prominent = true) { onDone(if (rating == 0.0) null else rating, picked.toList()) } },
        )
        Column(Modifier.fillMaxWidth().padding(bottom = 24.dp).navigationBarsPadding().animateContentSize(), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.padding(top = 4.dp).shadow(14.dp)) { BookCover(book, 116.dp, showsFormatBadge = false) }
            Text(L("Lecture terminée"), style = Shiori.type.title2, color = Shiori.colors.label, modifier = Modifier.padding(top = 22.dp))
            Text(book.title, style = Shiori.type.headline, color = Shiori.colors.label, textAlign = TextAlign.Center, maxLines = 2, modifier = Modifier.padding(top = 4.dp, start = 24.dp, end = 24.dp))
            Text(L("Qu'en avez-vous pensé ?"), style = Shiori.type.subheadline, color = Shiori.colors.secondaryLabel, modifier = Modifier.padding(top = 2.dp))
            Box(Modifier.padding(top = 16.dp)) { InteractiveStarRating(rating, { rating = it }, allowsUnset = false, scale = 1.25f) }
            AnimatedVisibility(friends.isNotEmpty(), enter = slideInVertically { it } + fadeIn()) {
                FriendsRow(friends, picked, Modifier.padding(top = 26.dp)) { id ->
                    if (id in picked) picked.remove(id) else picked.add(id)
                    haptics.performHapticFeedback(HapticFeedbackType.SegmentTick)
                }
            }
        }
    }
}

/** "Le conseiller à" and the friends' avatars: one tapped is picked — it swells into a ring, the others fade — tapped again, let go. */
@Composable
private fun FriendsRow(friends: List<Friend>, picked: List<String>, modifier: Modifier = Modifier, onToggle: (String) -> Unit) {
    val colors = Shiori.colors
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(L("Le conseiller à"), style = Shiori.type.subheadline.copy(fontWeight = FontWeight.SemiBold), color = colors.label, modifier = Modifier.padding(horizontal = 24.dp))
        LazyRow(contentPadding = PaddingValues(horizontal = 22.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            items(friends, key = { it.id }) { friend ->
                val isPicked = friend.id in picked
                val isFaded = picked.isNotEmpty() && !isPicked
                val alpha by animateFloatAsState(if (isFaded) 0.4f else 1f, label = "fade")
                val scale by animateFloatAsState(if (isPicked) 1.06f else 1f, spring(dampingRatio = 0.62f, stiffness = Spring.StiffnessMediumLow), label = "pick")
                Column(
                    Modifier
                        .width(58.dp)
                        .semantics {
                            contentDescription = friend.displayName
                            selected = isPicked
                        }
                        .plainClickable { onToggle(friend.id) },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Box(
                        Modifier
                            .graphicsLayer { scaleX = scale; scaleY = scale }
                            .border(if (isPicked) 2.dp else 0.dp, if (isPicked) colors.label else colors.label.copy(alpha = 0f), CircleShape)
                            .padding(3.dp),
                    ) {
                        AccountAvatarView(friend.avatar, friend.firstName, 46.dp, Modifier.graphicsLayer { this.alpha = alpha })
                    }
                    Text(
                        friend.displayName,
                        style = Shiori.type.caption.copy(fontWeight = FontWeight.SemiBold),
                        color = if (isFaded) colors.secondaryLabel else colors.label,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun FinishedBookSheetPreview() = PreviewSurface {
    FinishedBookSheet(DebugFixtures.reading[0], onDone = { _, _ -> }, onCancel = {}, loadFriends = { FriendsFixtures.friends })
}
