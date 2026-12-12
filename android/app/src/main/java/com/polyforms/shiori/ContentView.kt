package com.polyforms.shiori

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableStateSetOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.polyforms.shiori.shared.components.styles.backdropSource
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.zIndex
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.polyforms.shiori.features.friends.FriendsOverlays
import com.polyforms.shiori.features.friends.FriendsScreen
import com.polyforms.shiori.features.friends.InvitationRequest
import com.polyforms.shiori.features.book.BookScreen
import com.polyforms.shiori.features.listening.PlayerHost
import com.polyforms.shiori.features.listening.PlayerOverlay
import com.polyforms.shiori.features.listening.playerAccessory
import com.polyforms.shiori.features.home.HomeScreen
import com.polyforms.shiori.features.library.AddBookFlow
import com.polyforms.shiori.features.library.LibraryRequest
import com.polyforms.shiori.features.library.LibraryTab
import com.polyforms.shiori.features.series.SeriesRequest
import com.polyforms.shiori.features.news.NewsScreen
import com.polyforms.shiori.shared.DataChanges
import com.polyforms.shiori.shared.PushRegistrar
import androidx.compose.runtime.LaunchedEffect
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.platform.FloatingTabBar
import com.polyforms.shiori.shared.platform.NavigationStack
import com.polyforms.shiori.shared.platform.Navigator
import com.polyforms.shiori.shared.platform.TabBarFold
import com.polyforms.shiori.shared.platform.LocalBarFold
import com.polyforms.shiori.shared.platform.animatedBarFold
import com.polyforms.shiori.shared.platform.BottomRoom
import com.polyforms.shiori.shared.platform.LocalBottomCovered
import com.polyforms.shiori.shared.components.molecules.GeneratingPillHost
import com.polyforms.shiori.features.listening.components.organisms.PlayerAccessoryHeight
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.navigationBars
import com.polyforms.shiori.shared.platform.TabItem
import androidx.compose.ui.input.nestedscroll.nestedScroll
import java.time.Instant

enum class TabSelection {
    HOME, LIBRARY, NEWS, FRIENDS, SCAN;

    val label: String
        get() = when (this) {
            HOME -> L("Accueil")
            LIBRARY -> L("Bibliothèque")
            NEWS -> L("Actu")
            FRIENDS -> L("Amis")
            SCAN -> L("Scanner")
        }

    val symbol: String
        get() = when (this) {
            HOME -> "house"
            LIBRARY -> "book"
            NEWS -> "newspaper"
            FRIENDS -> "person.2"
            // A plain plus: the sheet it opens adds a book many ways, not only by photo, so a camera would promise too little.
            SCAN -> "plus"
        }
}

/** Mutable routing the tabs share: what the dashboard asked the Library, Découvrir or Amis to show. */
class AppRouter {
    var selectedTab by mutableStateOf(TabSelection.HOME)
    var showAddSheet by mutableStateOf(false)

    /** The empty home's « Scanner une étagère »: the shelf scan straight away, the add sheet's gate kept. */
    var opensShelf by mutableStateOf(false)
    var libraryRequest by mutableStateOf<LibraryRequest?>(null)
    var seriesRequest by mutableStateOf<SeriesRequest?>(null)
    var invitation by mutableStateOf<InvitationRequest?>(null)

    /** The friend a Découvrir pill asked for, handed to the Amis tab. */
    var friendRequest by mutableStateOf<String?>(null)

    /** The friend an invitation just joined, celebrated on the Amis tab. */
    var welcomedFriend by mutableStateOf<String?>(null)

    /** Opens the Amis tab on a friend. */
    fun showFriend(friendId: String) {
        friendRequest = friendId
        selectedTab = TabSelection.FRIENDS
    }

    /** Opens the Library on what the dashboard asked for. */
    fun openLibrary(request: LibraryRequest) {
        libraryRequest = request
        selectedTab = TabSelection.LIBRARY
    }

    /** Opens the Library's sagas, as the dashboard's series card asks. */
    fun openSeries(request: SeriesRequest) {
        seriesRequest = request
        selectedTab = TabSelection.LIBRARY
    }
}

/** The routing of the tabs, for the screens that send the reader to another tab. */
val LocalAppRouter = staticCompositionLocalOf { AppRouter() }

/** Whether the tab the calling screen is in is the one shown: false while it waits under another. */
val LocalTabIsShown = compositionLocalOf { true }

/**
 * The app once signed in: four tabs, each its own navigation stack kept alive, and the scan
 * button detached at the bar's end, which opens the add sheet rather than a tab. The bar folds
 * away while a page scrolls down; the search waits, hidden, as on iOS, until it finds a new home.
 */
@Composable
fun ContentView(router: AppRouter = remember { AppRouter() }) {
    val navigators = remember { TabSelection.entries.associateWith { Navigator() } }
    val holder = rememberSaveableStateHolder()
    val fold = remember { TabBarFold() }
    val opened = remember { mutableStateSetOf(TabSelection.HOME) }
    var backgroundedAt by remember { mutableStateOf<Instant?>(null) }

    // A return to the front after a while: every open screen reads again, as on iOS.
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { if (backgroundedAt == null) backgroundedAt = Instant.now() }
    LifecycleEventEffect(Lifecycle.Event.ON_START) {
        if (backgroundedAt != null) DataChanges.post(null)
        backgroundedAt = null
    }

    CompositionLocalProvider(LocalAppRouter provides router) {
    PlayerHost {
    val permission = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.RequestPermission()) { granted ->
        PushRegistrar.pendingAnswer?.complete(granted)
    }
    LaunchedEffect(Unit) {
        PushRegistrar.requester = {
            if (android.os.Build.VERSION.SDK_INT < 33) {
                true
            } else {
                val answer = kotlinx.coroutines.CompletableDeferred<Boolean>()
                PushRegistrar.pendingAnswer = answer
                permission.launch(android.Manifest.permission.POST_NOTIFICATIONS)
                answer.await()
            }
        }
        PushRegistrar.refreshRegistration()
    }
    LaunchedEffect(Unit) { PushRegistrar.openNews.collect { router.selectedTab = TabSelection.NEWS } }
    LaunchedEffect(Unit) { PushRegistrar.openLibrary.collect { router.selectedTab = TabSelection.LIBRARY } }
    var goodreadsFile by remember { mutableStateOf<android.net.Uri?>(null) }
    LaunchedEffect(Unit) {
        MainActivity.goodreadsFiles.collect {
            @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
            MainActivity.goodreadsFiles.resetReplayCache()
            goodreadsFile = it
        }
    }
    goodreadsFile?.let { file ->
        com.polyforms.shiori.shared.platform.FullScreenCover(onDismiss = { goodreadsFile = null }) {
            com.polyforms.shiori.features.goodreads.GoodreadsImportScreen(file = file) { goodreadsFile = null }
        }
    }
    LaunchedEffect(Unit) {
        MainActivity.invitations.collect {
            @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
            MainActivity.invitations.resetReplayCache()
            router.invitation = InvitationRequest(it)
        }
    }
    val contentTabs = listOf(TabSelection.HOME, TabSelection.LIBRARY, TabSelection.NEWS, TabSelection.FRIENDS)
    val backdrop = com.polyforms.shiori.shared.components.styles.rememberBackdrop()
    LaunchedEffect(router.selectedTab) { opened += router.selectedTab }
    val accessory = playerAccessory()
    // One spring for the bar's fold, shared by the bar, the capsule riding it and the player
    // shrinking back into that capsule.
    val barFold = animatedBarFold(fold.isMinimized)
    // What the bar and the title playing cover, handed to every page beneath for its foot.
    val covered = BottomRoom.covered(
        navigation = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding(),
        accessory = if (accessory != null) PlayerAccessoryHeight else null,
    )
    CompositionLocalProvider(LocalBottomCovered provides covered) {
    Box(Modifier.fillMaxSize().nestedScroll(fold.connection)) {
        // The tabs' pages, recorded so the floating bar blurs what scrolls under it.
        Box(Modifier.fillMaxSize().backdropSource(backdrop)) {
        contentTabs.forEach { tab ->
            val visible = router.selectedTab == tab
            Box(Modifier.fillMaxSize().graphicsLayer { alpha = if (visible) 1f else 0f }.zIndex(if (visible) 1f else 0f)) {
                // A tab once opened stays alive under the others, as iOS keeps a TabView's tabs:
                // coming back finds it as it was left, with nothing to compose or load again.
                if (visible || tab in opened) {
                    holder.SaveableStateProvider(tab) {
                        CompositionLocalProvider(LocalTabIsShown provides visible) {
                        NavigationStack(navigators.getValue(tab), active = visible) {
                            when (tab) {
                                TabSelection.HOME -> HomeScreen()
                                TabSelection.LIBRARY -> LibraryTab()
                                TabSelection.NEWS -> NewsScreen()
                                TabSelection.FRIENDS -> FriendsScreen(router.friendRequest, router.welcomedFriend) {
                                    router.friendRequest = null
                                    router.welcomedFriend = null
                                }
                                TabSelection.SCAN -> Unit
                            }
                        }
                        }
                    }
                }
            }
        }
        }
        // The bar stays over pushed pages too, as iOS keeps it, folding as they scroll; each
        // scrolled page leaves [pageEndRoom] at its foot.
        run {
            Box(Modifier.align(Alignment.BottomCenter).zIndex(2f)) {
                CompositionLocalProvider(com.polyforms.shiori.shared.components.styles.LocalBackdrop provides backdrop) {
                FloatingTabBar(
                    tabs = contentTabs.map { TabItem(it, it.label, it.symbol) },
                    selected = router.selectedTab,
                    onSelect = { tab ->
                        if (tab == router.selectedTab) navigators.getValue(tab).popToRoot() else router.selectedTab = tab
                    },
                    trailing = TabItem(TabSelection.SCAN, TabSelection.SCAN.label, TabSelection.SCAN.symbol),
                    onTrailing = { router.showAddSheet = true },
                    minimized = fold.isMinimized,
                    onExpand = { fold.isMinimized = false },
                    accessory = accessory,
                    fold = barFold,
                )
                }
            }
        }
        // The shelf books the AI is bringing in, counted over the tab bar whatever tab is open.
        Box(Modifier.matchParentSize().zIndex(3f)) {
            GeneratingPillHost(com.polyforms.shiori.features.scan.AIImport.isRunning, com.polyforms.shiori.features.scan.AIImport.label)
        }
    }
    }
        AddBookFlow(router)
        FriendsOverlays(router)
        CompositionLocalProvider(LocalBarFold provides barFold) {
            PlayerOverlay { bookId -> navigators.getValue(router.selectedTab).push { BookScreen(bookId) } }
        }
    }
    }
}
