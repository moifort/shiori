import SwiftUI

/// "Pile à lire", connected: owns its view model, pushes the books and the
/// sagas it opens, and carries out the long press.
struct PileScreen: View {
    var client: LibraryClient = .live

    @State private var viewModel: PileViewModel
    /// The series screen's own model, for its "Séries à continuer": opened on the
    /// same snapshot, refreshed with the pile.
    @State private var series: SeriesShelfViewModel
    @State private var destination: LibraryDestination?
    @State private var quick: BookQuickRequest?
    @State private var volume: DiscoveryVolume?
    @State private var list: PileList?

    /// The lists the rows at the top and the rails' chevrons open.
    private enum PileList: Hashable, Identifiable {
        case books(PileSectionKind?), series
        var id: Self { self }
    }

    init(view: ShelvesView = ShelvesView(), client: LibraryClient = .live, seriesClient: SeriesClient = .live) {
        self.client = client
        _viewModel = State(initialValue: PileViewModel(client: client, view: view))
        _series = State(initialValue: SeriesShelfViewModel(client: seriesClient))
    }

    var body: some View {
        PilePage(
            pile: viewModel.pile,
            upNext: series.upNext.filter(viewModel.shownView.keeps),
            genres: viewModel.shownGenres,
            selectedGenre: viewModel.view.genre,
            shownGenre: viewModel.shownGenre,
            isLoading: viewModel.isLoading,
            errorMessage: viewModel.errorMessage,
            onAction: handle
        )
        .scrollAwayBar(BookShelf.toRead.title)
        .pushesDetail(item: $destination) { LibraryDestinationScreen(destination: $0, client: client) }
        .performsBookQuickActions($quick, client: client) { destination = $0 }
        .pushesDetail(item: $volume) { AnnouncedVolumeScreen(saga: $0.saga, volume: $0.volume) }
        .pushesDetail(item: $list) { list in
            // The genre picked on the pile follows into its lists.
            switch list {
            case let .books(reason):
                PileBooksScreen(view: openedView, genre: viewModel.view.genre, reason: reason, client: client)
            case .series: PileSeriesScreen(view: openedView, genre: viewModel.view.genre)
            }
        }
        .task { await viewModel.loadOnAppear() }
        .task { await series.loadOnAppear() }
        .onReceive(NotificationCenter.default.publisher(for: .shioriDataDidChange)) { _ in
            Task { await viewModel.load() }
            Task { await series.load() }
        }
    }

    /// The view the pile was opened in, its genre pill left to the lists.
    private var openedView: ShelvesView {
        var view = viewModel.view
        if !viewModel.shownGenres.isEmpty { view.genre = nil }
        return view
    }

    private func handle(_ action: PileAction) {
        switch action {
        case let .openBook(book): destination = .book(book)
        case let .openSeries(saga): destination = .series(saga.seriesId, opening: SeriesOpening(saga))
        case let .openVolume(volume): self.volume = volume
        case let .selectGenre(genre): Task { await viewModel.select(genre: genre) }
        case let .menu(book, action): quick = BookQuickRequest(book: book, action: action)
        case let .openBooks(reason): list = .books(reason)
        case .openSeriesShelf: list = .series
        case .refresh:
            Task { await viewModel.load() }
            Task { await series.load() }
        }
    }
}

#if DEBUG
#Preview {
    NavigationStack {
        PileScreen(client: .preview, seriesClient: .preview)
    }
}
#endif
