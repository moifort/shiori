package com.polyforms.shiori.features.library.components.organisms

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.library.ShareList
import com.polyforms.shiori.features.library.ShareListState
import com.polyforms.shiori.features.library.ShareMessage
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.ShioriDivider
import com.polyforms.shiori.shared.components.styles.Symbol
import com.polyforms.shiori.shared.components.styles.plainClickable
import com.polyforms.shiori.shared.platform.ShioriSheet

/**
 * "Partager", opened from the button beside the filter of "Livres": the three lists a reader sends
 * a friend, each with what it holds, the same whatever the page it is opened from. A tap hands the
 * message to the system's share sheet at once. A list with nothing in it stays, greyed, so the
 * sheet keeps its shape.
 */
@Composable
fun ShareListsSheet(state: (ShareList) -> ShareListState, onShare: (ShareMessage) -> Unit, onRetry: () -> Unit, onDismiss: () -> Unit) {
    val colors = Shiori.colors
    ShioriSheet(onDismiss) { dismiss ->
        Column(Modifier.fillMaxWidth().padding(20.dp).navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(L("Partager"), style = Shiori.type.title3.copy(fontWeight = FontWeight.Bold), color = colors.label, modifier = Modifier.weight(1f))
                Box(Modifier.size(32.dp).clip(CircleShape).background(colors.secondaryGroupedBackground).plainClickable { dismiss() }, contentAlignment = Alignment.Center) {
                    Icon(Symbol("xmark"), L("Fermer"), Modifier.size(14.dp), tint = colors.secondaryLabel)
                }
            }
            Column(Modifier.clip(RoundedCornerShape(22.dp)).background(colors.secondaryGroupedBackground)) {
                ShareList.entries.forEachIndexed { index, list ->
                    if (index > 0) ShioriDivider(Modifier.padding(start = 54.dp))
                    ShareListRow(list, state(list), onShare, onRetry)
                }
            }
        }
    }
}

@Composable
private fun ShareListRow(list: ShareList, state: ShareListState, onShare: (ShareMessage) -> Unit, onRetry: () -> Unit) {
    val colors = Shiori.colors
    val enabled = state is ShareListState.Ready && !state.message.isEmpty
    val failed = state is ShareListState.Failed
    val tint = if (enabled || failed) colors.label else colors.tertiaryLabel
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 62.dp)
            .testTag("share-${list.tag}")
            .plainClickable(enabled = enabled || failed) {
                when {
                    state is ShareListState.Ready && !state.message.isEmpty -> onShare(state.message)
                    failed -> onRetry()
                }
            }
            .padding(horizontal = 16.dp, vertical = 13.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Icon(Symbol(list.symbol), null, Modifier.size(24.dp), tint = tint)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(list.title, style = Shiori.type.body, color = tint)
            Text(detail(list, state), style = Shiori.type.subheadline, color = if (enabled || failed) colors.secondaryLabel else colors.tertiaryLabel)
        }
        AnimatedVisibility(enabled, enter = fadeIn(), exit = fadeOut()) {
            Icon(Symbol("square.and.arrow.up"), null, Modifier.size(20.dp), tint = colors.tertiaryLabel)
        }
    }
}

private fun detail(list: ShareList, state: ShareListState): String = when (state) {
    ShareListState.Loading -> L("Chargement…")
    ShareListState.Failed -> L("Indisponible, toucher pour réessayer")
    is ShareListState.Ready -> {
        val message = state.message
        when {
            message.isEmpty -> list.emptyLabel
            list == ShareList.WISHLIST -> L("%lld livres de votre liste d'envies", message.bookCount)
            message.seriesCount > 0 -> "${L("%lld livres", message.bookCount)}, ${L("%lld séries", message.seriesCount)}"
            else -> L("%lld livres", message.bookCount)
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun ShareListsSheetPreview() = PreviewSurface {
    ShareListsSheet(
        state = {
            when (it) {
                ShareList.LOVED -> ShareListState.Ready(ShareMessage("", 14, 3))
                ShareList.READ_LAST_YEAR -> ShareListState.Loading
                ShareList.WISHLIST -> ShareListState.Ready(ShareMessage("", 0, 0))
            }
        },
        onShare = {},
        onRetry = {},
        onDismiss = {},
    )
}
