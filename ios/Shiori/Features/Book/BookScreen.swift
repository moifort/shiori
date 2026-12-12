import SwiftUI

/// One book's coordinator, pushed over the list that opened it or set beside
/// it on an unfolded iPhone Duo: owns the view model, the toolbar menu, the
/// edit form, the rating prompt, the delete confirmation, filing a standalone
/// book into a saga, and the hop to the series screen.
///
/// It lives on the stack of whoever opens it, so the saga and an awaited
/// edition push after it and Back walks the reader home.
struct BookScreen: View {
    let bookId: String
    var onChanged: (Book) -> Void = { _ in }
    var onDeleted: (String) -> Void = { _ in }

    @State private var viewModel: BookViewModel
    @State private var showEditor = false
    /// Whether the page is laid out as two pages, on an unfolded iPhone Duo:
    /// the edit form then takes the second page rather than a sheet.
    @State private var isSpread = false
    @State private var showGenreEditor = false
    @State private var showSeriesJoin = false
    @State private var showRecommendation = false
    /// The reader's friends, whom a book read may be recommended to.
    @State private var friends: [Friend] = []
    /// The friends this book went to already, read as the picker opens.
    @State private var recommendedTo: Set<String> = []
    @State private var showRecommendToFriend = false
    /// Sent from this page: the hero's paper plane fills.
    @State private var hasRecommended = false
    /// The reader's comment being written in the field over the keyboard,
    /// as Messages writes, rather than in a sheet over the page.
    @State private var isComposingNote = false
    @State private var showCoverPicker = false
    @State private var showRatingPrompt = false
    /// How many times the book was just hearted: each one a burst of hearts.
    @State private var heartBursts = 0
    @State private var showProgress = false
    @State private var editedField: BookField?
    @State private var openSeries: SeriesDestination?
    @State private var openAwaited: AwaitedEdition?
    /// Another volume of the saga, from the row of volumes.
    @State private var openVolume: Book?
    /// A volume of the saga the reader lacks, from the row of volumes.
    @State private var openLacking: DiscoveryVolume?
    @State private var openAuthor: AuthorDestination?
    @State private var openNarrator: NarratorDestination?
    @Environment(\.dismiss) private var dismissPresentation
    /// The Audible player, in a build that carries it.
    @Environment(AudiblePlayer.self) private var player: AudiblePlayer?
    @Environment(\.detailClosing) private var closing

    /// Pops the screen, closes its sheet, or empties the detail column it
    /// fills on an unfolded iPhone Duo.
    private func dismiss() { closing.close(dismissPresentation) }

    private let client: BookClient

    /// The longest `ReadingNote` the server accepts.
    static let noteMaxLength = 10_000

    init(
        bookId: String,
        onChanged: @escaping (Book) -> Void = { _ in },
        onDeleted: @escaping (String) -> Void = { _ in },
        client: BookClient = .live
    ) {
        self.init(bookId: bookId, seed: nil, card: nil, onChanged: onChanged, onDeleted: onDeleted, client: client)
    }

    /// Opened from a list: the page draws the row that was tapped on its
    /// first frame — cover, title, author, status — and completes itself.
    init(
        book: Book,
        onChanged: @escaping (Book) -> Void = { _ in },
        onDeleted: @escaping (String) -> Void = { _ in },
        client: BookClient = .live
    ) {
        self.init(bookId: book.id, seed: book, card: nil, onChanged: onChanged, onDeleted: onDeleted, client: client)
    }

    /// Opened from a Home card, which holds the book's hero — cover, title,
    /// author, saga, progress — and nothing of what the reader set on it.
    init(
        card: Book,
        onChanged: @escaping (Book) -> Void = { _ in },
        onDeleted: @escaping (String) -> Void = { _ in },
        client: BookClient = .live
    ) {
        self.init(bookId: card.id, seed: nil, card: card, onChanged: onChanged, onDeleted: onDeleted, client: client)
    }

    private init(
        bookId: String,
        seed: Book?,
        card: Book?,
        onChanged: @escaping (Book) -> Void,
        onDeleted: @escaping (String) -> Void,
        client: BookClient
    ) {
        self.bookId = bookId
        self.onChanged = onChanged
        self.onDeleted = onDeleted
        self.client = client
        _viewModel = State(wrappedValue: BookViewModel(bookId: bookId, seed: seed, card: card, client: client))
    }

    var body: some View {
        Group {
            if let book = viewModel.book {
                BookPage(
                    book: book,
                    isSaving: viewModel.isSaving,
                    onSetStatus: { status in run { await viewModel.setStatus(status) } },
                    onRate: { showRatingPrompt = true },
                    onOpenSeries: {
                        openSeries = book.series.map {
                            SeriesDestination(seriesId: $0.id, opening: SeriesOpening(of: book))
                        }
                    },
                    onEdit: { showEditor = true },
                    onEditGenre: { showGenreEditor = true },
                    onEditRecommendation: { showRecommendation = true },
                    onEditNote: { isComposingNote = true },
                    onEditField: { editedField = $0 },
                    onOpenProgress: { showProgress = true },
                    // This volume as the page has it, its status just changed
                    // included.
                    seriesVolumes: viewModel.sagaVolumes.map { item in
                        if case let .owned(volume) = item, volume.id == book.id { .owned(book) } else { item }
                    },
                    onOpenVolume: { openVolume = $0 },
                    onOpenLacking: { volume in
                        openLacking = book.series.map { series in
                            DiscoveryVolume(
                                saga: SagaDiscovery(holding: book, in: series, ownedCount: viewModel.ownedVolumeCount),
                                volume: volume
                            )
                        }
                    },
                    onOpenAuthor: { openAuthor = $0 },
                    onOpenNarrator: { openNarrator = $0 },
                    awaited: viewModel.offer.awaited,
                    onOpenAwaited: { openAwaited = $0 },
                    onStopAwaiting: { edition in Task { await viewModel.stopAwaiting(edition) } },
                    secondPage: showEditor && isSpread
                        ? AnyView(editor(book, onClose: { showEditor = false }))
                        : nil,
                    isComposingNote: isComposingNote,
                    listening: ListeningButtonState.of(book, player: player),
                    onListen: {
                        if let state = ListeningButtonState.of(book, player: player) {
                            player?.press(state, on: book)
                        }
                    },
                    isDownloaded: ListeningTitle(book: book).map { player?.downloads.isDownloaded($0.asin) == true } ?? false,
                    onRecommendToFriend: canRecommend(book) ? { openRecommendToFriend() } : nil,
                    hasRecommended: hasRecommended,
                    friendOpinions: viewModel.friendOpinions,
                    completion: viewModel.completion
                )
                .safeAreaInset(edge: .bottom) {
                    if isComposingNote {
                        MessageComposer(
                            current: book.note,
                            maxLength: Self.noteMaxLength,
                            onCancel: { isComposingNote = false },
                            onSend: { note in
                                Task {
                                    // A failure keeps the field and its words;
                                    // the screen's alert says why.
                                    if await viewModel.setNote(note) { isComposingNote = false }
                                    if let book = viewModel.book { onChanged(book) }
                                }
                            }
                        )
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                    }
                }
                .animation(.smooth, value: isComposingNote)
            } else if viewModel.isLoading {
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                EmptyState(
                    systemImage: "book.closed",
                    title: "Livre introuvable",
                    verbatim: viewModel.errorMessage ?? String(localized: "Ce livre n'est plus dans votre bibliothèque.")
                )
            }
        }
        .onPreferenceChange(TwoPagesShownKey.self) { isSpread = $0 }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { toolbar }
        // The AI at work — a shelf book described on its first opening:
        // said by a pill floating over the page, so the page under it stays
        // readable and every action stays at hand.
        .generatingPill(viewModel.isDescribing)
        // Toolbar actions close their menu before the mutation leaves, so the
        // call is made visible by a scrim rather than by the control itself.
        .overlay {
            if viewModel.isSaving {
                ZStack {
                    Color.black.opacity(0.1).ignoresSafeArea()
                    ProgressView()
                }
            }
        }
        .pushesDetail(item: $openAwaited) { edition in
            AwaitedEditionScreen(edition: edition) {
                Task { await viewModel.stopAwaiting(edition) }
            }
        }
        // A sheet on one page; on two, the form takes the reading's page.
        .sheet(isPresented: Binding(get: { showEditor && !isSpread }, set: { showEditor = $0 })) {
            if let book = viewModel.book {
                editor(book, onClose: nil)
            }
        }
        .sheet(isPresented: $showGenreEditor) {
            if let book = viewModel.book {
                GenreEditSheet(book: book, loadSubgenres: loadSubgenres) { correction in
                    let saved = await viewModel.save(correction, rating: book.rating)
                    if let book = viewModel.book { onChanged(book) }
                    guard !saved else { return nil }
                    defer { viewModel.dismissError() }
                    return viewModel.errorMessage ?? String(localized: "Une erreur est survenue")
                }
            }
        }
        .sheet(isPresented: $showSeriesJoin) {
            if let book = viewModel.book {
                SeriesJoinSheet(book: book, loadVocabulary: loadVocabulary) { correction in
                    let saved = await viewModel.save(correction, rating: book.rating)
                    if let book = viewModel.book { onChanged(book) }
                    guard !saved else { return nil }
                    defer { viewModel.dismissError() }
                    return viewModel.errorMessage ?? String(localized: "Une erreur est survenue")
                }
            }
        }
        .sheet(isPresented: $showRecommendation) {
            if let book = viewModel.book {
                RecommendationSheet(current: book.recommendation) { recommendation in
                    let saved = await viewModel.setRecommendation(recommendation)
                    if let book = viewModel.book { onChanged(book) }
                    guard !saved else { return nil }
                    defer { viewModel.dismissError() }
                    return viewModel.errorMessage ?? String(localized: "Une erreur est survenue")
                }
            }
        }
        .sheet(isPresented: $showRecommendToFriend) {
            if let book = viewModel.book {
                RecommendToFriendSheet(
                    book: book,
                    friends: friends,
                    alreadySent: recommendedTo,
                    onSend: { ids in
                        do {
                            let sent = try await client.recommend(book.id, ids)
                            recommendedTo.formUnion(ids)
                            withAnimation(.smooth) { hasRecommended = true }
                            return !sent.isEmpty || !ids.isEmpty
                        } catch {
                            viewModel.fail(error)
                            showRecommendToFriend = false
                            return false
                        }
                    },
                    onClose: { showRecommendToFriend = false }
                )
            }
        }
        .sheet(isPresented: $showCoverPicker) {
            if let book = viewModel.book {
                CoverPickerSheet(
                    book: book,
                    choices: viewModel.coverChoices,
                    loadFailed: viewModel.coverChoicesFailed
                ) { choice in
                    let chosen = await viewModel.chooseCover(choice)
                    if let book = viewModel.book { onChanged(book) }
                    guard !chosen else { return nil }
                    defer { viewModel.dismissError() }
                    return viewModel.errorMessage ?? String(localized: "Une erreur est survenue")
                }
                .task { await viewModel.loadCoverChoices() }
            }
        }
        .sheet(item: $editedField) { field in
            if let book = viewModel.book {
                FieldEditSheet(book: book, field: field) { correction in
                    let saved = await viewModel.save(correction, rating: book.rating)
                    if let book = viewModel.book { onChanged(book) }
                    guard !saved else { return nil }
                    defer { viewModel.dismissError() }
                    return viewModel.errorMessage ?? String(localized: "Une erreur est survenue")
                }
            }
        }
        .sheet(isPresented: $showProgress) {
            if let book = viewModel.book {
                ReadingProgressSheet(current: book.currentPage, pageCount: book.pageCount) { page, status in
                    let saved = await viewModel.recordPage(page, then: status)
                    if let book = viewModel.book { onChanged(book) }
                    guard !saved else { return nil }
                    defer { viewModel.dismissError() }
                    return viewModel.errorMessage ?? String(localized: "Une erreur est survenue")
                }
            }
        }
        .sheet(isPresented: $showRatingPrompt) {
            RatingPromptSheet(current: viewModel.book?.rating) { stars in
                showRatingPrompt = false
                run { await viewModel.rate(stars) }
            }
        }
        // Hearted: hearts fly from the heart in the bar.
        .overlay(alignment: .topTrailing) {
            if heartBursts > 0 {
                HeartBurst()
                    .frame(width: 420, height: 420)
                    .offset(x: 113, y: -127)
                    .id(heartBursts)
                    .ignoresSafeArea()
            }
        }
        .onChange(of: viewModel.book?.favorite) { old, new in
            if new == true, old == false { heartBursts += 1 }
        }
        #if DEBUG
        .onShowcaseDemo("rate-open") { _ in showRatingPrompt = true }
        .onShowcaseDemo("note-open") { _ in isComposingNote = true }
        .onShowcaseDemo("heart") { _ in
            if let book = viewModel.book { run { await viewModel.setFavorite(!book.favorite) } }
        }
        .onShowcaseDemo("recommend-open") { _ in openRecommendToFriend() }
        #endif
        .pushesDetail(item: $openSeries) { destination in
            SeriesScreen(seriesId: destination.seriesId, opening: destination.opening)
        }
        // The row takes back the cover its page may have found.
        .pushesDetail(item: $openLacking, onClose: { _ in Task { await viewModel.loadSagaVolumes() } }) { lacking in
            AnnouncedVolumeScreen(saga: lacking.saga, volume: lacking.volume)
        }
        .pushesDetail(item: $openVolume) { volume in
            BookScreen(book: volume, client: client)
        }
        .pushesDetail(item: $openAuthor) { author in
            AuthorScreen(key: author.key, name: author.name)
        }
        .pushesDetail(item: $openNarrator) { narrator in
            NarratorScreen(key: narrator.key, name: narrator.name)
        }
        .alert(
            "Une erreur est survenue",
            isPresented: .init(
                get: { viewModel.errorMessage != nil && viewModel.book != nil },
                set: { if !$0 { viewModel.dismissError() } }
            )
        ) {
            Button("OK", role: .cancel) { viewModel.dismissError() }
        } message: {
            Text(viewModel.errorMessage ?? "")
        }
        .task {
            // What the search offers first, before a word is typed.
            RecentlyViewed().remember(bookId)
            await viewModel.load()
            // The description first: it is what names a shelf book's saga.
            // The row behind the page follows: a shelf book's cover may change.
            if await viewModel.describeIfAwaiting(), let book = viewModel.book { onChanged(book) }
            await viewModel.loadSagaVolumes()
        }
        .task { await viewModel.loadOffer() }
        .task { await viewModel.loadFriendOpinions() }
        // Who a book read may go to: a convenience, so a failed read offers
        // no recommendation rather than an error.
        .task { friends = (try? await client.friends()) ?? [] }
        .alert(
            "Impossible de suivre ce livre",
            isPresented: .init(
                get: { viewModel.awaitFailed != nil },
                set: { if !$0 { viewModel.awaitFailed = nil } }
            )
        ) {
            Button("OK", role: .cancel) { viewModel.awaitFailed = nil }
        } message: {
            Text(viewModel.awaitFailed ?? "")
        }
        .onReceive(NotificationCenter.default.publisher(for: .shioriAwaitedEditionsDidChange)) { _ in
            Task { await viewModel.loadOffer() }
        }
        .reloadsOnWideChange { await viewModel.refresh() }
    }

    // MARK: - Vocabulary

    /// The proposals under the edit forms' fields: a convenience, so a failed
    /// read is nil rather than an error.
    private func loadVocabulary() async -> BookVocabulary? {
        try? await client.vocabulary()
    }

    private func loadSubgenres() async -> [String] {
        (try? await client.subgenres()) ?? []
    }

    // MARK: - Toolbar

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        // Pushed, the system's Back button closes the page.
        if closing.showsCloseButton {
            ToolbarItem(placement: .cancellationAction) {
                ToolbarIconButton(title: "Fermer", systemImage: "xmark", role: .cancel) { dismiss() }
            }
        }
        if let book = viewModel.book {
            // The heart gets the corner to itself rather than a line in the menu:
            // it is the one action a reader takes over and over, and burying a
            // one-tap gesture two taps deep is what the menu is for avoiding.
            if !viewModel.awaitsFavorite {
              ToolbarItem(placement: .primaryAction) {
                ToolbarIconButton(
                    title: book.favorite ? "Retirer des favoris" : "Ajouter aux favoris",
                    systemImage: book.favorite ? "heart.fill" : "heart"
                ) {
                    run { await viewModel.setFavorite(!book.favorite) }
                }
                .accessibilityIdentifier("book-favorite")
              }
            }
            ToolbarItem(placement: .primaryAction) {
                // The menu edits, shares and deletes the whole record: not
                // over the row's worth the page opened on.
                menu(for: book).disabled(viewModel.isPartial)
            }
        }
    }

    private func menu(for book: Book) -> some View {
        BookActionsMenu(book: book, offer: viewModel.offer, canRecommend: canRecommend(book)) { action in
            switch action {
            case .edit: showEditor = true
            case .chooseCover: showCoverPicker = true
            case .joinSeries: showSeriesJoin = true
            case .recommend: showRecommendation = true
            case .recommendToFriend: openRecommendToFriend()
            case let .awaitEdition(format): viewModel.awaitEdition(format)
            case let .stopAwaiting(edition): Task { await viewModel.stopAwaiting(edition) }
            case let .setStatus(status): run { await viewModel.setStatus(status) }
            case .toggleHidden: run { await viewModel.setHidden(!book.hidden) }
            case .delete:
                Task {
                    if await viewModel.delete() {
                        onDeleted(bookId)
                        dismiss()
                    }
                }
            }
        }
    }

    /// Runs a mutation and tells the list what the server answered, so the row
    /// behind this screen matches it without refetching the whole library.
    /// The form that changes the book's title, authors and facts. `onClose`
    /// is set where it fills the second page rather than a sheet.
    private func editor(_ book: Book, onClose: (() -> Void)?) -> some View {
        BookEditSheet(book: book, loadVocabulary: loadVocabulary, onClose: onClose) { correction, status, rating in
            let saved = await viewModel.save(correction, rating: rating, status: status)
            if let book = viewModel.book { onChanged(book) }
            guard !saved else { return nil }
            // The form shows the failure itself: an alert hung on this
            // screen would stay hidden behind the form's sheet.
            defer { viewModel.dismissError() }
            return viewModel.errorMessage ?? String(localized: "Une erreur est survenue")
        }
    }

    /// A book read and shared, for a reader with at least one friend.
    private func canRecommend(_ book: Book) -> Bool {
        book.status == .read && !book.hidden && !friends.isEmpty
    }

    /// The picker opens at once; the friends the book went to already grey
    /// as soon as the server says.
    private func openRecommendToFriend() {
        showRecommendToFriend = true
        Task {
            if let sent = try? await client.recommendedTo(bookId) {
                withAnimation(.smooth) { recommendedTo = Set(sent) }
            }
        }
    }

    private func run(_ operation: @escaping () async -> Void) {
        Task {
            await operation()
            if let book = viewModel.book { onChanged(book) }
        }
    }
}

#Preview {
    NavigationStack {
        BookScreen(bookId: "preview", client: .preview)
    }
}
