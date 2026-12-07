package com.polyforms.shiori.features.friends

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.polyforms.shiori.features.friends.components.organisms.FriendToolbarTag
import com.polyforms.shiori.features.home.components.pages.StatisticsAction
import com.polyforms.shiori.features.home.components.pages.StatisticsOwner
import com.polyforms.shiori.features.home.components.pages.StatisticsPage
import com.polyforms.shiori.features.library.LibraryFilter
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.components.molecules.FailureState
import com.polyforms.shiori.shared.components.styles.ShioriTheme
import com.polyforms.shiori.shared.isCancellation
import com.polyforms.shiori.shared.platform.ScreenBar
import com.polyforms.shiori.shared.platform.currentNavigator
import com.polyforms.shiori.shared.reportError

/**
 * A friend's "Statistiques", connected: the reader's own statistics page over the books the friend
 * shares. The read-this-year figure and the pile open the friend's "Livres" on that status; a
 * cover opens their book page. Their favourites and the genres are the reader's own screens, so
 * they open nothing here.
 */
@Composable
fun FriendStatisticsScreen(friend: Friend, client: FriendsClient = FriendsClient.live) {
    val navigator = currentNavigator
    var statistics by remember { mutableStateOf<FriendStatistics?>(null) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    suspend fun load() {
        try {
            val fetched = client.statistics(friend.userId)
            if (fetched != null) {
                statistics = fetched
                errorMessage = null
            } else {
                errorMessage = L("Ce lecteur ne partage plus sa bibliothèque avec vous.")
            }
        } catch (error: Throwable) {
            if (!isCancellation(error)) errorMessage = reportError(error)
        }
    }

    LaunchedEffect(friend.userId) { load() }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        AnimatedContent(statistics, transitionSpec = { fadeIn() togetherWith fadeOut() }, label = "friendStatistics") { shown ->
            if (shown != null) {
                StatisticsPage(shown.dashboard, shown.years, StatisticsOwner(friend.displayName, friend.avatar)) { action ->
                    when (action) {
                        is StatisticsAction.ShowLibrary -> (action.request.filter as? LibraryFilter.Status)?.let { filter ->
                            navigator.push { FriendLibraryScreen(friend.userId, friend.displayName, initialStatus = filter.status) }
                        }
                        is StatisticsAction.OpenBook -> navigator.push { FriendBookScreen(friend.userId, action.book.id, friend.displayName) }
                        StatisticsAction.OpenGenres -> Unit
                    }
                }
            } else {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    val failure = errorMessage
                    if (failure != null) {
                        ShioriTheme(dark = true) {
                            FailureState(L("Impossible de charger ses statistiques"), failure) { load() }
                        }
                    } else {
                        CircularProgressIndicator(color = Color.White)
                    }
                }
            }
        }
        // Whose figures these are, as on the friend's book page; the hero says the rest.
        ScreenBar(title = "") {
            FriendToolbarTag(friend.displayName, friend.avatar, Modifier.semantics { contentDescription = L("Statistiques de %@", friend.displayName) })
        }
    }
}
