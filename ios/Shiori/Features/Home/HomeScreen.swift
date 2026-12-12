import SwiftUI

/// The Home tab: a dashboard of reading statistics and the shelves worth a glance.
///
/// Reading progress is still not tracked — keeping it truthful would mean asking
/// the reader for a page number every evening. The page figures spread each
/// finished book over the days it was open instead.
struct HomeScreen: View {
    /// Opens the Series tab on one of its views: the sagas in progress from
    /// the progress card.
    let onShowSeries: (SeriesRequest) -> Void
    /// Opens the Library tab on one of its views: every card and tile of the
    /// dashboard leads to the list it counts — the books being read, the pile,
    /// the rated books, the favourites, the dropped ones, the whole shelf.
    let onShowLibrary: (LibraryRequest) -> Void
    let onScan: () -> Void
    /// The empty library's shelf photo, which opens straight on the shelf scan.
    let onScanShelf: () -> Void
    /// Where the "Lisez avec vos amis" card's invitation comes from.
    private let friendsClient: FriendsClient
    /// The invitation the card asked for, sent through the share sheet the
    /// moment it comes back.
    @State private var invitation: FriendInvitation?

    @State private var viewModel: HomeViewModel
    /// What the dashboard opened: pushed over it on a phone, beside it on an
    /// unfolded iPhone Duo, as Mail shows a message beside its inbox.
    @State private var detail: HomeDetail?
    /// Regular on the Duo's inner screen, where a detail opens beside the
    /// dashboard rather than over it.
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var showSettings = false
    /// Audible or Kindle, connected from the empty shelf's start rows.
    @State private var openSource: ImportSource?
    /// The Goodreads import, opened from an empty library's hero.
    @State private var importingGoodreads = false
    /// The book read now, rated from its card on the page.
    @State private var ratedBook: Book?
    /// The book read now, whose page sheet its card opened.
    @State private var progressBook: Book?
    /// The book read now, marked read from its card: the sheet asks for its
    /// rating, and the book is finished once it closes, rated or not.
    @State private var finishedBook: Book?
    @State private var finishedRating: Double?
    /// The book the prompt was confirmed for, kept apart from the sheet's
    /// item, which is cleared before the sheet's dismissal runs. Nil when the
    /// prompt was cancelled or pulled down: nothing is finished then.
    @State private var pendingFinish: Book?
    /// The friends picked under the stars, who get the book once it is read.
    @State private var finishedRecommendTo: [String] = []
    /// The search over the reader's books, from the loupe in the corner.
    /// The month's costs and readers, behind a toolbar button only an admin
    /// account sees.
    @State private var showAdmin = false
    @Environment(\.isAdmin) private var isAdmin
    /// The Audible player, in a build that carries it.
    @Environment(AudiblePlayer.self) private var player: AudiblePlayer?
    @Environment(\.accountAvatar) private var accountAvatar
    @Environment(\.accountFirstName) private var accountFirstName
    /// The Audible and Kindle passes started at onboarding, still bringing the
    /// library in.
    @State private var audibleSync = AudibleBackgroundSync.shared
    @State private var kindleSync = KindleBackgroundSync.shared
    /// The wait onboarding hands over to, which asks this tab for the dashboard.
    @State private var preparation = LibraryPreparation.shared
    /// Whether the bar shows its title and buttons over a page that opens on
    /// the carousel: empty as the page opens, scrolled by the bar's height,
    /// and while scrolling down; called back at the very top and by scrolling
    /// up below the hero.
    @State private var bar = ScrollBarState(isCalled: false)

    init(
        onShowSeries: @escaping (SeriesRequest) -> Void,
        onShowLibrary: @escaping (LibraryRequest) -> Void,
        onScan: @escaping () -> Void,
        onScanShelf: @escaping () -> Void,
        client: HomeClient = .live,
        friendsClient: FriendsClient = .live
    ) {
        self.onShowSeries = onShowSeries
        self.onShowLibrary = onShowLibrary
        self.onScan = onScan
        self.onScanShelf = onScanShelf
        self.friendsClient = friendsClient
        _viewModel = State(initialValue: HomeViewModel(client: client))
    }

    var body: some View {
        // What the dashboard opens sits beside it on an unfolded Duo, as Mail
        // sets a message beside its inbox, and is pushed over it on a phone.
        DetailSplit(item: $detail, onClose: afterClosing) {
            dashboard
                .pushesPlayerBook()
        } detail: { detail in
            detailContent(detail)
        }
        // And every time a write lands anywhere: the figures behind this screen
        // are rebuilt by the server on each one, and the tab may be showing.
        .onReceive(NotificationCenter.default.publisher(for: .shioriDataDidChange)) { _ in
            Task { await viewModel.load() }
        }
        // One alert for both passes: two on one view would shadow each other.
        // Audible's is said first, Kindle's on the next appearance.
        .alert(
            audibleSync.errorMessage != nil ? "Import Audible interrompu" : "Import Kindle interrompu",
            isPresented: Binding(
                get: { audibleSync.errorMessage != nil || kindleSync.errorMessage != nil },
                set: { if !$0 { dismissSyncError() } }
            )
        ) {
            Button("OK", role: .cancel) { dismissSyncError() }
        } message: {
            Text("\(audibleSync.errorMessage ?? kindleSync.errorMessage ?? "") Vous pouvez relancer la synchronisation depuis les réglages.")
        }
        // A recording awaited or given up comes into the releases, or leaves.
        .onReceive(NotificationCenter.default.publisher(for: .shioriAwaitedEditionsDidChange)) { _ in
            Task { await viewModel.reloadReleases() }
        }
        .sharesInvitation($invitation)
        .sheet(isPresented: $showSettings) {
            SettingsHomeScreen()
        }
        // The import lands through the change notice, as every write does;
        // a connection alone does not, and takes its prompt off the hero.
        .sheet(item: $openSource, onDismiss: { Task { await viewModel.load() } }) { source in
            switch source {
            case .audible: AudibleImportScreen(onImported: { _ in openSource = nil })
            case .kindle: KindleImportScreen(onImported: { _ in openSource = nil })
            }
        }
        .fullScreenCover(isPresented: $importingGoodreads) {
            GoodreadsImportScreen(mode: .settings) { _ in
                importingGoodreads = false
                Task { await viewModel.load() }
            }
        }
        .sheet(item: $finishedBook, onDismiss: finishAfterPrompt) { book in
            FinishedBookSheet(book: book, loadFriends: { (try? await FriendsAPI.friends()) ?? [] }) { stars, friendIds in
                pendingFinish = book
                finishedRating = stars
                finishedRecommendTo = friendIds
                finishedBook = nil
            } onCancel: {
                finishedBook = nil
            }
        }
        .sheet(item: $progressBook) { book in
            ReadingProgressSheet(current: book.currentPage, pageCount: book.pageCount) { page, status in
                await viewModel.recordPage(book, page: page, then: status)
            }
        }
        .sheet(item: $ratedBook) { book in
            RatingPromptSheet(current: book.rating) { stars in
                ratedBook = nil
                Task { await viewModel.rate(book, stars: stars) }
            }
        }
        .alert(
            "Une erreur est survenue",
            isPresented: Binding(get: { viewModel.actionError != nil }, set: { if !$0 { viewModel.actionError = nil } })
        ) {
            Button("OK", role: .cancel) { viewModel.actionError = nil }
        } message: {
            Text(viewModel.actionError ?? "")
        }
        .sheet(isPresented: $showAdmin) {
            NavigationStack {
                AdminScreen()
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            ToolbarIconButton(title: "Fermer", systemImage: "xmark", role: .cancel) {
                                showAdmin = false
                            }
                        }
                    }
            }
        }
    }

    /// The dashboard, its toolbar and its first load: the root of the stack
    /// on a phone, the leading column beside a detail on an unfolded Duo.
    private var dashboard: some View {
        let opensOnHero = self.opensOnHero
        return content
            // The hero names the page, with the day: the bar keeps the title
            // for VoiceOver and the Back button, and draws none of its own.
            .navigationTitle("Accueil")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) { Text(verbatim: "").accessibilityHidden(true) }
                if opensOnHero {
                    // Over the hero the bar is empty; scrolling back up
                    // calls it, the page's name on the left and the buttons
                    // on the right.
                    ToolbarItem(placement: .topBarLeading) {
                        ScrollBarItem(bar: bar) {
                            Text("Accueil")
                                .font(.title2.weight(.bold))
                                .fixedSize()
                                .accessibilityHidden(true)
                        }
                    }
                    .sharedBackgroundVisibility(.hidden)
                    if isAdmin {
                        ToolbarItem(placement: .topBarTrailing) {
                            ScrollBarItem(bar: bar) {
                                ScrollBarButton(title: "Admin", systemImage: "shield") {
                                    showAdmin = true
                                }
                                .accessibilityIdentifier("home-admin")
                            }
                        }
                        .sharedBackgroundVisibility(.hidden)
                    }
                    ToolbarItem(placement: .topBarTrailing) {
                        ScrollBarItem(bar: bar) {
                            HStack(spacing: 10) {
                                ShareListsButton(look: .glass)
                                avatarButton
                            }
                        }
                    }
                    .sharedBackgroundVisibility(.hidden)
                } else {
                    trailingButtons
                }
            }
            // The bar stays clear over the hero, as the TV app's does, the
            // buttons on their own glass. Called back over the rails, the page
            // blurs under it so its name sits on no rail's title.
            .scrollBarGround(bar, always: !opensOnHero)
            // The first time only: after that, writes made anywhere
            // arrive through the change notice below.
            .task {
                if preparation.isActive {
                    preparation.loadHome = {
                        await viewModel.load()
                        return viewModel.errorMessage == nil
                    }
                }
                await viewModel.loadOnAppear()
            }
            // Left for another tab or a page pushed over it: the discoveries
            // taken from the carousel leave the line while out of sight.
            .onDisappear { Task { await viewModel.releaseTaken() } }
    }

    @ToolbarContentBuilder
    private var trailingButtons: some ToolbarContent {
        if isAdmin {
            ToolbarItem(placement: .topBarTrailing) {
                ToolbarIconButton(title: "Admin", systemImage: "shield") {
                    showAdmin = true
                }
                .accessibilityIdentifier("home-admin")
            }
        }
        ToolbarItem(placement: .topBarTrailing) { ShareListsButton() }
        ToolbarSpacer(.fixed, placement: .topBarTrailing)
        ToolbarItem(placement: .topBarTrailing) { avatarButton }
            .sharedBackgroundVisibility(.hidden)
    }

    /// The settings hold the account, the subscription and the connected
    /// sources: managing a linked Audible account is a setting, not an import,
    /// and lives there. The reader's avatar opens them, as the TV app's does:
    /// the account is what they are about.
    private var avatarButton: some View {
        AccountAvatarButton(avatar: accountAvatar, firstName: accountFirstName) {
            showSettings = true
        }
        .accessibilityIdentifier("home-settings")
    }

    /// Whether the page opens on a hero that runs up under the bar: on a
    /// phone or the folded Duo, the carousel once a release is due this week
    /// or the month's choice is ready, or the empty shelf's prompt before the
    /// first book.
    private var opensOnHero: Bool {
        guard !isSplit else { return false }
        return HomePage.opensOnHero(
            dashboard: viewModel.dashboard,
            recommendations: viewModel.recommendations,
            releases: viewModel.releases,
            seenReleases: viewModel.hiddenReleases,
            discoveries: viewModel.discoveries,
            isSearchingDiscoveries: viewModel.isSearchingDiscoveries,
            isCompact: true,
            prompt: viewModel.shownPrompt
        )
    }

    /// Whether a detail opens beside the dashboard: the Duo's inner screen.
    private var isSplit: Bool { sizeClass == .regular }

    /// The card's "Inviter": the link straight into the share sheet, as the
    /// Amis tab sends it.
    private func invite() async {
        do {
            invitation = try await friendsClient.invite()
        } catch {
            if !isCancellation(error) { _ = reportError(error) }
        }
    }

    @ViewBuilder
    private func detailContent(_ detail: HomeDetail) -> some View {
        switch detail {
        case let .book(book):
            // The book's own writes post the change notice this screen
            // reloads on: reloading here as well asked the server twice.
            BookScreen(card: book)
        case let .series(id, opening):
            SeriesScreen(seriesId: id, opening: opening)
        case let .release(volume):
            AnnouncedVolumeScreen(saga: volume.saga, volume: volume.volume)
        case let .awaited(edition):
            AwaitedEditionScreen(edition: edition) {
                Task { await viewModel.stopAwaiting(edition) }
            }
        case let .upcoming(release):
            UpcomingReleaseScreen(release: release)
        case let .discovery(suggestion):
            SuggestionScreen(
                suggestion: suggestion,
                choices: viewModel.discoveryChoices,
                onChoice: viewModel.choose
            )
        case let .recommendation(recommendation):
            // Adding the book posts `.shioriDataDidChange`, which already
            // reloads this screen (and closing reloads again), so `onAdded`
            // does not need to trigger a duplicate full refresh.
            FriendBookScreen(
                friendId: recommendation.friendId,
                bookId: recommendation.bookId,
                friendName: recommendation.friendName,
                isRecommended: true
            )
        case .genres:
            GenreInsightsScreen(model: viewModel.statistics)
        case .statistics:
            HomeStatisticsScreen(
                dashboard: viewModel.dashboard,
                onShowLibrary: onShowLibrary,
                model: viewModel.statistics
            )
        }
    }

    /// What a closed detail leaves to refresh. A saga's first opening may have
    /// built the catalogue its bar is measured on, and reading a catalogue is
    /// no write, so no notice says so. A discovery closed is asked again: what
    /// its page decided takes the book off, and the next one comes in.
    private func afterClosing(_ detail: HomeDetail) {
        switch detail {
        case .series: Task { await viewModel.load() }
        case .discovery: Task { await viewModel.loadDiscoveries() }
        // Added or wished from the friend's page: the hero lets it go.
        case .recommendation: Task { await viewModel.load() }
        case .book, .release, .awaited, .upcoming, .genres, .statistics: break
        }
    }

    @ViewBuilder
    private var content: some View {
        if let dashboard = viewModel.dashboard {
            // Drawn even for an empty library: every card sketches what it will
            // hold, and the scan prompt leads the page until the first book.
            HomePage(
                    dashboard: dashboard,
                    recommendations: viewModel.recommendations,
                    releases: viewModel.releases,
                    seenReleases: viewModel.hiddenReleases,
                    prompt: viewModel.shownPrompt,
                    discoveries: viewModel.discoveries,
                    isSearchingDiscoveries: viewModel.isSearchingDiscoveries,
                    isSideBySide: isSplit && detail == nil,
                    isCompact: !isSplit,
                    onBarCalled: { bar.call($0) },
                    onLeftTop: { bar.leaveTop($0) },
                    onDiscoveryChoice: viewModel.choose,
                    discoveryChoices: viewModel.discoveryChoices,
                    onTakeRecommendation: viewModel.take,
                    listeningState: { ListeningButtonState.of($0, player: player) },
                    isDownloaded: { book in
                        ListeningTitle(book: book).map { player?.downloads.isDownloaded($0.asin) == true } ?? false
                    }
                ) { action in
                    switch action {
                    case let .showLibrary(request): onShowLibrary(request)
                    case let .showSeries(request): onShowSeries(request)
                    case let .openSeries(id, opening): detail = .series(id, opening)
                    case let .openBook(book): detail = .book(book)
                    case .openGenres: detail = .genres
                    case .showStatistics: detail = .statistics
                    case let .finishBook(book):
                        finishedRating = nil
                        pendingFinish = nil
                        finishedBook = book
                    case let .rateBook(book): ratedBook = book
                    case let .listen(book, state): player?.press(state, on: book)
                    case let .recordProgress(book): progressBook = book
                    case .scan: onScan()
                    case .scanShelf: onScanShelf()
                    case let .connectSource(source): openSource = source
                    case .importGoodreads: importingGoodreads = true
                    case let .openRelease(.volume(volume)): detail = .release(volume)
                    case let .openRelease(.awaited(edition)): detail = .awaited(edition)
                    case let .openRelease(.announced(release)): detail = .upcoming(release)
                    case let .openDiscovery(suggestion): detail = .discovery(suggestion)
                    case let .seeRelease(release): viewModel.see(release)
                    case let .unseeRelease(release): viewModel.unsee(release)
                    case .openPrompt(.audible): openSource = .audible
                    case .openPrompt(.kindle): openSource = .kindle
                    case .openPrompt(.friends): Task { await invite() }
                    case let .dismissPrompt(prompt): viewModel.dismiss(prompt)
                    case let .undismissPrompt(prompt): viewModel.undismiss(prompt)
                    case let .openRecommendation(recommendation): detail = .recommendation(recommendation)
                    case let .dismissRecommendation(recommendation, dismissed):
                        viewModel.dismiss(recommendation, dismissed: dismissed)
                    }
                }
                .refreshable { await viewModel.load() }
        } else if let errorMessage = viewModel.errorMessage {
            EmptyState.failure("Accueil indisponible", message: errorMessage) {
                await viewModel.load()
            }
        } else {
            ProgressView()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    /// Finishes the book the prompt was confirmed for, then rates it when the
    /// reader gave stars. A prompt cancelled or pulled down finishes nothing.
    private func finishAfterPrompt() {
        guard let book = pendingFinish else { return }
        let stars = finishedRating
        let friendIds = finishedRecommendTo
        pendingFinish = nil
        finishedRating = nil
        finishedRecommendTo = []
        Task {
            await viewModel.finish(book)
            if let stars { await viewModel.rate(book, stars: stars) }
            if !friendIds.isEmpty { await viewModel.recommend(book, to: friendIds) }
        }
    }

    /// Clears the pass whose failure was just said: Audible's first, as the
    /// alert shows it first.
    private func dismissSyncError() {
        if audibleSync.errorMessage != nil {
            audibleSync.errorMessage = nil
        } else {
            kindleSync.errorMessage = nil
        }
    }
}

/// What the dashboard opens, pushed over it or beside it.
private enum HomeDetail: Identifiable {
    case book(Book)
    case series(String, SeriesOpening?)
    case release(DiscoveryVolume)
    case awaited(AwaitedEdition)
    /// A favourite author's news, opened as Actualités opens it.
    case upcoming(UpcomingRelease)
    case discovery(Suggestion)
    /// A friend's recommendation: their copy's page.
    case recommendation(ReceivedRecommendation)
    case genres
    case statistics

    var id: String {
        switch self {
        case let .book(book): "book-\(book.id)"
        case let .series(id, _): "series-\(id)"
        case let .release(volume): "release-\(volume.id)"
        case let .awaited(edition): "awaited-\(edition.id)"
        case let .upcoming(release): "upcoming-\(release.id)"
        case let .discovery(suggestion): "discovery-\(suggestion.id)"
        case let .recommendation(recommendation): "recommendation-\(recommendation.id)"
        case .genres: "genres"
        case .statistics: "statistics"
        }
    }
}

/// The statistics, from the line of figures under the home screen's hero: the
/// dashboard's figures in full, and the years read, a cover per book, drawn
/// from their snapshot and refreshed when the page opens. The genres open the
/// genres read, a cover its book, both pushed on the statistics' stack.
private struct HomeStatisticsScreen: View {
    let dashboard: Dashboard?
    let onShowLibrary: (LibraryRequest) -> Void
    let model: StatisticsViewModel

    @State private var genres: GenresDestination?
    @State private var openedBook: Book?
    @Environment(\.dismiss) private var dismissPresentation
    @Environment(\.detailClosing) private var closing

    var body: some View {
        Group {
            if let dashboard {
                StatisticsPage(dashboard: dashboard, years: model.years) { action in
                    switch action {
                    case let .showLibrary(request): onShowLibrary(request)
                    case .openGenres: genres = GenresDestination()
                    case let .openBook(book): openedBook = book
                    default: break
                    }
                }
            } else {
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .toolbar {
            if closing.showsCloseButton {
                ToolbarItem(placement: .cancellationAction) {
                    ToolbarIconButton(title: "Fermer", systemImage: "xmark", role: .cancel) {
                        closing.close(dismissPresentation)
                    }
                }
            }
        }
        .pushesDetail(item: $genres) { _ in
            GenreInsightsScreen(model: model)
        }
        .pushesDetail(item: $openedBook) { book in
            BookScreen(card: book)
        }
        .refreshable { await model.loadYears() }
        .task { await model.loadYears() }
        .onReceive(NotificationCenter.default.publisher(for: .shioriDataDidChange)) { _ in
            Task { await model.loadYears() }
        }
    }

    private struct GenresDestination: Identifiable {
        var id: String { "genres" }
    }
}
