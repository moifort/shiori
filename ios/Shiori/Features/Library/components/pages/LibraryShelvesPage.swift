import SwiftUI

/// Everything the Library tab's entry screen can ask for.
enum LibraryShelvesAction {
    case openBook(Book)
    case openShelf(BookShelf)
    case openSeriesShelf
    case openSeries(FollowedSeries)
    case openAuthors
    case openAuthor(FollowedAuthor)
    case openNarrators
    case openNarrator(NarratorRow)
    case openWishlist
    case openGenre(BookGenre)
    case selectFormat(BookFormat?)
    case menu(Book, BookQuickAction)
    case refresh
}

/// The Library tab's entry screen, as the TV app lays out its library: the
/// bar's title, the rows of the books, the series, the authors, the
/// narrators, the pile and the wish list, the format pills that narrow them and everything under them,
/// then rails in a fixed order — what moved last, the favourites, the
/// genres. The pile has its row among the lists.
/// A rail with nothing in it is not drawn, and no header counts. A genre tile
/// opens "Livres" on its genre.
struct LibraryShelvesPage: View {
    let shelves: LibraryShelves
    /// The format pills offered, and the one chosen.
    let formats: [BookFormat]
    let selectedFormat: BookFormat?
    /// The pill the rails drawn are those of, which trails the pill chosen
    /// while a view never shown is on its way: they dim until it arrives,
    /// then give way in one beat.
    var shownFilter: String = ""
    var isSwitching = false
    let isLoading: Bool
    let errorMessage: String?
    let onAction: (LibraryShelvesAction) -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 30) {
                header
                VStack(alignment: .leading, spacing: 30) {
                    if shelves.isEmpty {
                        emptyState
                    } else {
                        entryRails
                    }
                }
                .replacedOnSwitch(of: shownFilter, isSwitching: isSwitching)
            }
            .padding(.top, 4)
            .padding(.bottom, 32)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(String(localized: "Bibliothèque"))
        .scrollAwayBar(String(localized: "Bibliothèque")) {
            // The tab's root carries "Partager" and the avatar, as the home does.
            ShareListsButton(look: .glass)
            AccountSettingsButton()
        }
        .refreshable(until: isLoading) { onAction(.refresh) }
        .overlay(alignment: .top) {
            if isLoading, shelves.isEmpty { ProgressView().padding(.top, 120) }
        }
    }

    // MARK: - Header

    @ViewBuilder private var header: some View {
        VStack(alignment: .leading, spacing: 16) {
            if !shelves.isEmpty {
                LibraryLinkRows(
                    showsSeries: !shelves.series.isEmpty,
                    showsAuthors: !shelves.authors.isEmpty,
                    showsNarrators: !shelves.narrators.isEmpty,
                    showsPile: shelves.offersPile,
                    onAction: onAction
                )
            }
            if formats.count > 1 {
                FilterPills(
                    pills: formats.map { FilterPills.Pill(id: $0.rawValue, label: $0.shelfLabel) },
                    selected: selectedFormat?.rawValue
                ) { id in onAction(.selectFormat(id.flatMap(BookFormat.init(rawValue:)))) }
            }
        }
    }

    // MARK: - Rails

    @ViewBuilder private var entryRails: some View {
        // "Récemment" is the head of "Livres", both newest shelved first: its
        // header opens the whole list, as the wish list's do.
        // The pile is a row at the top, not a rail.
        bookRail(.recent, shelves.recent, context: .recent, opens: .all)
        bookRail(.loved, shelves.favorites, context: .lovedByYear)
        if !shelves.genres.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                RowHeader(title: "Par genre", style: .inline)
                    .padding(.horizontal, 20)
                GenreTileGrid(genres: shelves.genres) { onAction(.openGenre($0)) }
            }
        }
    }

    @ViewBuilder
    private func bookRail(
        _ shelf: BookShelf,
        _ books: [Book],
        context: PosterLabel.Context,
        title: LocalizedStringKey? = nil,
        opens: BookShelf? = nil
    ) -> some View {
        if !books.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                RowHeader(title: title ?? LocalizedStringKey(shelf.title), style: .inline) {
                    onAction(.openShelf(opens ?? shelf))
                }
                .padding(.horizontal, 20)
                PosterRow(
                    items: books.map { .init(book: $0, label: PosterLabel.of($0, in: context)) },
                    onOpen: { onAction(.openBook($0)) },
                    onMenu: { onAction(.menu($0, $1)) }
                )
                .contentMargins(.horizontal, 20, for: .scrollContent)
            }
            .accessibilityIdentifier("library-rail-\(shelf.rawValue)")
        }
    }

    @ViewBuilder private var emptyState: some View {
        if let errorMessage, !isLoading {
            EmptyState.failure("Bibliothèque indisponible", message: errorMessage) {
                onAction(.refresh)
            }
        } else if !isLoading {
            EmptyState(
                systemImage: "book.pages",
                title: "Votre bibliothèque est vide",
                message: "Scannez la couverture d'un livre pour commencer."
            )
        }
    }
}

extension BookFormat {
    /// The format as a pill names the books of it: "Livres", "Mangas", "BD".
    var shelfLabel: String {
        switch self {
        case .book: String(localized: "Livres")
        case .audiobook: String(localized: "Livres audio")
        case .bandeDessinee: String(localized: "BD")
        case .comic: String(localized: "Comics")
        case .manga: String(localized: "Mangas")
        }
    }
}

#if DEBUG
#Preview("Library") {
    NavigationStack {
        LibraryShelvesPage(
            shelves: Showcase.libraryShelves(view: ShelvesView()),
            formats: Showcase.libraryShelves(view: ShelvesView()).formats,
            selectedFormat: nil,
            isLoading: false,
            errorMessage: nil
        ) { _ in }
    }
}

#Preview("Empty") {
    NavigationStack {
        LibraryShelvesPage(shelves: LibraryShelves(), formats: [], selectedFormat: nil, isLoading: false, errorMessage: nil) { _ in }
    }
}
#endif
