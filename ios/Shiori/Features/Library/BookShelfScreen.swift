import SwiftUI

/// "Livres", connected: owns its view model, pushes the books it opens, and
/// carries out the long press, and opens "Partager". Every shelf of the reader's
/// books opens here, narrowed to its status or its favourites.
struct BookShelfScreen: View {
    var client: LibraryClient = .live

    @State private var viewModel: BookShelfViewModel
    @State private var destination: LibraryDestination?
    @State private var quick: BookQuickRequest?
    @State private var shareLists: ShareListsViewModel
    @State private var isChoosingShare = false
    @State private var shareText: SharedText?

    /// - Parameter shelf: the shelf it was opened from, whose status or
    ///   favourites the menu starts on; `status` overrides its status.
    init(
        shelf: BookShelf = .all,
        view: ShelvesView = ShelvesView(),
        status: ReadingStatus? = nil,
        formats: [BookFormat] = [],
        client: LibraryClient = .live,
        shareClient: ShareListsClient = .live
    ) {
        self.client = client
        _shareLists = State(initialValue: ShareListsViewModel(client: shareClient))
        _viewModel = State(initialValue: BookShelfViewModel(
            client: client,
            view: view,
            status: status ?? shelf.status,
            favorite: shelf.favorite,
            formats: formats
        ))
    }

    var body: some View {
        BookMosaicPage(
            title: viewModel.title,
            sections: viewModel.sections,
            formats: viewModel.shownFormats,
            selectedFormat: viewModel.query.view.format,
            selectedStatus: viewModel.query.status,
            favorite: viewModel.query.favorite,
            isLoading: viewModel.isLoading,
            errorMessage: viewModel.errorMessage,
            hasMore: viewModel.hasMore,
            loadMoreFailed: viewModel.loadMoreFailed,
            onAction: handle
        )
        .scrollAwayBar(viewModel.title)
        .pushesDetail(item: $destination) { LibraryDestinationScreen(destination: $0, client: client) }
        .performsBookQuickActions($quick, client: client) { destination = $0 }
        .sheet(isPresented: $isChoosingShare) {
            ShareListsSheet(
                state: shareLists.state(of:),
                onShare: { message in
                    isChoosingShare = false
                    // The system's sheet once ours has gone: two at once fight.
                    Task {
                        try? await Task.sleep(for: .milliseconds(350))
                        shareText = SharedText(text: message.text)
                    }
                },
                onRetry: { Task { await shareLists.load() } }
            )
            .task { await shareLists.load() }
        }
        .sheet(item: $shareText) { shared in
            ActivityView(text: shared.text)
                .presentationDetents([.medium, .large])
                .ignoresSafeArea()
        }
        .task { await viewModel.loadOnAppear() }
        .onReceive(NotificationCenter.default.publisher(for: .shioriDataDidChange)) { _ in
            Task { await viewModel.load(keepingDepth: true) }
        }
    }

    private func handle(_ action: BookShelfAction) {
        switch action {
        case let .openBook(book): destination = .book(book)
        case let .selectStatus(status): viewModel.select(status: status)
        case let .selectFavorite(favorite): viewModel.select(favorite: favorite)
        case let .selectFormat(format): viewModel.select(format: format)
        case let .menu(book, action): quick = BookQuickRequest(book: book, action: action)
        case let .reached(id): viewModel.prefetchIfNeeded(for: id)
        case .loadMore: Task { await viewModel.loadMore() }
        case .refresh: Task { await viewModel.load() }
        case .share: isChoosingShare = true
        }
    }
}

/// A message on its way to the share sheet.
private struct SharedText: Identifiable {
    let id = UUID()
    let text: String
}

#if DEBUG
#Preview {
    NavigationStack {
        BookShelfScreen(shelf: .loved, client: .preview, shareClient: ShareListsClient(library: .preview, wishlist: .preview))
    }
}
#endif
