import SwiftUI

/// The pile's "Livres", connected: the whole pile in one request, narrowed in
/// the app to a genre and a reason, as the wish list's "Livres" is.
struct PileBooksScreen: View {
    /// The view the pile was opened in: a format pill, or a genre page whose
    /// genre is not the pills' to change.
    let view: ShelvesView
    var client: LibraryClient = .live

    @State private var entries: [PileShelfEntry] = []
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var genre: BookGenre?
    @State private var reason: PileSectionKind?
    @State private var destination: LibraryDestination?
    @State private var quick: BookQuickRequest?

    /// Opened from the pile, narrowed to the genre its pills hold and, from a
    /// rail's chevron, to that rail's reason.
    init(view: ShelvesView, genre: BookGenre? = nil, reason: PileSectionKind? = nil, client: LibraryClient = .live) {
        var asked = view
        let opened = view.genre
        asked.genre = opened
        self.view = asked
        self.client = client
        _genre = State(initialValue: opened == nil ? genre : nil)
        _reason = State(initialValue: reason)
    }

    /// The pills: the genres left once the reason is picked; none on a genre page.
    private var genres: [BookGenre] {
        guard view.genre == nil else { return [] }
        let genres = entries.narrowed(kind: reason, genre: nil).genres
        return genres.count > 1 ? genres : []
    }

    var body: some View {
        PileBooksPage(
            months: entries.narrowed(kind: reason, genre: genre).months(),
            genres: genres,
            selectedGenre: genre,
            reasons: entries.narrowed(kind: nil, genre: genre).reasons,
            selectedReason: reason,
            isLoading: isLoading,
            errorMessage: errorMessage
        ) { action in
            switch action {
            case let .openBook(book): destination = .book(book)
            case let .menu(book, action): quick = BookQuickRequest(book: book, action: action)
            case let .selectGenre(genre): withAnimation(.smooth) { self.genre = genre }
            case let .selectReason(reason):
                withAnimation(.smooth) {
                    self.reason = reason
                    // A genre the reason leaves no book in lets go.
                    if let genre, !genres.contains(genre) { self.genre = nil }
                }
            case .refresh: Task { await load() }
            }
        }
        .scrollAwayBar(BookShelf.all.title)
        .pushesDetail(item: $destination) { LibraryDestinationScreen(destination: $0, client: client) }
        .performsBookQuickActions($quick, client: client) { destination = $0 }
        .task { if entries.isEmpty { await load() } }
        .onReceive(NotificationCenter.default.publisher(for: .shioriDataDidChange)) { _ in
            Task { await load() }
        }
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let pile = try await client.wholePile(view)
            withAnimation(.smooth) { entries = pile.shelfEntries }
            errorMessage = nil
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

/// The pile's "Séries", connected: the series screen's own model, its sagas
/// to continue narrowed in the app to a genre and a format.
struct PileSeriesScreen: View {
    @State private var viewModel: SeriesShelfViewModel
    @State private var genre: BookGenre?
    @State private var format: BookFormat?
    @State private var opened: FollowedSeries?

    init(view: ShelvesView = ShelvesView(), genre: BookGenre? = nil, client: SeriesClient = .live) {
        _viewModel = State(initialValue: SeriesShelfViewModel(client: client))
        _genre = State(initialValue: view.genre ?? genre)
        _format = State(initialValue: view.format)
    }

    /// The sagas being read with a volume to read next, "Séries à continuer".
    private var toContinue: [FollowedSeries] {
        viewModel.upNext.map(\.series)
    }

    private func formats(in toContinue: [FollowedSeries]) -> [BookFormat] {
        let held = Set(toContinue.map(\.heldFormat))
        return BookFormat.allCases.filter(held.contains)
    }

    private func genres(in toContinue: [FollowedSeries], format: BookFormat?) -> [BookGenre] {
        let held = Set(toContinue.filter { format == nil || $0.heldFormat == format }.compactMap(\.genre))
        return BookGenre.alphabetical.filter(held.contains)
    }

    var body: some View {
        let toContinue = self.toContinue
        PileSeriesPage(
            series: toContinue.filter {
                (format == nil || $0.heldFormat == format) && (genre == nil || $0.genre == genre)
            },
            genres: genres(in: toContinue, format: format),
            selectedGenre: genre,
            formats: formats(in: toContinue),
            selectedFormat: format,
            isLoading: viewModel.isLoading
        ) { action in
            switch action {
            case let .open(saga): opened = saga
            case let .selectGenre(genre): withAnimation(.smooth) { self.genre = genre }
            case let .selectFormat(format):
                withAnimation(.smooth) {
                    self.format = format
                    if let genre, !genres(in: self.toContinue, format: format).contains(genre) { self.genre = nil }
                }
            case .refresh: Task { await viewModel.load() }
            }
        }
        .scrollAwayBar(String(localized: "Séries"))
        .pushesDetail(item: $opened) { SeriesScreen(seriesId: $0.seriesId, opening: SeriesOpening($0)) }
        .task { await viewModel.loadOnAppear() }
        .onReceive(NotificationCenter.default.publisher(for: .shioriDataDidChange)) { _ in
            Task { await viewModel.load() }
        }
    }
}

#if DEBUG
#Preview("Livres") {
    NavigationStack { PileBooksScreen(view: ShelvesView(), client: .preview) }
}

#Preview("Séries") {
    NavigationStack { PileSeriesScreen(client: .preview) }
}
#endif
