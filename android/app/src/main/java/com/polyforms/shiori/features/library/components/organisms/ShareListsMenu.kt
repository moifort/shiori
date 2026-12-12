package com.polyforms.shiori.features.library.components.organisms

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.library.ShareList
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.atoms.ToolbarIconButton
import com.polyforms.shiori.shared.components.styles.Shiori
import com.polyforms.shiori.shared.components.styles.glass
import com.polyforms.shiori.shared.platform.MenuEntries
import com.polyforms.shiori.shared.platform.MenuEntry

/**
 * "Partager": the share button, beside a page's filter or its avatar, whose menu offers the three
 * lists a reader sends a friend — no title, no count: a list is read only once picked. While it is
 * read, the button turns. The iOS `ShareListsMenu`.
 */
@Composable
fun ShareListsMenu(reading: ShareList?, modifier: Modifier = Modifier, onShare: (ShareList) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    Box(modifier.testTag("share-lists")) {
        if (reading == null) {
            ToolbarIconButton(L("Partager"), "square.and.arrow.up") { expanded = true }
        } else {
            Box(
                Modifier.size(44.dp).clip(CircleShape).glass(CircleShape).semantics { contentDescription = L("Partager") },
                contentAlignment = Alignment.Center,
            ) {
                CircularProgressIndicator(Modifier.size(18.dp), color = Shiori.colors.label, strokeWidth = 2.dp)
            }
        }
        MenuEntries(
            ShareList.entries.map { list -> MenuEntry.Item(list.title, list.symbol) { onShare(list) } },
            expanded && reading == null,
        ) { expanded = false }
    }
}

@Preview(showBackground = true)
@Composable
private fun ShareListsMenuPreview() = PreviewSurface {
    ShareListsMenu(reading = null) {}
}

@Preview(showBackground = true)
@Composable
private fun ShareListsMenuReadingPreview() = PreviewSurface {
    ShareListsMenu(reading = ShareList.LOVED) {}
}
