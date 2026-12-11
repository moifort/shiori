import SwiftUI

/// The wishlist, connected: owns the view model, opens an edition's page, and
/// asks what to do with a book wished for — put it on the pile, say it read,
/// or take it off the list.
struct WishlistScreen: View {
    var client: WishlistClient = .live

    @State private var viewModel: WishlistViewModel
    @State private var openedEdition: AwaitedEdition?
    @State private var openedWish: Wish?
    @State private var shelf: Shelf?

    /// The lists the rows at the top open.
    private enum Shelf: Identifiable, Hashable {
        case books(WishlistSource?), availableBooks, series
        var id: String {
            switch self {
            case let .books(source): "books-\(source?.rawValue ?? "all")"
            case .availableBooks: "books-available"
            case .series: "series"
            }
        }
    }

    init(client: WishlistClient = .live) {
        self.client = client
        _viewModel = State(initialValue: WishlistViewModel(client: client))
    }

    var body: some View {
        WishlistPage(
            wishlist: viewModel.shown,
            genres: viewModel.genres,
            selectedGenre: viewModel.genre,
            isLoading: viewModel.isLoading,
            errorMessage: viewModel.errorMessage,
            hasSeries: !viewModel.wishlist.series.isEmpty
        ) { action in
            switch action {
            case let .openEdition(edition): openedEdition = edition
            case let .openWish(wish): openedWish = wish
            case let .dropWish(wish): Task { await viewModel.remove(wish) }
            case let .dropEdition(edition): Task { await viewModel.stopAwaiting(edition) }
            case let .selectGenre(genre): withAnimation(.smooth) { viewModel.genre = genre }
            case let .openBooks(source): shelf = .books(source)
            case .openAvailableBooks: shelf = .availableBooks
            case .openSeries: shelf = .series
            case .refresh: Task { await viewModel.load() }
            }
        }
        .scrollAwayBar(String(localized: "Liste d'envies"))
        .alert(
            "Action impossible",
            isPresented: Binding(get: { viewModel.actionError != nil }, set: { if !$0 { viewModel.actionError = nil } })
        ) {} message: {
            Text(viewModel.actionError ?? "")
        }
        // A book wished for opens its own page, as from the pile.
        .pushesDetail(item: $openedWish) { WishScreen(wish: $0) }
        .pushesDetail(item: $openedEdition) { edition in
            AwaitedEditionScreen(edition: edition)
        }
        .pushesDetail(item: $shelf) { shelf in
            switch shelf {
            // The genre picked on the list follows into its pages.
            case let .books(source): WishlistBooksScreen(viewModel: viewModel, source: source, genre: viewModel.genre)
            case .availableBooks: WishlistBooksScreen(viewModel: viewModel, genre: viewModel.genre, available: true)
            case .series: WishlistSeriesScreen(viewModel: viewModel, genre: viewModel.genre)
            }
        }
        .task { await viewModel.loadOnAppear() }
        .onReceive(NotificationCenter.default.publisher(for: .shioriWishlistDidChange)) { _ in
            Task { await viewModel.load() }
        }
        // An edition given up on its own page leaves at once; the reload
        // then confirms the list.
        .onReceive(NotificationCenter.default.publisher(for: .shioriAwaitedEditionsDidChange)) { notice in
            if let stopped = notice.object as? String { viewModel.drop(editionId: stopped) }
            Task { await viewModel.load() }
        }
    }
}

#if DEBUG
#Preview {
    NavigationStack { WishlistScreen(client: .preview) }
}
#endif
