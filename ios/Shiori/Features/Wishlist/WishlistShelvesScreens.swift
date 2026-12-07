import SwiftUI

extension Wishlist {
    /// The formats the list holds, in the shelves' order.
    var formats: [BookFormat] {
        let held = Set(entries.map(\.cover.format))
        return BookFormat.allCases.filter(held.contains)
    }
}

/// The wishlist's "Livres", connected: the list the wishlist screen loaded,
/// narrowed here by genre, way in and what is not to be had yet; a cover
/// opens its page. Given a saga, it shows that saga's books alone, without
/// filters.
struct WishlistBooksScreen: View {
    let viewModel: WishlistViewModel
    var series: String?

    @State private var genre: BookGenre?
    @State private var source: WishlistSource?
    @State private var unavailable: Bool

    /// A rail's header opens it narrowed to that rail's way in — or, from the
    /// "Non disponibles" rail, to what is not to be had yet —, and to the
    /// genre the list's pills hold.
    init(
        viewModel: WishlistViewModel, series: String? = nil, source: WishlistSource? = nil,
        unavailable: Bool = false, genre: BookGenre? = nil
    ) {
        self.viewModel = viewModel
        self.series = series
        _source = State(initialValue: source)
        _unavailable = State(initialValue: unavailable)
        _genre = State(initialValue: series == nil ? genre : nil)
    }
    @State private var openedEdition: AwaitedEdition?
    @State private var openedWish: Wish?

    private var base: Wishlist {
        series.map { viewModel.wishlist.narrowed(series: $0) } ?? viewModel.wishlist
    }

    /// What the menu leaves, before the genre.
    private var filtered: Wishlist { base.narrowed(source: source).narrowed(unavailable: unavailable) }

    /// The pills: the genres left once the menu's filters are picked.
    private var genres: [BookGenre] {
        guard series == nil else { return [] }
        let genres = filtered.genres
        return genres.count > 1 ? genres : []
    }

    var body: some View {
        WishlistBooksPage(
            title: series ?? String(localized: "Livres"),
            months: filtered.narrowed(format: nil, genre: genre).months(),
            genres: genres,
            selectedGenre: genre,
            sources: series == nil ? base.sources : [],
            selectedSource: source,
            // Offered while there is something to wait for, or it is on.
            unavailable: series == nil && (unavailable || base.awaited.contains(where: \.isUnavailable))
                ? unavailable : nil
        ) { action in
            switch action {
            case let .open(.wish(wish)): openedWish = wish
            case let .open(.edition(edition)): openedEdition = edition
            case let .drop(.wish(wish)): Task { await viewModel.remove(wish) }
            case let .drop(.edition(edition)): Task { await viewModel.stopAwaiting(edition) }
            case let .selectGenre(genre): withAnimation(.smooth) { self.genre = genre }
            case let .selectSource(source): withAnimation(.smooth) { self.source = source; dropGenreLeftOut() }
            case let .selectUnavailable(on): withAnimation(.smooth) { unavailable = on; dropGenreLeftOut() }
            }
        }
        .pushesDetail(item: $openedWish) { WishScreen(wish: $0) }
        .pushesDetail(item: $openedEdition) { AwaitedEditionScreen(edition: $0) }
    }

    /// A genre the new filters leave no book in lets go, as the list's does.
    private func dropGenreLeftOut() {
        if let genre, !genres.contains(genre) { self.genre = nil }
    }
}

/// The wishlist's "Séries", connected: a saga opens its books.
struct WishlistSeriesScreen: View {
    let viewModel: WishlistViewModel

    @State private var genre: BookGenre?
    @State private var format: BookFormat?
    @State private var opened: WishlistSeries?

    /// Opened from the list, narrowed to the genre its pills hold.
    init(viewModel: WishlistViewModel, genre: BookGenre? = nil) {
        self.viewModel = viewModel
        _genre = State(initialValue: genre)
    }

    private var genres: [BookGenre] {
        let genres = viewModel.wishlist.narrowed(format: format, genre: nil).genres
        return genres.count > 1 ? genres : []
    }

    var body: some View {
        WishlistSeriesPage(
            series: viewModel.wishlist.narrowed(format: format, genre: genre).series,
            genres: genres,
            selectedGenre: genre,
            formats: viewModel.wishlist.formats,
            selectedFormat: format
        ) { action in
            switch action {
            case let .open(saga): opened = saga
            case let .selectGenre(genre): withAnimation(.smooth) { self.genre = genre }
            case let .selectFormat(format):
                withAnimation(.smooth) {
                    self.format = format
                    if let genre, !genres.contains(genre) { self.genre = nil }
                }
            }
        }
        .pushesDetail(item: $opened) { saga in
            WishlistBooksScreen(viewModel: viewModel, series: saga.name)
        }
    }
}
