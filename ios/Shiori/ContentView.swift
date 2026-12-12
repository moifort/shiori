import PhotosUI
import SwiftUI

enum TabSelection: Int, CaseIterable, Identifiable {
    case home, library, news, friends, scan
    var id: Int { rawValue }

    var label: String {
        switch self {
        case .home: String(localized: "Accueil")
        case .library: String(localized: "Bibliothèque")
        case .news: String(localized: "Actu")
        case .friends: String(localized: "Amis")
        case .scan: String(localized: "Scanner")
        }
    }

    var symbol: String {
        switch self {
        case .home: "house"
        // An open book, as the Books app wears on its icon.
        case .library: "book"
        case .news: "newspaper"
        case .friends: "person.2"
        // A plain plus: the sheet it opens adds a book many ways, not only
        // by photo, so a camera would promise too little.
        case .scan: "plus"
        }
    }
}

struct ContentView: View {
    /// An invitation the reader arrived on by tapping a link, owned by
    /// `AuthRoot` so that it survives signing in, and cleared once taken up.
    @Binding var invitation: InvitationRequest?
    /// The friend an invitation just joined, celebrated on the Amis tab.
    @State private var welcomedFriend: String?
    /// Whether the showcase played its welcome already.
    @State private var showcaseWelcomed = false
    /// Why the invitation could not be taken up: expired, spent, the reader's own.
    @State private var invitationError: String?
    /// Set as onboarding ends: the first opening asks once for a pasted link.
    @AppStorage(PastedInvitation.pendingKey) private var pastedInvitationPending = false
    @State private var offersPastedInvitation = false

    @Environment(\.isAdmin) private var isAdmin

    @State private var selectedTab: TabSelection = Self.openingTab
    /// The last real content tab, restored when the scan cover is dismissed.
    @State private var lastContentTab: TabSelection = Self.openingTab
    /// The Library view the dashboard asked for, handed to the Library tab.
    @State private var libraryMode: LibraryRequest?
    /// The same for the Library tab's series shelf.
    @State private var seriesMode: SeriesRequest?
    /// The friend a Découvrir pill asked for, handed to the Amis tab.
    @State private var friendRequest: String?
    /// The add sheet, behind the tab bar's scan button: the camera, the last
    /// photos and a title for the AI to look up, from every tab.
    @State private var showAddSheet = false
    /// The add sheet opens on its title field: a scan that recognized nothing
    /// hands the reader to the typed title.
    @State private var addSheetTypesTitle = false
    /// Set by a scan that recognized nothing and was asked for the title: once
    /// its cover has gone, the add sheet opens on the title field.
    @State private var typesTitleAfterScan = false
    /// What the add sheet chose, acted on once it has closed: the scanner and
    /// the picker are presentations of their own and would fight the sheet on
    /// its way out.
    @State private var pendingSource: AddBookSource?
    @State private var scanStart: ScanStart?
    @State private var shelfStart: ShelfStart?
    /// The offer, for a free reader who chose the shelf import.
    @State private var shelfPaywall = false
    @Environment(SubscriptionStore.self) private var subscriptions
    @State private var showPhotoPicker = false
    @State private var pickedPhoto: PhotosPickerItem?
    /// A page shared into Shiori from elsewhere on the phone, picked up when the
    /// app comes to the front. Nil the rest of the time.
    @State private var sharedStart: ScanScreen.Start?
    @Environment(\.scenePhase) private var scenePhase
    /// When the app last left the screen, so that a return after a while asks
    /// every list again. Nil while the app is in front.
    @State private var backgroundedAt: Date?
    /// The Audible player: one for the whole app, so the title plays on
    /// whatever tab is open.
    @State private var player = AudiblePlayer(restoresLastTitle: !Self.isShowcase)
    @State private var showPlayer = false
    /// The book the player's three dots asked for, pushed on the tab in front
    /// once the player has closed.
    @State private var pendingPlayerBook: String?
    @State private var playerBookRoute = PlayerBookRoute()
    /// Where the pill sits over the tab bar, in the window: the player grows
    /// out of it and goes back into it.
    @State private var playerPillFrame: CGRect = .zero

    /// The trailing "Scanner" entry must stay detached from the content tabs.
    /// iOS 26 separates the `.search` role; iOS 27 folded `.search` back into the
    /// main tab row and introduced `.prominent` for a trailing-separated tab.
    /// Pick the role that detaches on the running OS, guarding `.prominent`
    /// behind the SDK that defines it so the app still builds with Xcode 26.
    private var scanTabRole: TabRole {
        #if compiler(>=6.4)
        if #available(iOS 27.0, *) {
            return .prominent
        }
        #endif
        return .search
    }

    /// The scanner's opening step, boxed so a cover can be keyed on it.
    private struct ScanStart: Identifiable {
        let id = UUID()
        let start: ScanScreen.Start
    }

    /// The shelf import's opening step, boxed for the same reason.
    private struct ShelfStart: Identifiable {
        let id = UUID()
        let start: ShelfImportScreen.Start
    }

    var body: some View {
        root
            .modifier(LightBarEdge())
            .sheet(isPresented: $showAddSheet, onDismiss: actOnPendingSource) {
                AddBookSheet(
                    searchTitle: ScanClient.live.searchTitle,
                    focusesTitle: addSheetTypesTitle,
                    onChoose: choose
                )
            }
            .fullScreenCover(item: $scanStart, onDismiss: openTitleAfterScan) { boxed in
                ScanScreen(
                    start: boxed.start,
                    onDismiss: { scanStart = nil },
                    onTypeTitle: {
                        typesTitleAfterScan = true
                        scanStart = nil
                    },
                    onAwait: { draft, format in
                        scanStart = nil
                        showAwaited(draft, format)
                    },
                    onAdded: { book in
                        scanStart = nil
                        showAdded(book)
                    },
                    onAddedSeries: { seriesId in
                        scanStart = nil
                        showSeries(seriesId)
                    },
                    onWished: {
                        scanStart = nil
                        showWishlist()
                    }
                )
            }
            .fullScreenCover(item: $shelfStart, onDismiss: openTitleAfterScan) { boxed in
                ShelfImportScreen(
                    start: boxed.start,
                    onDismiss: { shelfStart = nil },
                    onTypeTitle: {
                        typesTitleAfterScan = true
                        shelfStart = nil
                    }
                )
            }
            .sheet(isPresented: $shelfPaywall) {
                PremiumSheet(trigger: .shelfImport)
            }
            .photosPicker(isPresented: $showPhotoPicker, selection: $pickedPhoto, matching: .images)
            .onChange(of: pickedPhoto) { _, item in
                guard let item else { return }
                pickedPhoto = nil
                Task {
                    guard let data = try? await item.loadTransferable(type: Data.self) else { return }
                    scanStart = ScanStart(start: .photo(data))
                }
            }
            // A page shared from Safari or a bookshop app: the extension left it
            // in the container both halves see, and this is where it is picked
            // up. On every return to the front, because the extension cannot
            // bring the app forward itself — the reader shares, then opens
            // Shiori, and the book is waiting for them.
            .fullScreenCover(item: $sharedStart, onDismiss: openTitleAfterScan) { start in
                ScanScreen(
                    start: start,
                    onDismiss: { sharedStart = nil },
                    onTypeTitle: {
                        typesTitleAfterScan = true
                        sharedStart = nil
                    },
                    onAwait: { draft, format in
                        sharedStart = nil
                        showAwaited(draft, format)
                    },
                    onAdded: { book in
                        sharedStart = nil
                        showAdded(book)
                    },
                    onAddedSeries: { seriesId in
                        sharedStart = nil
                        showSeries(seriesId)
                    },
                    onWished: {
                        sharedStart = nil
                        showWishlist()
                    },
                    origin: .share
                )
            }
            // The link does everything: tapped, it is taken up at once, and
            // the Amis tab opens on the friend arriving among the others.
            // Once signed in and past onboarding — `AuthRoot` holds it until
            // this view exists.
            .task(id: invitation) {
                guard let request = invitation else { return }
                invitation = nil
                // Apart from this task: clearing `invitation` changes its id, and SwiftUI
                // cancels it, with the acceptance it was awaiting (the same mistake broke
                // Android's, found by the E2E run on 2026-11-30).
                Task { await accept(request) }
            }
            .task(id: pastedInvitationPending) { await offerPastedInvitation() }
            .sheet(isPresented: $offersPastedInvitation) {
                PastedInvitationSheet { action in
                    offersPastedInvitation = false
                    if case let .paste(text) = action { takeUp(pasted: text) }
                }
            }
            .alert(
                "Invitation refusée",
                isPresented: .init(
                    get: { invitationError != nil },
                    set: { if !$0 { invitationError = nil } }
                )
            ) {
                Button("OK", role: .cancel) { invitationError = nil }
            } message: {
                Text(invitationError ?? "")
            }
            .task { takeSharedIntake() }
            #if DEBUG
            // The App Store preview's scene plays itself (`-showcase-demo`).
            .showcaseDemoStage()
            // The App Store panels draw their own 9:41 over a capture without one.
            .statusBarHidden(ProcessInfo.processInfo.arguments.contains("-showcase-no-status-bar"))
            .onShowcaseDemo("welcome") { step in welcomedFriend = step.target }
            .onChange(of: ShowcaseDemo.shared.index, initial: true) { _, _ in
                switch ShowcaseDemo.shared.scene?.tab {
                case "home": selectedTab = .home
                case "library": selectedTab = .library
                case "news": selectedTab = .news
                case "friends": selectedTab = .friends
                default: break
                }
            }
            #endif
            // A token APNs rotated reaches the server on the next launch.
            .task { await PushRegistrar.shared.refreshRegistration() }
            .onChange(of: scenePhase) { _, phase in
                if phase == .background, backgroundedAt == nil { backgroundedAt = .now }
                if phase == .active {
                    takeSharedIntake()
                    refreshAfterAbsence()
                }
            }
            // A release alert tapped: its book is in the Actu tab.
            .onReceive(NotificationCenter.default.publisher(for: .shioriOpenNews)) { _ in
                selectedTab = .news
            }
            .onReceive(NotificationCenter.default.publisher(for: .shioriOpenLibrary)) { _ in
                selectedTab = .library
            }
            .onChange(of: selectedTab) { _, tab in
                // The scan tab is a button, not a destination: it opens the add
                // sheet — the camera, and the photos the camera alone would not
                // reach — and hands the selection straight back, so the tab bar
                // never shows a selected "Scanner" with nothing behind it.
                if tab == .scan {
                    showAddSheet = true
                    selectedTab = lastContentTab
                } else {
                    lastContentTab = tab
                }
                #if DEBUG
                welcomeInShowcase(on: tab)
                #endif
            }
    }

    #if DEBUG
    /// `-showcase-welcome <friend>`: the first visit to Amis welcomes that
    /// friend as an accepted invitation does, confetti and all, for the App
    /// Store preview.
    private func welcomeInShowcase(on tab: TabSelection) {
        let arguments = ProcessInfo.processInfo.arguments
        guard Showcase.isOn, tab == .friends, !showcaseWelcomed,
              let flag = arguments.firstIndex(of: "-showcase-welcome"), arguments.indices.contains(flag + 1)
        else { return }
        showcaseWelcomed = true
        let friend = arguments[flag + 1]
        Task {
            try? await Task.sleep(for: .seconds(0.8))
            welcomedFriend = friend
        }
    }
    #endif

    /// The first opening after onboarding: a link waiting on the pasteboard
    /// is most likely the invitation the web page copied before the install.
    private func offerPastedInvitation() async {
        #if DEBUG
        if Showcase.isOn, ProcessInfo.processInfo.arguments.contains("-showcase-paste-invitation") {
            offersPastedInvitation = true
            return
        }
        #endif
        guard pastedInvitationPending else { return }
        pastedInvitationPending = false
        guard invitation == nil, await PastedInvitation.pasteboardHoldsALink() else { return }
        offersPastedInvitation = true
    }

    /// What the Paste button handed over, taken up as a tapped link would be.
    private func takeUp(pasted text: String) {
        guard let code = InvitationLink.code(fromPasted: text) else {
            invitationError = String(localized: "Ce lien n'est pas une invitation Boukin.")
            return
        }
        invitation = InvitationRequest(code: code)
    }

    /// Takes an invitation up and shows the friend it joined. Accepting
    /// changes no library, so the Amis tab is told here to ask again.
    private func accept(_ request: InvitationRequest, client: FriendsClient = .live) async {
        do {
            let friend = try await client.accept(request.code)
            NotificationCenter.default.post(name: .shioriDataDidChange, object: nil)
            selectedTab = .friends
            welcomedFriend = friend.userId
        } catch {
            guard !isCancellation(error) else { return }
            invitationError = reportError(error)
        }
    }

    /// A return to the front: iOS kept the app alive, so no screen loads
    /// again by itself, yet the release watch, a Kindle or Audible sync or a
    /// friend may have written in the meantime — a few minutes reading on the
    /// Kindle are enough to move a progress. The change notice with no object
    /// says anything may have moved, and every screen open reloads where the
    /// reader left it. A glance at the notification centre never sends the
    /// app to the background, so it does not count.
    private func refreshAfterAbsence() {
        defer { backgroundedAt = nil }
        guard backgroundedAt != nil else { return }
        NotificationCenter.default.post(name: .shioriDataDidChange, object: nil)
    }

    /// Whatever the share extension left, turned into the flow that suits it: a
    /// shared image goes through the scan, a page through its link, a selection
    /// through the title lookup. Nothing to take is the ordinary case.
    private func takeSharedIntake() {
        #if DEBUG
        // What the share extension left belongs to the reader's real app.
        if Showcase.isOn { return }
        #endif
        guard sharedStart == nil, scanStart == nil, let taken = SharedIntake.take() else { return }
        if let image = taken.image {
            sharedStart = .photo(image)
        } else if let url = taken.intake.url, !url.isEmpty {
            sharedStart = .link(url)
        } else if let text = taken.intake.text?.trimmingCharacters(in: .whitespacesAndNewlines),
            !text.isEmpty
        {
            sharedStart = .title(text)
        }
    }

    /// The showcase leaves the reader's own listening alone: no pill of the
    /// title they last played over its captures, no licence asked for it.
    private static var isShowcase: Bool {
        #if DEBUG
        Showcase.isOn
        #else
        false
        #endif
    }

    /// The tabs, or the one page a showcase capture names (`-showcase-screen`).
    @ViewBuilder private var root: some View {
        #if DEBUG
        if Showcase.isOn, ShowcaseDemo.shared.isOn {
            // The preview's reel: each scene on its own page, drawn afresh.
            if let screen = ShowcaseDemo.shared.scene?.screen {
                ShowcaseScreen(name: screen).id(ShowcaseDemo.shared.index)
            } else {
                tabs
            }
        } else if Showcase.isOn, let screen = ShowcaseDevice.screen {
            ShowcaseScreen(name: screen)
        } else {
            tabs
        }
        #else
        tabs
        #endif
    }

    /// The tab the app opens on: Accueil, or the one a showcase capture names.
    private static var openingTab: TabSelection {
        #if DEBUG
        if Showcase.isOn, let tab = ShowcaseDevice.tab { return tab }
        #endif
        return .home
    }

    private var tabs: some View {
        TabView(selection: $selectedTab) {
            Tab(TabSelection.home.label, systemImage: TabSelection.home.symbol, value: .home) {
                HomeScreen(
                    onShowSeries: { request in
                        seriesMode = request
                        selectedTab = .library
                    },
                    onShowLibrary: { request in
                        libraryMode = request
                        selectedTab = .library
                    },
                    onScan: { showAddSheet = true },
                    onScanShelf: openShelf
                )
                .environment(\.hostTab, .home)
            }
            Tab(
                TabSelection.library.label,
                systemImage: TabSelection.library.symbol,
                value: .library
            ) {
                LibraryTab(
                    onAdd: { showAddSheet = true },
                    libraryRequest: $libraryMode,
                    seriesRequest: $seriesMode
                )
                .environment(\.hostTab, .library)
            }
            Tab(TabSelection.news.label, systemImage: TabSelection.news.symbol, value: .news) {
                NewsScreen(onShowFriend: { friendId in
                    friendRequest = friendId
                    selectedTab = .friends
                })
                .environment(\.hostTab, .news)
            }
            // The friends took the search's place; the search waits, hidden,
            // until it finds a new home.
            Tab(TabSelection.friends.label, systemImage: TabSelection.friends.symbol, value: .friends) {
                FriendsScreen(friendRequest: $friendRequest, welcomedFriend: $welcomedFriend)
                    .environment(\.hostTab, .friends)
            }
            Tab(
                TabSelection.scan.label,
                systemImage: TabSelection.scan.symbol,
                value: .scan,
                role: scanTabRole
            ) {
                // Never rendered: the selection is handed back before this
                // appears. The cover owns the camera.
                Color.clear
            }
        }
        // The bar folds away while a page scrolls down and comes back on the
        // way up, as in Vinarium.
        .tabBarMinimizeBehavior(.onScrollDown)
        // The title playing floats over the bar, and slides between the active
        // tab and the scan button when the bar folds away, as in Music.
        .modifier(PlayerAccessorySlot(player: player) {
            PlayerAccessoryScreen(onOpen: { showPlayer = true })
                // Under the player while it is open, so the sheet lands on
                // it when it shrinks back.
                .opacity(showPlayer ? 0 : 1)
                .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: {
                    playerPillFrame = $0
                }
        })
        // Not a system sheet: pulled down, the player follows the thumb whole,
        // then goes back into its pill, as in Music.
        .overlay {
            if showPlayer {
                PlayerSheet(pillFrame: playerPillFrame, coverURL: player.title?.coverURL, onClosed: closePlayer) {
                    PlayerScreen(onOpenBook: { pendingPlayerBook = $0 })
                } backdrop: {
                    PlayerBackdrop(coverURL: player.title?.coverURL)
                } pill: {
                    PlayerAccessoryScreen(onOpen: {})
                        .glassEffect(.regular, in: .capsule)
                }
                .environment(player)
            }
        }
        // The shelf books the AI is bringing in, counted over the tab bar
        // whatever tab is open; raised further when a title plays in its pill.
        .modifier(AIImportPill(bottomPadding: player.title == nil ? 64 : 120))
        .environment(\.playerBookRoute, playerBookRoute)
        // A book page starts a title from here.
        .environment(player)
    }

    /// The player gone back into its pill: the book its three dots asked for
    /// opens on the tab in front.
    private func closePlayer() {
        showPlayer = false
        if let bookID = pendingPlayerBook {
            playerBookRoute.open(bookID, on: selectedTab)
        }
        pendingPlayerBook = nil
    }

    /// A book awaited from a scan's review: the wishlist, where its edition
    /// shows once the server has looked it up — a web search the reader is
    /// not kept waiting on: the list redraws itself on the change notice.
    private func showAwaited(_ draft: BookDraft, _ format: ReleaseFormat) {
        showWishlist()
        Task {
            do {
                _ = try await AwaitedAPI.awaitScanned(draft, format: format, origin: .scan)
            } catch {
                _ = reportError(error)
            }
        }
    }

    /// The Library's wishlist, opened over its shelves.
    private func showWishlist() {
        libraryMode = LibraryRequest(opensWishlist: true)
        Task { @MainActor in selectedTab = .library }
    }

    /// A book added from a scan: the Library's books, scrolled to where its
    /// date shelves it.
    private func showAdded(_ book: Book) {
        libraryMode = LibraryRequest(focus: book.id)
        // The tab comes forward once the list has taken the request, so it
        // opens on the list by date rather than flashing the mosaic it was
        // left on.
        Task { @MainActor in selectedTab = .library }
    }

    /// A saga added whole from a scan: its page in the Library.
    private func showSeries(_ seriesId: String) {
        libraryMode = LibraryRequest(opensSeries: seriesId)
        Task { @MainActor in selectedTab = .library }
    }

    /// A scan's cover has gone: when it was left for the typed title, the add
    /// sheet opens on its field. After the cover, never during, or the two
    /// presentations fight.
    private func openTitleAfterScan() {
        guard typesTitleAfterScan else { return }
        typesTitleAfterScan = false
        addSheetTypesTitle = true
        showAddSheet = true
    }

    private func choose(_ source: AddBookSource) {
        pendingSource = source
        showAddSheet = false
    }

    /// A shelf in one photo, from the add sheet or the empty home. A free
    /// reader meets the offer that explains it rather than the camera.
    private func openShelf() {
        if subscriptions.isPremium == false {
            shelfPaywall = true
        } else {
            shelfStart = ShelfStart(start: .camera)
        }
    }

    /// The sheet is gone: open what it chose.
    private func actOnPendingSource() {
        addSheetTypesTitle = false
        guard let source = pendingSource else { return }
        pendingSource = nil
        switch source {
        case .camera: scanStart = ScanStart(start: .camera)
        // Unknown until the store has loaded: the flow opens, and the server's
        // PREMIUM_REQUIRED brings the offer up for a free reader all the same.
        case .shelf: openShelf()
        case let .photo(data): scanStart = ScanStart(start: .photo(data))
        case .library: showPhotoPicker = true
        case let .title(title): scanStart = ScanStart(start: .title(title))
        }
    }
}

/// In light, a page scrolled under the bar fades into a hard edge: the soft
/// one left the text readable under the time and the back button, two lines
/// over each other (a tester's recording, 2026-12-11). In dark the covers'
/// colours run up under the bar, and the soft edge stays. A page that sets
/// its own edge (the bars that scroll away) keeps it.
private struct LightBarEdge: ViewModifier {
    @Environment(\.colorScheme) private var colorScheme

    func body(content: Content) -> some View {
        // One view either way: a switch of appearance must not rebuild the
        // tabs and lose where the reader stands.
        content.scrollEdgeEffectStyle(colorScheme == .light ? .hard : .automatic, for: .top)
    }
}

/// Reads `AIImport.shared` in its own modifier so each book the AI prepares
/// only updates the pill instead of invalidating `ContentView.body` and every
/// tab screen.
private struct AIImportPill: ViewModifier {
    let bottomPadding: CGFloat

    func body(content: Content) -> some View {
        content.generatingPill(
            AIImport.shared.isRunning,
            label: AIImport.shared.label,
            bottomPadding: bottomPadding
        )
    }
}
