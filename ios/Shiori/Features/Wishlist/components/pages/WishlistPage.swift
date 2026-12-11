import SwiftUI

/// Everything the wishlist's page can ask for.
enum WishlistAction {
    case openEdition(AwaitedEdition)
    case openWish(Wish)
    /// "Retirer", from a cover's long press: off the list.
    case dropWish(Wish)
    case dropEdition(AwaitedEdition)
    case selectGenre(BookGenre?)
    /// "Livres", narrowed to one way in when a rail's header asked.
    case openBooks(WishlistSource?)
    /// "Livres" with "Disponibles" on, from "Récemment disponibles".
    case openAvailableBooks
    case openSeries
    case refresh
}

/// "Liste d'envies", cut as the pile is: what came on last, each at the day it
/// was added, then the editions awaited that are out, the one the reader could
/// have last first —
/// then a rail per way a book came onto the list: the reader's own shelf, a
/// friend's, the discoveries, the award winners, a followed author's, the
/// scans, the Goodreads import. An edition awaited sits in the rail of the
/// page it was awaited from: what can be had first, then what is announced
/// under its day, then — greyed — what is not to be had yet, so a way in
/// whose books are all still to come is drawn too. The pills narrow every
/// rail to a genre; a book with none shows under "Tout" alone. A section
/// with nothing in it is not drawn.
struct WishlistPage: View {
    let wishlist: Wishlist
    var genres: [BookGenre] = []
    var selectedGenre: BookGenre?
    let isLoading: Bool
    let errorMessage: String?
    var now: Date = .now
    /// Whether the list holds a saga: the "Séries" row only then.
    var hasSeries = true
    let onAction: (WishlistAction) -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                if !wishlist.isEmpty || selectedGenre != nil {
                    // As the library and a friend's page open their lists.
                    VStack(spacing: 0) {
                        LibraryLinkRow(symbol: "book.pages", title: String(localized: "Livres")) {
                            onAction(.openBooks(nil))
                        }
                        .accessibilityIdentifier("wishlist-books")
                        if hasSeries {
                            LibraryLinkRow(symbol: "square.stack", title: String(localized: "Séries")) {
                                onAction(.openSeries)
                            }
                            .accessibilityIdentifier("wishlist-series")
                        }
                    }
                    .padding(.horizontal, 20)
                    .padding(.bottom, -12)
                }
                if !genres.isEmpty {
                    FilterPills(
                        pills: genres.map { FilterPills.Pill(id: $0.rawValue, label: $0.label) },
                        selected: selectedGenre?.rawValue
                    ) { onAction(.selectGenre($0.flatMap(BookGenre.init(rawValue:)))) }
                }
                // Each header opens "Livres", the latest added first: the
                // whole list from the newest rail, else its own way in.
                rail("Récemment ajoutés", wishlist.recentlyAdded(now: now).map { item($0, in: .recent) }, id: "recent", opens: .openBooks(nil))
                rail("Récemment disponibles", wishlist.recentlyAvailable.map { item(.edition($0), in: .available) }, id: "available", opens: .openAvailableBooks)
                rail("De votre bibliothèque", items(of: .library), id: "library", opens: .openBooks(.library))
                rail("Conseillés par vos amis", items(of: .friend), id: "friends", opens: .openBooks(.friend))
                rail("Découvertes", items(of: .discovery), id: "discovered", opens: .openBooks(.discovery))
                rail("Primés", items(of: .award), id: "awarded", opens: .openBooks(.award))
                rail("De vos auteurs", items(of: .author), id: "authors", opens: .openBooks(.author))
                rail("Scannés", items(of: .scan), id: "scanned", opens: .openBooks(.scan))
                rail("Importés de Goodreads", items(of: .goodreads), id: "goodreads", opens: .openBooks(.goodreads))
            }
            // Full width even with every section empty, so the empty state
            // laid over the page is not squeezed into a zero-wide column.
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 4)
            .padding(.bottom, 32)
            .animation(.smooth, value: selectedGenre)
            .animation(.smooth, value: wishlist)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Liste d'envies")
        .refreshable(until: isLoading) { onAction(.refresh) }
        .overlay { emptyState }
    }

    /// One way in's rail: all its books and editions, what can be had first,
    /// then what is announced, then what is not to be had yet; the latest
    /// added first within each.
    private func items(of source: WishlistSource) -> [PosterRow.Item] {
        wishlist.narrowed(source: source).entries.availableFirst.map { item($0, in: .source(source)) }
    }

    /// A cover with what its rail wants at its foot: the time since it was
    /// added, the friend, the award, the author, the genre — or an edition's
    /// release day. One not to be had yet is greyed, and
    /// VoiceOver says so.
    private func item(_ entry: WishlistEntry, in rail: WishlistRail) -> PosterRow.Item {
        let foot = entry.foot(in: rail, now: now)
        switch entry {
        case let .wish(wish):
            return PosterRow.Item(
                book: wish.cover,
                caption: foot.text,
                open: { onAction(.openWish(wish)) },
                dropWished: { onAction(.dropWish(wish)) }
            )
        case let .edition(edition):
            return PosterRow.Item(
                book: edition.cover,
                caption: foot.text,
                greyed: edition.isUnavailable,
                spokenState: edition.isUnavailable ? String(localized: "Indisponible") : nil,
                open: { onAction(.openEdition(edition)) },
                dropWished: { onAction(.dropEdition(edition)) }
            )
        }
    }

    @ViewBuilder
    private func rail(
        _ title: LocalizedStringKey, _ items: [PosterRow.Item], id: String, opens action: WishlistAction
    ) -> some View {
        if !items.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                RowHeader(title: title, style: .inline) { onAction(action) }
                    .padding(.horizontal, 20)
                PosterRow(items: items) { _ in }
                    .contentMargins(.horizontal, 20, for: .scrollContent)
            }
            .transition(.opacity)
            .accessibilityIdentifier("wishlist-section-\(id)")
        }
    }

    @ViewBuilder private var emptyState: some View {
        if wishlist.isEmpty {
            if isLoading {
                ProgressView()
            } else if let errorMessage {
                EmptyState.failure("Liste d'envies indisponible", message: errorMessage) { onAction(.refresh) }
            } else {
                EmptyState(
                    systemImage: "bookmark",
                    title: "Aucune envie",
                    message: "Ajoutez-y un livre depuis Découvrir ou chez un ami, ou guettez sa traduction."
                )
            }
        }
    }
}

#Preview("Filled") {
    NavigationStack {
        WishlistPage(
            wishlist: .preview,
            genres: Wishlist.preview.genres,
            isLoading: false,
            errorMessage: nil
        ) { _ in }
    }
    .environment(\.colorScheme, .dark)
}

#Preview("Empty") {
    NavigationStack {
        WishlistPage(wishlist: Wishlist(), isLoading: false, errorMessage: nil) { _ in }
    }
}
