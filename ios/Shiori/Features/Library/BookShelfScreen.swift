import SwiftUI

/// "Livres", connected: owns its view model, pushes the books it opens, and
/// carries out the long press. Every shelf of the reader's
/// books opens here, narrowed to its status or its favourites.
struct BookShelfScreen: View {
    var client: LibraryClient = .live

    @State private var viewModel: BookShelfViewModel
    @State private var destination: LibraryDestination?
    @State private var quick: BookQuickRequest?

    /// - Parameter shelf: the shelf it was opened from, whose status or
    ///   favourites the menu starts on; `status` overrides its status.
    init(
        shelf: BookShelf = .all,
        view: ShelvesView = ShelvesView(),
        status: ReadingStatus? = nil,
        formats: [BookFormat] = [],
        genres: [BookGenre] = [],
        client: LibraryClient = .live
    ) {
        self.client = client
        _viewModel = State(initialValue: BookShelfViewModel(
            client: client,
            view: view,
            status: status ?? shelf.status,
            favorite: shelf.favorite,
            formats: formats,
            genres: genres
        ))
    }

    var body: some View {
        BookMosaicPage(
            title: viewModel.title,
            sections: viewModel.sections,
            genres: viewModel.shownGenres,
            selectedGenre: viewModel.query.view.genre,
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
        case let .selectGenre(genre): viewModel.select(genre: genre)
        case let .menu(book, action): quick = BookQuickRequest(book: book, action: action)
        case let .reached(id): viewModel.prefetchIfNeeded(for: id)
        case .loadMore: Task { await viewModel.loadMore() }
        case .refresh: Task { await viewModel.load() }
        }
    }
}

#if DEBUG
#Preview {
    NavigationStack {
        BookShelfScreen(shelf: .loved, client: .preview)
    }
}
#endif
