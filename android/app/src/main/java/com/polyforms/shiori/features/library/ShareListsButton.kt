package com.polyforms.shiori.features.library

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.polyforms.shiori.features.library.components.organisms.ShareListsMenu
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.platform.ShioriAlert
import com.polyforms.shiori.shared.platform.shareText
import kotlinx.coroutines.launch

/**
 * "Partager", connected: the menu of the three lists, each read when picked, then handed to the
 * system's share sheet, or an alert when it holds nothing. The same on every page that offers it:
 * the library's, the pile's and the wish list's "Livres", the home and the library. The iOS
 * `ShareListsButton`.
 */
@Composable
fun ShareListsButton(modifier: Modifier = Modifier, client: ShareListsClient = ShareListsClient.live) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val model = remember { ShareListsViewModel(client) }
    ShareListsMenu(model.reading, modifier) { list -> scope.launch { model.share(list) } }
    val shared = model.shared
    if (shared != null) {
        LaunchedEffect(shared) {
            model.shared = null
            context.shareText(shared.text)
        }
    }
    when (val notice = model.notice) {
        is ShareListNotice.Empty -> ShioriAlert(notice.list.emptyTitle, L("Rien à partager pour l'instant."), onDismiss = { model.notice = null })
        ShareListNotice.Failed -> ShioriAlert(
            L("Partage impossible"),
            L("La liste n'a pas pu être lue. Réessayez dans un instant."),
            onDismiss = { model.notice = null },
        )
        null -> Unit
    }
}
