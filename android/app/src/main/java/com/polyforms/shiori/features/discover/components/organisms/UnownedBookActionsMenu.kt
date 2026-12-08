package com.polyforms.shiori.features.discover.components.organisms

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.platform.ConfirmationChoice
import com.polyforms.shiori.shared.platform.ConfirmationSheet
import com.polyforms.shiori.shared.platform.MenuEntry
import com.polyforms.shiori.shared.platform.ToolbarMenuButton
import kotlinx.coroutines.launch

/**
 * The "…" in the corner of a book nobody here holds, as on a book of the library: what the page
 * does not draw. A cover picked here is the book's for every reader; "Retirer de la liste", last and
 * in red, takes a wish off the list once asked, as a book's "Supprimer" is. `extra` is what a page
 * adds over the cover: a discovery's eye, when "Guetter" took its place in the hero.
 */
@Composable
fun UnownedBookActionsMenu(
    onChooseCover: () -> Unit,
    extra: List<MenuEntry> = emptyList(),
    /** Null draws no "Retirer de la liste". */
    onRemoveFromList: (suspend () -> Unit)? = null,
) {
    val scope = rememberCoroutineScope()
    var confirmsRemoval by remember { mutableStateOf(false) }
    val removal = if (onRemoveFromList != null) {
        listOf(MenuEntry.Item(L("Retirer de la liste"), "bookmark.slash", destructive = true) { confirmsRemoval = true })
    } else {
        emptyList()
    }
    ToolbarMenuButton(
        L("Plus d'actions"),
        "ellipsis",
        extra + MenuEntry.Item(L("Couverture"), "photo", action = onChooseCover) + removal,
    )
    if (confirmsRemoval && onRemoveFromList != null) {
        // Asked first, as a book's "Supprimer" is.
        ConfirmationSheet(
            L("Retirer de la liste d'envies ?"),
            listOf(ConfirmationChoice(L("Retirer"), destructive = true) { scope.launch { onRemoveFromList() } }),
        ) { confirmsRemoval = false }
    }
}

@Preview(showBackground = true)
@Composable
private fun UnownedBookActionsMenuPreview() = PreviewSurface {
    Box(Modifier.padding(16.dp)) { UnownedBookActionsMenu(onChooseCover = {}, onRemoveFromList = {}) }
}
