package com.polyforms.shiori

import com.polyforms.shiori.shared.components.molecules.GeneratingPillHost
import com.polyforms.shiori.shared.components.styles.backdropSource
import com.polyforms.shiori.shared.platform.ScreenBar
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.navigationBars

import androidx.compose.ui.unit.dp
import com.polyforms.shiori.shared.components.molecules.ConfirmationHost

import androidx.compose.foundation.layout.fillMaxWidth

import androidx.compose.foundation.layout.padding

import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.navigationBarsPadding

import com.polyforms.shiori.shared.BookFormat

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import com.polyforms.shiori.shared.platform.ScrollAwayBar
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import com.polyforms.shiori.features.discover.components.organisms.DiscoveryChoices
import com.polyforms.shiori.features.home.components.pages.HomeHeader
import com.polyforms.shiori.features.home.components.pages.HomePage
import com.polyforms.shiori.features.book.BookFixtures
import com.polyforms.shiori.features.book.components.pages.BookPage
import com.polyforms.shiori.features.listening.AudiblePlayers
import com.polyforms.shiori.features.listening.ListeningQueuePreviews
import com.polyforms.shiori.features.listening.ListeningTitlePreview
import com.polyforms.shiori.features.listening.Playback
import com.polyforms.shiori.features.listening.components.pages.PlayerPage
import com.polyforms.shiori.features.listening.components.pages.PlayerPageItem
import com.polyforms.shiori.features.listening.preview
import com.polyforms.shiori.shared.platform.NavigationStack
import com.polyforms.shiori.shared.platform.ScreenBar
import com.polyforms.shiori.features.discover.book
import com.polyforms.shiori.features.discover.describedForPreview
import com.polyforms.shiori.features.discover.release
import com.polyforms.shiori.features.wishlist.release as wishRelease

/**
 * Pages drawn from their fixtures, opened by `adb shell am start … --es preview <name>` on a
 * debug build: how a screen is captured without a server, as the iOS previews are.
 */
@Composable
fun DebugPreviews(name: String) {
    if (name.startsWith("end-")) return PageEndPreview(name.removePrefix("end-"))
    NavigationStack {
        when (name) {
            "book" -> BookPage(
                BookFixtures.previewPaper,
                isSaving = false,
                onSetStatus = {},
                onRate = {},
                onOpenSeries = {},
                onEdit = {},
                onEditGenre = {},
                onEditRecommendation = {},
                onEditNote = {},
                onEditField = {},
            )
            "home" -> androidx.compose.foundation.layout.Box(
                androidx.compose.ui.Modifier.fillMaxSize().background(com.polyforms.shiori.shared.components.styles.Shiori.colors.groupedBackground),
            ) {
                HomePage(
                    DebugFixtures.dashboard,
                    emptyList(),
                    emptySet(),
                    DebugFixtures.discoveries,
                    isSearchingDiscoveries = false,
                    discoveryChoices = remember { DiscoveryChoices() },
                    onDiscoveryChoice = { _, _ -> true },
                    onRefresh = {},
                    header = { HomeHeader(false, avatar = {}) {} },
                ) {}
            }
            "statistics" -> com.polyforms.shiori.features.home.HomeStatisticsScreen(DebugFixtures.dashboard, {}, previewStatistics())
            "genres" -> com.polyforms.shiori.features.home.GenreInsightsScreen(previewStatistics())
            "launch" -> com.polyforms.shiori.shared.shell.LaunchCurtain()
            "add" -> androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(com.polyforms.shiori.shared.components.styles.Shiori.colors.groupedBackground)) {
                com.polyforms.shiori.features.library.components.organisms.AddBookSheet(false, { emptyList() }, {}) {}
            }
            "review" -> androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(com.polyforms.shiori.shared.components.styles.Shiori.colors.groupedBackground)) {
                com.polyforms.shiori.features.scan.components.pages.ScanReviewPage(
                    DebugFixtures.reviewDraft,
                    null,
                    isSaving = false,
                    awaitable = emptyList(),
                    loadSubgenres = { emptyList() },
                    loadVocabulary = { null },
                ) {}
            }
            "review-saga" -> com.polyforms.shiori.features.scan.components.pages.ScanReviewPage(
                com.polyforms.shiori.features.scan.ScanFixtures.sagaDraft,
                null,
                isSaving = false,
                awaitable = listOf(com.polyforms.shiori.features.discover.ReleaseFormat.AUDIOBOOK),
                loadSubgenres = { emptyList() },
                loadVocabulary = { null },
                sagaVolumes = com.polyforms.shiori.features.scan.ScanFixtures.sagaVolumes,
                onClose = {},
            ) {}
            "review-confirmed" -> androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize()) {
                com.polyforms.shiori.features.scan.components.pages.ScanReviewPage(
                    DebugFixtures.reviewDraft,
                    null,
                    isSaving = false,
                    awaitable = listOf(com.polyforms.shiori.features.discover.ReleaseFormat.AUDIOBOOK),
                    loadSubgenres = { emptyList() },
                    loadVocabulary = { null },
                    onClose = {},
                ) {}
                com.polyforms.shiori.shared.components.molecules.ConfirmationHUD(
                    com.polyforms.shiori.shared.components.molecules.Confirmation.addedToLibrary.symbol,
                    com.polyforms.shiori.shared.components.molecules.Confirmation.addedToLibrary.label,
                    androidx.compose.ui.Modifier.align(androidx.compose.ui.Alignment.Center),
                )
            }
            "scan-analyzing" -> com.polyforms.shiori.features.scan.components.organisms.ScanAnalyzingPage()
            "scan" -> com.polyforms.shiori.features.scan.ScanScreen(onDismiss = {}, onAwait = { _, _ -> }, onAdded = {})
            "onboarding" -> androidx.compose.runtime.CompositionLocalProvider(com.polyforms.shiori.features.auth.LocalAuthSession provides remember { com.polyforms.shiori.features.auth.AuthSession() }) {
                com.polyforms.shiori.shared.components.styles.ShioriTheme(dark = true) {
                    androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize()) {
                        com.polyforms.shiori.shared.shell.CoverWall()
                        com.polyforms.shiori.features.onboarding.OnboardingScreen({ _, _ -> })
                    }
                }
            }
            "onboarding-audible", "onboarding-kindle", "onboarding-goodreads",
            "onboarding-audible-connected", "onboarding-audible-failed" -> com.polyforms.shiori.shared.components.styles.ShioriTheme(dark = true) {
                val library = when {
                    name.startsWith("onboarding-kindle") -> com.polyforms.shiori.features.onboarding.OnboardingLibrary.KINDLE
                    name.startsWith("onboarding-goodreads") -> com.polyforms.shiori.features.onboarding.OnboardingLibrary.GOODREADS
                    else -> com.polyforms.shiori.features.onboarding.OnboardingLibrary.AUDIBLE
                }
                val phase = when {
                    name.endsWith("connected") -> com.polyforms.shiori.features.onboarding.OnboardingLibrarySteps.Phase.CONNECTED
                    name.endsWith("failed") -> com.polyforms.shiori.features.onboarding.OnboardingLibrarySteps.Phase.FAILED
                    else -> com.polyforms.shiori.features.onboarding.OnboardingLibrarySteps.Phase.INTRO
                }
                val entries = com.polyforms.shiori.features.onboarding.OnboardingLibrary.entries
                androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize()) {
                    com.polyforms.shiori.shared.shell.CoverVeil(covering = true)
                    androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(16.dp)) {
                        com.polyforms.shiori.features.onboarding.components.pages.LibraryStepPage(
                            library, library.ordinal + 1, entries.size, phase, entries.getOrNull(library.ordinal + 1),
                            onPrimary = {}, onSecondary = {},
                        )
                    }
                }
            }
            "preparation" -> com.polyforms.shiori.shared.components.styles.ShioriTheme(dark = true) {
                androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize()) {
                    com.polyforms.shiori.shared.shell.CoverWall()
                    com.polyforms.shiori.shared.shell.CoverVeil(covering = true)
                    androidx.compose.runtime.LaunchedEffect(Unit) { com.polyforms.shiori.features.home.LibraryPreparation.begin(listOf(com.polyforms.shiori.features.import.ImportSource.AUDIBLE)) }
                    if (com.polyforms.shiori.features.home.LibraryPreparation.isActive) com.polyforms.shiori.features.home.LibraryPreparationView()
                }
            }
            "audible" -> com.polyforms.shiori.features.import.components.pages.ImportConnectPage(com.polyforms.shiori.features.import.ImportSource.AUDIBLE, com.polyforms.shiori.features.import.AmazonMarketplace.FR, {}, false) {}
            "goodreads" -> com.polyforms.shiori.shared.components.styles.ShioriTheme(dark = true) {
                com.polyforms.shiori.features.goodreads.components.pages.GoodreadsPreviewPage(
                    com.polyforms.shiori.features.goodreads.GoodreadsFixtures.preview,
                    com.polyforms.shiori.features.goodreads.GoodreadsChoices.of(com.polyforms.shiori.features.goodreads.GoodreadsFixtures.preview),
                    isImporting = false,
                    onChoices = {},
                    onAction = {},
                )
            }
            "goodreads-explain" -> com.polyforms.shiori.shared.components.styles.ShioriTheme(dark = true) {
                androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(com.polyforms.shiori.shared.components.styles.Shiori.colors.background)) {
                    com.polyforms.shiori.features.goodreads.components.pages.GoodreadsExplainPage({}, {})
                }
            }
            "goodreads-reading" -> com.polyforms.shiori.shared.components.styles.ShioriTheme(dark = true) {
                com.polyforms.shiori.features.goodreads.components.pages.GoodreadsReadingPage(com.polyforms.shiori.features.goodreads.GoodreadsFixtures.preview)
            }
            "goodreads-books" -> com.polyforms.shiori.shared.components.styles.ShioriTheme(dark = true) {
                com.polyforms.shiori.features.goodreads.components.pages.GoodreadsBooksPage(
                    com.polyforms.shiori.features.goodreads.GoodreadsFixtures.preview,
                    com.polyforms.shiori.features.goodreads.GoodreadsChoices.of(com.polyforms.shiori.features.goodreads.GoodreadsFixtures.preview),
                    com.polyforms.shiori.features.goodreads.components.pages.GoodreadsFilter.ALL, {}, {}, {},
                )
            }
            "goodreads-done" -> com.polyforms.shiori.shared.components.styles.ShioriTheme(dark = true) {
                com.polyforms.shiori.features.goodreads.components.pages.GoodreadsDonePage(
                    com.polyforms.shiori.features.goodreads.GoodreadsFixtures.outcome,
                    com.polyforms.shiori.features.goodreads.GoodreadsFixtures.preview,
                    com.polyforms.shiori.features.goodreads.GoodreadsChoices.of(com.polyforms.shiori.features.goodreads.GoodreadsFixtures.preview),
                ) {}
            }
            "goodreads-source" -> com.polyforms.shiori.shared.components.styles.ShioriTheme(dark = true) {
                com.polyforms.shiori.features.goodreads.components.pages.GoodreadsSourcePage(com.polyforms.shiori.features.goodreads.GoodreadsFixtures.summary, false, {}, {})
            }
            "settings" -> androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(com.polyforms.shiori.shared.components.styles.Shiori.colors.groupedBackground)) {
                com.polyforms.shiori.features.settings.components.pages.SettingsHomePage("Thibaut", com.polyforms.shiori.shared.account.AccountAvatar.Initials, "Thibaut Mottet", false, false, "1.0", "1") {}
            }
            "friends" -> FriendsPreview(emptyList())
            "friends-one" -> FriendsPreview(listOf("sophie"))
            "friends-only" -> FriendsPreview(listOf("sophie"), onlyPicked = true)
            "friends-none" -> androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize()) {
                com.polyforms.shiori.features.friends.components.pages.FriendsPage(
                    emptyList(), emptyList(), com.polyforms.shiori.features.friends.FriendsShelf(), null, DebugFixtures.myShelf,
                    hasNoFriend = true, isWaiting = false, loadFailed = null, isInviting = false,
                ) {}
                ScrollAwayBar(com.polyforms.shiori.shared.L("Amis"), com.polyforms.shiori.shared.platform.rememberScrollAwayState())
            }
            "friend-books" -> com.polyforms.shiori.features.friends.FriendLibraryScreen("sophie", "Sophie", com.polyforms.shiori.features.friends.FriendsFixtures.client)
            "friend-series" -> NavigationStack { com.polyforms.shiori.features.friends.FriendSeriesListScreen("sophie", "Sophie", com.polyforms.shiori.features.friends.FriendsFixtures.client) }
            "friends-welcome" -> FriendsPreview(emptyList(), welcomed = "camille")
            "pasted-invitation" -> androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Color.Black)) {
                com.polyforms.shiori.shared.platform.ShioriSheet({}) { com.polyforms.shiori.features.friends.components.pages.PastedInvitationSheet {} }
            }
            "friend-book" -> com.polyforms.shiori.features.friends.components.pages.FriendBookPage(
                DebugFixtures.friendBook, "Léa", null, emptyList(), listOf(BookFormat.BOOK, BookFormat.AUDIOBOOK), emptyList(),
                awaitFormats = listOf(com.polyforms.shiori.features.discover.ReleaseFormat.AUDIOBOOK),
            ) {}
            "awaited" -> com.polyforms.shiori.features.discover.AwaitedEditionScreen(DebugFixtures.discoverAwaited[0]) {}
            "news" -> com.polyforms.shiori.features.news.components.pages.NewsPage(
                com.polyforms.shiori.features.news.NewsFixtures.agenda(),
                isLoading = false,
                errorMessage = null,
                alertsSilenced = false,
            ) {}
            "upcoming" -> androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(com.polyforms.shiori.shared.components.styles.Shiori.colors.groupedBackground)) {
                com.polyforms.shiori.features.news.components.pages.UpcomingReleasesPage(com.polyforms.shiori.features.news.NewsFixtures.upcoming) {}
            }
            "subscription-trial", "subscription-lapsed" -> com.polyforms.shiori.features.subscription.components.pages.SubscriptionWallPage(
                if (name == "subscription-trial") com.polyforms.shiori.features.subscription.components.pages.SubscriptionWallKind.TRIAL else com.polyforms.shiori.features.subscription.components.pages.SubscriptionWallKind.LAPSED,
                com.polyforms.shiori.shared.ShowcaseData.offers, 0.42, isLoading = false, isPurchasing = false, onBuy = {}, onRestore = {}, onAccount = {},
            )
            "premium" -> {
                val context = androidx.compose.ui.platform.LocalContext.current
                androidx.compose.runtime.CompositionLocalProvider(com.polyforms.shiori.features.subscription.LocalSubscriptionStore provides remember { com.polyforms.shiori.features.subscription.SubscriptionStore(context) }) {
                    com.polyforms.shiori.features.subscription.components.pages.PremiumSheet(com.polyforms.shiori.features.subscription.components.pages.PremiumTrigger.DISCOVER) {}
                }
            }
            "portrait" -> androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Color.Black)) {
                // The portrait picker as an author page opens it: the face drawn now and two others.
                com.polyforms.shiori.features.authors.components.pages.PortraitPickerSheet(
                    initials = "SK",
                    choices = DebugFixtures.portraitChoices,
                    loadFailed = null,
                    onLoad = {},
                    onDismiss = {},
                ) { null }
            }
            "tabbar" -> TabBarPreview()
            "tabbar-player" -> TabBarPlayerPreview()
            "confirmation" -> androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(com.polyforms.shiori.shared.components.styles.Shiori.colors.groupedBackground)) {
                // A confirmation anchored to the bell that asks it, as iOS 26's popover.
                androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.align(androidx.compose.ui.Alignment.Center)) {
                    com.polyforms.shiori.shared.components.atoms.ToolbarIconButton("Cloche", "bell.slash") {}
                    com.polyforms.shiori.shared.platform.ConfirmationSheet(
                        "Ne plus suivre ce livre ?",
                        listOf(com.polyforms.shiori.shared.platform.ConfirmationChoice("Ne plus suivre", destructive = true) {}),
                        "Vous ne serez plus prévenu de sa sortie.",
                    ) {}
                }
            }
            "pushed-title" -> {
                // A pushed page of the stack: its title inline in the bar, beside Back.
                val navigator = remember { com.polyforms.shiori.shared.platform.Navigator() }
                androidx.compose.runtime.LaunchedEffect(Unit) {
                    navigator.push {
                        androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize()) {
                            com.polyforms.shiori.features.series.components.pages.SetAsideSeriesPage(DebugFixtures.followedSeries, isLoading = false, onOpen = {}, onFollow = {})
                            ScreenBar()
                        }
                    }
                }
                com.polyforms.shiori.shared.platform.NavigationStack(navigator) {}
            }
            "components" -> com.polyforms.shiori.shared.components.styles.ShioriTheme(dark = true) { ComponentsPreview() }
            "home-searching" -> androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Color.Black)) { com.polyforms.shiori.features.home.components.organisms.HomeSearchingHero("2026-11", 214, null) }
            "generating-pill" -> com.polyforms.shiori.shared.components.molecules.GeneratingPillStages()
            "generating-pill-page" -> androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Color.Black)) { GeneratingPillHost(true) }
            "kindle" -> com.polyforms.shiori.features.import.components.pages.ImportConnectPage(com.polyforms.shiori.features.import.ImportSource.KINDLE, com.polyforms.shiori.features.import.AmazonMarketplace.FR, {}, false) {}
            "kindle-library" -> com.polyforms.shiori.features.import.components.pages.ImportLibraryPage(
                com.polyforms.shiori.features.import.ImportSource.KINDLE, com.polyforms.shiori.features.import.ImportFixtures.kindleBooks,
                isLoading = false, isImporting = false, selectedCount = 1, canImport = true,
                isSelected = { it.asin == "B0G26NZ911" }, onToggle = {}, onSelectAll = {}, onDeselectAll = {}, onImport = {},
            )
            "audible-library" -> com.polyforms.shiori.features.import.components.pages.ImportLibraryPage(
                com.polyforms.shiori.features.import.ImportSource.AUDIBLE, com.polyforms.shiori.features.import.ImportFixtures.audibleBooks,
                isLoading = false, isImporting = false, selectedCount = 1, canImport = true,
                isSelected = { it.asin == "B002V1OF70" }, onToggle = {}, onSelectAll = {}, onDeselectAll = {}, onImport = {},
            )
            "kindle-source", "audible-source" -> com.polyforms.shiori.features.import.components.pages.ImportSourcePage(
                if (name == "kindle-source") com.polyforms.shiori.features.import.ImportSource.KINDLE else com.polyforms.shiori.features.import.ImportSource.AUDIBLE,
                if (name == "kindle-source") {
                    com.polyforms.shiori.features.import.KindleAccount(com.polyforms.shiori.features.import.AmazonMarketplace.FR, java.time.Instant.now().minusSeconds(86_400L * 12), java.time.Instant.now().minusSeconds(86_400L), true, null)
                } else {
                    com.polyforms.shiori.features.import.AudibleAccount(com.polyforms.shiori.features.import.AmazonMarketplace.FR, java.time.Instant.now().minusSeconds(86_400L * 40), java.time.Instant.now().minusSeconds(86_400L * 2), true)
                },
                totalCount = if (name == "kindle-source") 1424 else 128,
                catalogedCount = if (name == "kindle-source") 1203 else 124,
                isLoading = false, isSyncing = false,
                lastSyncOutcome = com.polyforms.shiori.features.import.SyncOutcome(1, 2),
                onAutoSyncChange = {}, onSyncNow = {}, onPickBooks = {}, onReconnect = {}, onDisconnect = {},
            )
            "scan-no-result" -> com.polyforms.shiori.features.scan.components.organisms.ScanNoResultPage(onRetake = {}, onDismiss = {})
            "scan-failed" -> com.polyforms.shiori.features.scan.components.organisms.ScanFailedPage("La requête a expiré.", {}, {})
            "audible-empty" -> com.polyforms.shiori.features.import.components.pages.ImportLibraryPage(
                com.polyforms.shiori.features.import.ImportSource.AUDIBLE, emptyList<com.polyforms.shiori.features.import.ImportableBook>(),
                isLoading = false, isImporting = false, selectedCount = 0, canImport = false,
                isSelected = { false }, onToggle = {}, onSelectAll = {}, onDeselectAll = {}, onImport = {},
            )
            // Answers its sleep timer and its play button on its own, so the player's animations can
            // be tried on a phone with no title playing.
            "player" -> PreviewPlayer()
            "player-queue" -> PlayerPage(PlayerPageItem.preview.copy(queue = ListeningQueuePreviews), queueProgress = 1f) {}
            "player-sleep" -> PlayerPage(PlayerPageItem.preview.copy(sleepMinutes = 20, sleepEndsAt = java.time.Instant.now().plusSeconds(12 * 60 + 34))) {}
            // The tabs with a title in the capsule over the bar, no stream behind it: a tap on
            // it opens the player's sheet.
            "player-accessory" -> {
                val context = androidx.compose.ui.platform.LocalContext.current
                remember { AudiblePlayers.app(context).apply { showPreview(ListeningTitlePreview, Playback.preview) } }
                ShioriRoot()
            }
            "pending-release" -> com.polyforms.shiori.features.news.components.pages.PendingReleasePage(
                com.polyforms.shiori.features.news.NewsFixtures.authorRelease,
                com.polyforms.shiori.features.news.components.pages.PendingReleasePhase.Loading,
            )
            "home-prompt", "home-done", "home-empty", "home-listening" -> androidx.compose.foundation.layout.Box(
                androidx.compose.ui.Modifier.fillMaxSize().background(com.polyforms.shiori.shared.components.styles.Shiori.colors.groupedBackground),
            ) {
                val done = com.polyforms.shiori.features.discover.MonthlyDiscoveries(
                    com.polyforms.shiori.features.discover.MonthlyDiscoveries.month(java.time.Instant.now()),
                    suggestions = emptyList(),
                )
                HomePage(
                    when (name) {
                        "home-empty" -> com.polyforms.shiori.features.home.HomeFixtures.emptyDashboard
                        // The audiobook's card first, where its play button shows.
                        "home-listening" -> DebugFixtures.dashboard.copy(reading = DebugFixtures.reading.sortedBy { it.format != com.polyforms.shiori.shared.BookFormat.AUDIOBOOK })
                        else -> DebugFixtures.dashboard
                    },
                    emptyList(),
                    emptySet(),
                    done,
                    isSearchingDiscoveries = false,
                    discoveryChoices = remember { DiscoveryChoices() },
                    onDiscoveryChoice = { _, _ -> true },
                    onRefresh = {},
                    header = { HomeHeader(false, avatar = {}) {} },
                    prompt = com.polyforms.shiori.features.home.HomePrompt.AUDIBLE.takeIf { name == "home-prompt" },
                    listeningState = { book -> com.polyforms.shiori.features.home.HomeFixtures.listenButton.takeIf { name == "home-listening" && book.format == com.polyforms.shiori.shared.BookFormat.AUDIOBOOK } },
                    isDownloaded = { name == "home-listening" && it.format == com.polyforms.shiori.shared.BookFormat.AUDIOBOOK },
                ) {}
            }
            "announced" -> {
                val opened = com.polyforms.shiori.features.discover.DiscoveryVolume(DebugFixtures.sagas[0], DebugFixtures.announcedVolume)
                com.polyforms.shiori.features.discover.components.pages.AnnouncedVolumePage(
                    opened,
                    opened.book(opened.release.describedForPreview),
                    isDescribing = false,
                    added = false,
                    linksToSaga = true,
                ) {}
            }
            "awaited-page" -> {
                val edition = com.polyforms.shiori.features.discover.DiscoverFixtures.awaitedFromFriend
                com.polyforms.shiori.features.discover.components.pages.AwaitedEditionPage(edition, edition.cover, isDescribing = false) {}
            }
            "award" -> {
                val winner = com.polyforms.shiori.features.discover.DiscoverFixtures.awardWinner
                com.polyforms.shiori.features.discover.components.pages.AwardWinnerPage(
                    winner,
                    winner.release.copy(publisher = "Saga Press", pageCount = 448).book("award-preview"),
                    isDescribing = false,
                    choices = remember { DiscoveryChoices() },
                    onChoice = { _, _ -> true },
                    others = listOf(com.polyforms.shiori.features.discover.DiscoverFixtures.goncourtWinner),
                ) {}
            }
            "suggestion" -> {
                val suggestion = DebugFixtures.discoveries.suggestions[0]
                com.polyforms.shiori.features.discover.components.pages.SuggestionPage(
                    suggestion,
                    suggestion.cover,
                    isDescribing = false,
                    choices = remember { DiscoveryChoices() },
                    onChoice = { _, _ -> true },
                ) {}
            }
            "wish" -> {
                val wish = com.polyforms.shiori.features.wishlist.WishlistFixtures.wishes[0]
                com.polyforms.shiori.features.wishlist.components.pages.WishPage(
                    wish,
                    wish.wishRelease.book("wish-${wish.id}"),
                    "https://www.amazon.fr/s?k=Hyperion",
                    isDescribing = false,
                    onAdd = {},
                    onRemove = {},
                    onChooseCover = {},
                )
            }
            "wishlist" -> androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(com.polyforms.shiori.shared.components.styles.Shiori.colors.groupedBackground)) {
                com.polyforms.shiori.features.wishlist.components.pages.WishlistPage(
                    com.polyforms.shiori.features.wishlist.WishlistFixtures.wishlist,
                    listOf(BookFormat.BOOK, BookFormat.AUDIOBOOK),
                    null,
                    isLoading = false,
                    errorMessage = null,
                ) {}
            }
            // Lot 4: Library, Series, Authors.
            "library-books", "friend-books" -> DebugPreviewGround {
                val books = DebugFixtures.reading + DebugFixtures.toRead
                androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize()) {
                    com.polyforms.shiori.features.library.components.pages.BookMosaicPage(
                        com.polyforms.shiori.shared.ListSection.byMonth(books) { it.shelvedAt },
                        listOf(BookFormat.BOOK, BookFormat.AUDIOBOOK, BookFormat.MANGA), null, null,
                        isLoading = false, errorMessage = null, hasMore = false, loadMoreFailed = false,
                        ownedByReader = if (name == "friend-books") ({ it.id == "r1" }) else null,
                    ) {}
                    ScreenBar {
                        com.polyforms.shiori.features.library.components.pages.MosaicStatusMenu(null) {}
                    }
                }
            }
            "series-shelf", "friend-series" -> DebugPreviewGround {
                val friend = name == "friend-series"
                val series = DebugFixtures.followedSeries
                androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize()) {
                    com.polyforms.shiori.features.series.components.pages.SeriesShelfPage(
                        upNext = if (friend) emptyList() else listOf(series[0] to com.polyforms.shiori.features.series.NextVolume.Owned(DebugFixtures.toRead[0])),
                        releases = if (friend) emptyList() else listOf(series[0] to DebugFixtures.announcedVolume),
                        filters = if (friend) emptyList() else com.polyforms.shiori.features.series.SeriesShelfFilter.entries,
                        filter = com.polyforms.shiori.features.series.SeriesShelfFilter.ALL,
                        series = series,
                        isLoading = false,
                        errorMessage = null,
                        statuses = if (friend) com.polyforms.shiori.features.series.SeriesStatusFilter.entries else emptyList(),
                        formats = if (friend) listOf(BookFormat.BOOK, BookFormat.MANGA) else emptyList(),
                        title = if (friend) null else com.polyforms.shiori.shared.L("Séries"),
                    ) {}
                    ScreenBar(title = if (friend) com.polyforms.shiori.shared.L("Séries") else null) {
                        if (friend) com.polyforms.shiori.features.series.components.pages.SeriesStatusMenu(com.polyforms.shiori.features.series.SeriesStatusFilter.entries, com.polyforms.shiori.features.series.SeriesStatusFilter.ALL) {}
                    }
                }
            }
            "series", "series-set-aside" -> com.polyforms.shiori.features.series.components.pages.SeriesPage(
                series = DebugFixtures.seriesCatalogue,
                owned = listOf(DebugFixtures.reading[2]),
                opinion = com.polyforms.shiori.shared.SeriesOpinion("frieren", rating = 4.0),
                isLoading = false,
                errorMessage = null,
                language = com.polyforms.shiori.shared.BookLanguage.FR,
                friend = null,
                isFollowed = name == "series",
                addingTitle = null,
                releases = com.polyforms.shiori.features.discover.SagaReleases(true, DebugFixtures.announcedVolume),
                takenFormat = BookFormat.MANGA,
                announcedVolume = { null },
            ) {}
            "authors" -> DebugPreviewGround {
                com.polyforms.shiori.features.authors.components.pages.PersonShelfPage(
                    "Auteurs", "Auteurs indisponibles", "Aucun auteur préféré", "",
                    listOf(DebugFixtures.author),
                    com.polyforms.shiori.features.authors.AuthorListOrder.RECENT,
                    isLoading = false, errorMessage = null, hasMore = false, loadMoreFailed = false,
                    releases = DebugFixtures.upcoming.take(4),
                    allTitle = "Tous les auteurs",
                ) {}
            }
            else -> ShioriRoot()
        }
    }
}

/** The shared components the Android catch-up's foundation brought over, on one dark page. */
@Composable
private fun ComponentsPreview() {
    val black = androidx.compose.ui.graphics.Color.Black
    var on by remember { androidx.compose.runtime.mutableStateOf(false) }
    var hud by remember { androidx.compose.runtime.mutableStateOf<com.polyforms.shiori.shared.components.molecules.Confirmation?>(null) }
    val entries = listOf(com.polyforms.shiori.shared.platform.MenuEntry.Item(com.polyforms.shiori.shared.L("À lire"), "bookmark") {})
    androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(black)) {
        androidx.compose.foundation.layout.Column(
            androidx.compose.ui.Modifier.fillMaxSize().statusBarsPadding().padding(20.dp),
            verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(16.dp),
        ) {
            androidx.compose.foundation.layout.Row(horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(10.dp), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                com.polyforms.shiori.shared.components.molecules.AddMenuButton(entries, size = com.polyforms.shiori.shared.components.molecules.AddMenuSize.PAGE)
                com.polyforms.shiori.shared.components.molecules.NotInterestedToggle(on, size = com.polyforms.shiori.shared.components.molecules.AddMenuSize.PAGE) { on = it }
                com.polyforms.shiori.shared.components.molecules.ActionToggle(true, "bell", "Suivre", "Ne plus suivre") {}
            }
            androidx.compose.foundation.layout.Row(horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(10.dp)) {
                com.polyforms.shiori.shared.components.molecules.AddMenuButton(entries, size = com.polyforms.shiori.shared.components.molecules.AddMenuSize.PAGE, done = com.polyforms.shiori.shared.components.molecules.TakenState.Wished, onUndo = {})
                com.polyforms.shiori.shared.components.molecules.OwnedCapsule(size = com.polyforms.shiori.shared.components.molecules.AddMenuSize.PAGE)
            }
            androidx.compose.foundation.layout.Row(horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(10.dp), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                com.polyforms.shiori.shared.components.molecules.AddMenuButton(entries)
                com.polyforms.shiori.shared.components.molecules.AddMenuButton(entries, done = com.polyforms.shiori.shared.components.molecules.TakenState.Awaited(com.polyforms.shiori.features.discover.ReleaseFormat.BOOK), onUndo = {})
                com.polyforms.shiori.shared.components.atoms.StatusPill(com.polyforms.shiori.shared.components.atoms.HeroStatus.notInterested.text, "eye.slash")
            }
            androidx.compose.foundation.layout.Row(horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(6.dp)) {
                com.polyforms.shiori.shared.components.atoms.OutlinedTag("Audio")
                com.polyforms.shiori.shared.components.atoms.OutlinedTag(com.polyforms.shiori.shared.L("Guetté"), symbol = "binoculars.fill")
                com.polyforms.shiori.shared.components.atoms.OutlinedTag(com.polyforms.shiori.shared.L("Non partagé"), symbol = "eye.slash")
                com.polyforms.shiori.shared.components.atoms.DownloadedTag()
            }
            com.polyforms.shiori.shared.components.styles.ActionButton({ hud = com.polyforms.shiori.shared.components.molecules.Confirmation.addedToLibrary }, androidx.compose.ui.Modifier.fillMaxWidth(), size = com.polyforms.shiori.shared.components.styles.ActionSize.LARGE, spansWidth = true) {
                com.polyforms.shiori.shared.components.styles.ActionLabel("Continuer", null, 50.dp)
            }
            androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxWidth(), contentAlignment = androidx.compose.ui.Alignment.Center) {
                com.polyforms.shiori.shared.components.organisms.SiriOrb(size = 220.dp)
            }
        }
        ConfirmationHost(hud) { hud = null }
    }
}

/** A long list under the real tab bar, folding as the list scrolls down. */
@Composable
private fun TabBarPreview() {
    val fold = remember { com.polyforms.shiori.shared.platform.TabBarFold() }
    val tabs = listOf(TabSelection.HOME, TabSelection.LIBRARY, TabSelection.NEWS, TabSelection.FRIENDS)
    var selected by remember { androidx.compose.runtime.mutableStateOf(TabSelection.LIBRARY) }
    val colors = com.polyforms.shiori.shared.components.styles.Shiori.colors
    val backdrop = com.polyforms.shiori.shared.components.styles.rememberBackdrop()
    androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(colors.groupedBackground).nestedScroll(fold.connection)) {
        androidx.compose.foundation.lazy.LazyColumn(
            androidx.compose.ui.Modifier.fillMaxSize().backdropSource(backdrop).background(colors.groupedBackground).statusBarsPadding(),
        ) {
            items(DebugFixtures.reading.size * 6) { index ->
                val book = DebugFixtures.reading[index % DebugFixtures.reading.size]
                com.polyforms.shiori.shared.components.organisms.BookRow(book)
            }
        }
        androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.align(androidx.compose.ui.Alignment.BottomCenter)) {
          androidx.compose.runtime.CompositionLocalProvider(com.polyforms.shiori.shared.components.styles.LocalBackdrop provides backdrop) {
            com.polyforms.shiori.shared.platform.FloatingTabBar(
                tabs = tabs.map { com.polyforms.shiori.shared.platform.TabItem(it, it.label, it.symbol) },
                selected = selected,
                onSelect = { selected = it },
                trailing = com.polyforms.shiori.shared.platform.TabItem(TabSelection.SCAN, TabSelection.SCAN.label, TabSelection.SCAN.symbol),
                minimized = fold.isMinimized,
                onExpand = { fold.isMinimized = false },
            )
          }
        }
    }
}

/** A page on the grouped ground, as its screen draws it. */
@Composable
private fun DebugPreviewGround(content: @Composable () -> Unit) =
    androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(com.polyforms.shiori.shared.components.styles.Shiori.colors.groupedBackground)) { content() }

/** The Amis tab drawn from its fixtures, nobody or some friends picked, or a single friend. */
@Composable
private fun FriendsPreview(selected: List<String>, welcomed: String? = null, onlyPicked: Boolean = false) {
    // `onlyPicked`: the reader has that one friend alone, who stands picked.
    val friends = com.polyforms.shiori.features.friends.FriendsFixtures.friends.filter { !onlyPicked || it.userId in selected }
    androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize()) {
        com.polyforms.shiori.features.friends.components.pages.FriendsPage(
            friends, selected, com.polyforms.shiori.features.friends.FriendsFixtures.shelf.narrowed(selected),
            selected.singleOrNull()?.let { id -> friends.first { it.userId == id } }, null,
            hasNoFriend = false, isWaiting = false, loadFailed = null, isInviting = false, welcomed = welcomed,
        ) {}
        ScrollAwayBar(com.polyforms.shiori.shared.L("Amis"), com.polyforms.shiori.shared.platform.rememberScrollAwayState()) {
            com.polyforms.shiori.shared.components.atoms.ToolbarIconButton(com.polyforms.shiori.shared.L("Inviter"), "person.badge.plus") {}
        }
    }
}

/**
 * `end-<page>`: a page under the real tab bar with a title in the player's capsule, the room at
 * its foot handed down as `ContentView` does, for a capture of its last element scrolled clear
 * of both (`end-home`, `end-book`, `end-library-books`, `end-news`).
 */
@Composable
private fun PageEndPreview(page: String) {
    val context = androidx.compose.ui.platform.LocalContext.current
    remember { AudiblePlayers.app(context).apply { showPreview(ListeningTitlePreview, Playback.preview) } }
    com.polyforms.shiori.features.listening.PlayerHost {
        val tabs = listOf(TabSelection.HOME, TabSelection.LIBRARY, TabSelection.NEWS, TabSelection.FRIENDS)
        val accessory = com.polyforms.shiori.features.listening.playerAccessory()
        val covered = com.polyforms.shiori.shared.platform.BottomRoom.covered(
            androidx.compose.foundation.layout.WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding(),
            accessory = if (accessory != null) com.polyforms.shiori.features.listening.components.organisms.PlayerAccessoryHeight else null,
        )
        val backdrop = com.polyforms.shiori.shared.components.styles.rememberBackdrop()
        androidx.compose.runtime.CompositionLocalProvider(com.polyforms.shiori.shared.platform.LocalBottomCovered provides covered) {
            androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize()) {
                androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().backdropSource(backdrop)) { DebugPreviews(page) }
                androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.align(androidx.compose.ui.Alignment.BottomCenter)) {
                    androidx.compose.runtime.CompositionLocalProvider(com.polyforms.shiori.shared.components.styles.LocalBackdrop provides backdrop) {
                        com.polyforms.shiori.shared.platform.FloatingTabBar(
                            tabs = tabs.map { com.polyforms.shiori.shared.platform.TabItem(it, it.label, it.symbol) },
                            selected = if (page.startsWith("news")) TabSelection.NEWS else if (page.startsWith("library")) TabSelection.LIBRARY else TabSelection.HOME,
                            onSelect = {},
                            trailing = com.polyforms.shiori.shared.platform.TabItem(TabSelection.SCAN, TabSelection.SCAN.label, TabSelection.SCAN.symbol),
                            accessory = accessory,
                        )
                    }
                }
            }
        }
    }
}

/** The real tab bar with a title in the player's capsule, over a long list: the capsule slides into the folded bar. */
@Composable
private fun TabBarPlayerPreview() {
    val context = androidx.compose.ui.platform.LocalContext.current
    remember { AudiblePlayers.app(context).apply { showPreview(ListeningTitlePreview, Playback.preview) } }
    com.polyforms.shiori.features.listening.PlayerHost {
        val fold = remember { com.polyforms.shiori.shared.platform.TabBarFold() }
        val tabs = listOf(TabSelection.HOME, TabSelection.LIBRARY, TabSelection.NEWS, TabSelection.FRIENDS)
        val colors = com.polyforms.shiori.shared.components.styles.Shiori.colors
        val backdrop = com.polyforms.shiori.shared.components.styles.rememberBackdrop()
        val accessory = com.polyforms.shiori.features.listening.playerAccessory()
        androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(colors.groupedBackground).nestedScroll(fold.connection)) {
            androidx.compose.foundation.lazy.LazyColumn(
                androidx.compose.ui.Modifier.fillMaxSize().backdropSource(backdrop).background(colors.groupedBackground).statusBarsPadding(),
            ) {
                items(DebugFixtures.reading.size * 6) { index ->
                    val book = DebugFixtures.reading[index % DebugFixtures.reading.size]
                    com.polyforms.shiori.shared.components.organisms.BookRow(book)
                }
            }
            androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.align(androidx.compose.ui.Alignment.BottomCenter)) {
                androidx.compose.runtime.CompositionLocalProvider(com.polyforms.shiori.shared.components.styles.LocalBackdrop provides backdrop) {
                    com.polyforms.shiori.shared.platform.FloatingTabBar(
                        tabs = tabs.map { com.polyforms.shiori.shared.platform.TabItem(it, it.label, it.symbol) },
                        selected = TabSelection.HOME,
                        onSelect = {},
                        trailing = com.polyforms.shiori.shared.platform.TabItem(TabSelection.SCAN, TabSelection.SCAN.label, TabSelection.SCAN.symbol),
                        minimized = fold.isMinimized,
                        onExpand = { fold.isMinimized = false },
                        accessory = accessory,
                    )
                }
            }
        }
    }
}

/** The preview player, answering its sleep timer and its play button on its own. */
@androidx.compose.runtime.Composable
private fun PreviewPlayer() {
    var item by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(PlayerPageItem.preview.copy(queue = ListeningQueuePreviews)) }
    PlayerPage(item) { action ->
        when (action) {
            is com.polyforms.shiori.features.listening.components.pages.PlayerAction.Sleep -> item = if (item.sleepMinutes == action.minutes) {
                item.copy(sleepMinutes = null, sleepEndsAt = null)
            } else {
                item.copy(sleepMinutes = action.minutes, sleepEndsAt = java.time.Instant.now().plusSeconds(action.minutes * 60L), isPlaying = true)
            }
            com.polyforms.shiori.features.listening.components.pages.PlayerAction.TogglePlay -> item = item.copy(isPlaying = !item.isPlaying, isLoading = false, failure = null)
            else -> Unit
        }
    }
}

/** The statistics' reads from the fixtures, for the `statistics` and `genres` previews: nothing else is asked of it. */
@Composable
private fun previewStatistics(): com.polyforms.shiori.features.home.StatisticsViewModel {
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    return remember {
        val client = object : com.polyforms.shiori.features.home.HomeClient {
            override suspend fun dashboard() = DebugFixtures.dashboard
            override suspend fun discoveries() = DebugFixtures.discoveries
            override suspend fun lookUpDiscoveries() = DebugFixtures.discoveries
            override suspend fun discovery(format: com.polyforms.shiori.features.discover.ReleaseFormat) = error("not previewed")
            override suspend fun awaited(format: com.polyforms.shiori.features.discover.ReleaseFormat) = emptyList<com.polyforms.shiori.features.discover.AwaitedEdition>()
            override suspend fun dismissSuggestion(id: String, reason: com.polyforms.shiori.features.discover.DismissalReason) = Unit
            override suspend fun stopAwaiting(editionId: String) = Unit
            override suspend fun reconsiderSuggestion(id: String) = Unit
            override suspend fun genreInsights() = DebugFixtures.genreInsights
            override suspend fun readingYears() = com.polyforms.shiori.features.home.HomeFixtures.readingYears
            override suspend fun addBook(draft: com.polyforms.shiori.features.book.BookDraft) = ""
            override suspend fun wish(draft: com.polyforms.shiori.features.book.BookDraft) = ""
            override suspend fun deleteBook(id: String) = Unit
            override suspend fun awaitEdition(draft: com.polyforms.shiori.features.book.BookDraft, format: com.polyforms.shiori.features.discover.ReleaseFormat) = ""
            override suspend fun finish(bookId: String) = Unit
            override suspend fun recordPage(bookId: String, page: Int?, status: com.polyforms.shiori.shared.ReadingStatus?) = Unit
            override suspend fun rate(bookId: String, stars: Double) = Unit
        }
        com.polyforms.shiori.features.home.StatisticsViewModel(client, scope, caching = false)
    }
}
