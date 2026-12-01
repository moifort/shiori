package com.polyforms.shiori.features.friends.components.pages

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.DebugFixtures
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.friends.Friend
import com.polyforms.shiori.features.friends.FriendsFixtures
import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.atoms.AccountAvatarView
import com.polyforms.shiori.shared.components.atoms.ToolbarIconButton
import com.polyforms.shiori.shared.components.molecules.MessageBubble
import com.polyforms.shiori.shared.components.organisms.BookCover
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.Symbol
import com.polyforms.shiori.shared.components.styles.plainClickable
import com.polyforms.shiori.shared.platform.SheetBar
import com.polyforms.shiori.shared.platform.ShioriSheet
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val AVATAR_SIZE = 62.dp

/** How long "Conseillé à …" stays before the sheet closes on its own. */
private const val CONFIRMATION_DELAY_MS = 1400L

/**
 * "Conseiller à un ami", from a book read: the book, the friends as avatars to pick — one or
 * several, those it went to already greyed and checked — and the words they will read with it, in
 * the reader's own bubble. The paper plane sends; the sheet then says to whom, the friend's avatar
 * settling on the tilted cover, and closes itself.
 */
@Composable
fun RecommendToFriendSheet(
    book: Book,
    friends: List<Friend>,
    /** The friends it went to already: greyed, checked, not picked again. */
    alreadySent: Set<String> = emptySet(),
    /** Sends to the friends picked; answers whether it went. */
    onSend: suspend (List<String>) -> Boolean,
    onClose: () -> Unit,
) {
    ShioriSheet(onClose) { dismiss ->
        RecommendToFriendContent(book, friends, alreadySent, onSend, dismiss)
    }
}

/** The sheet's content, apart from the sheet, so a preview draws it picked or sent. */
@Composable
fun RecommendToFriendContent(
    book: Book,
    friends: List<Friend>,
    alreadySent: Set<String>,
    onSend: suspend (List<String>) -> Boolean,
    onClose: () -> Unit,
    /** Opens already sent to these friends, for a preview of the confirmation. */
    shownSent: List<Friend>? = null,
    /** Opens with these friends picked, for a preview. */
    shownPicked: List<String> = emptyList(),
) {
    val picked = remember { mutableStateListOf<String>().apply { addAll(shownPicked) } }
    var sending by remember { mutableStateOf(false) }
    // The friends it just went to: the sheet says so, then closes.
    var sent by remember { mutableStateOf(shownSent) }
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current

    fun send() {
        val ids = picked.toList()
        sending = true
        scope.launch {
            val went = onSend(ids)
            sending = false
            if (!went) return@launch
            haptics.performHapticFeedback(HapticFeedbackType.Confirm)
            sent = friends.filter { it.id in ids }
            delay(CONFIRMATION_DELAY_MS)
            onClose()
        }
    }

    Column(Modifier.fillMaxWidth().height(560.dp)) {
        if (sent == null) {
            SheetBar(
                L("Conseiller à un ami"),
                leading = { ToolbarIconButton(L("Annuler"), "xmark") { onClose() } },
                trailing = { ToolbarIconButton(L("Envoyer"), "paperplane.fill", prominent = true, enabled = picked.isNotEmpty() && !sending) { send() } },
            )
        } else {
            Box(Modifier.height(64.dp))
        }
        AnimatedContent(
            sent,
            transitionSpec = { (fadeIn(tween(450)) + scaleIn(tween(450), initialScale = 0.96f)) togetherWith fadeOut(tween(300)) },
            label = "recommend",
        ) { shown ->
            if (shown != null) {
                SentConfirmation(book, shown)
            } else {
                Picker(book, friends, alreadySent, picked) { id ->
                    if (id in picked) picked.remove(id) else picked.add(id)
                    haptics.performHapticFeedback(HapticFeedbackType.SegmentTick)
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Picker(book: Book, friends: List<Friend>, alreadySent: Set<String>, picked: List<String>, onToggle: (String) -> Unit) {
    val colors = Shiori.colors
    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 22.dp, end = 22.dp, top = 12.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(26.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
            BookCover(book, width = 52.dp, showsFormatBadge = false)
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(book.title, style = Shiori.type.headline, color = colors.label, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(book.authorLine, style = Shiori.type.subheadline, color = colors.secondaryLabel, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            friends.forEach { friend ->
                FriendChoice(friend, isSent = friend.id in alreadySent, isPicked = friend.id in picked, anyPicked = picked.isNotEmpty()) { onToggle(friend.id) }
            }
        }
        // What the bubble is: the words the friend reads with the book.
        val names = friends.filter { it.id in picked }.map { it.displayName }
        val caption = if (names.size == 1) L("Ce que %@ lira avec le livre", names[0]) else L("Ce que vos amis liront avec le livre")
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            MessageBubble(L("Je te le conseille."), isMine = true)
            Text(caption, style = Shiori.type.caption, color = colors.secondaryLabel)
        }
    }
}

@Composable
private fun FriendChoice(friend: Friend, isSent: Boolean, isPicked: Boolean, anyPicked: Boolean, onClick: () -> Unit) {
    val colors = Shiori.colors
    val isFaded = !isSent && anyPicked && !isPicked
    val alpha by animateFloatAsState(if (isSent) 0.55f else if (isFaded) 0.4f else 1f, label = "fade")
    val scale by animateFloatAsState(if (isPicked) 1.04f else 1f, spring(dampingRatio = 0.62f, stiffness = Spring.StiffnessMediumLow), label = "pick")
    Column(
        Modifier
            .width(AVATAR_SIZE + 12.dp)
            .semantics {
                contentDescription = friend.displayName
                selected = isPicked
            }
            .then(if (isSent) Modifier else Modifier.plainClickable(onClick = onClick)),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.graphicsLayer { scaleX = scale; scaleY = scale }) {
            Box(
                Modifier.border(if (isPicked) 2.dp else 0.dp, if (isPicked) colors.label else colors.label.copy(alpha = 0f), CircleShape).padding(4.dp),
            ) {
                AccountAvatarView(friend.avatar, friend.firstName, AVATAR_SIZE, Modifier.graphicsLayer { this.alpha = alpha })
            }
            if (isSent) {
                Box(
                    Modifier
                        .align(Alignment.BottomEnd)
                        .size(22.dp)
                        .background(colors.label, CircleShape)
                        .border(2.dp, colors.background, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Symbol("checkmark"), null, Modifier.size(12.dp), tint = colors.background)
                }
            }
        }
        Text(
            if (isSent) L("Déjà conseillé") else friend.displayName,
            style = Shiori.type.caption.copy(fontWeight = FontWeight.SemiBold),
            color = if (isSent || isFaded) colors.secondaryLabel else colors.label,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** The send said: the cover tilts, the friends' avatars settle on its corner, the check draws itself, and the line names them. */
@Composable
private fun SentConfirmation(book: Book, friends: List<Friend>) {
    val colors = Shiori.colors
    var settled by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        delay(100)
        settled = true
    }
    val progress by animateFloatAsState(if (settled) 1f else 0f, spring(dampingRatio = 0.62f, stiffness = Spring.StiffnessLow), label = "settle")
    // "Conseillé à Sophie", "… à Sophie et Marc", "… à Sophie et 2 autres".
    val names = friends.map { it.displayName }
    val title = when (names.size) {
        0 -> ""
        1 -> L("Conseillé à %@", names[0])
        2 -> L("Conseillé à %@ et %@", names[0], names[1])
        else -> L("Conseillé à %@ et %lld autres", names[0], names.size - 1)
    }
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 24.dp).semantics(mergeDescendants = true) {},
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(Modifier.padding(top = 40.dp)) {
            BookCover(book, width = 110.dp, showsFormatBadge = false, modifier = Modifier.graphicsLayer { rotationZ = -4f * progress })
            Row(
                Modifier
                    .align(Alignment.BottomEnd)
                    .offset(x = 18.dp, y = 14.dp)
                    .graphicsLayer {
                        val s = 0.2f + 0.8f * progress
                        scaleX = s
                        scaleY = s
                        alpha = progress.coerceIn(0f, 1f)
                    },
                horizontalArrangement = Arrangement.spacedBy((-10).dp),
            ) {
                friends.take(3).forEach { friend ->
                    Box(Modifier.background(colors.background, CircleShape).padding(3.dp)) {
                        AccountAvatarView(friend.avatar, friend.firstName, 48.dp)
                    }
                }
            }
        }
        Box(
            Modifier
                .padding(top = 36.dp)
                .size(56.dp)
                .graphicsLayer {
                    val s = 0.5f + 0.5f * progress
                    scaleX = s
                    scaleY = s
                    alpha = progress.coerceIn(0f, 1f)
                }
                .background(colors.label, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Symbol("checkmark"), null, Modifier.size(26.dp), tint = colors.background)
        }
        Text(
            title,
            style = Shiori.type.title2.copy(fontWeight = FontWeight.Bold),
            color = colors.label,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 16.dp),
        )
        Text(
            if (friends.size == 1) L("Le livre apparaît sur son accueil.") else L("Le livre apparaît sur leur accueil."),
            style = Shiori.type.subheadline,
            color = colors.secondaryLabel,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 4.dp),
        )
    }
}

@Preview(showBackground = true)
@Composable
private fun RecommendToFriendSheetPreview() = PreviewSurface {
    RecommendToFriendContent(
        DebugFixtures.reading.first(),
        FriendsFixtures.friends,
        alreadySent = setOf(FriendsFixtures.friends.last().id),
        onSend = { true },
        onClose = {},
        shownPicked = listOf(FriendsFixtures.friends.first().id),
    )
}

@Preview(showBackground = true)
@Composable
private fun RecommendToFriendSentPreview() = PreviewSurface {
    RecommendToFriendContent(
        DebugFixtures.reading.first(),
        FriendsFixtures.friends,
        alreadySent = emptySet(),
        onSend = { true },
        onClose = {},
        shownSent = FriendsFixtures.friends.take(1),
    )
}
