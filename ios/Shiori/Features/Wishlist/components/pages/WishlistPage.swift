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
    /// "Livres", narrowed to what is not to be had yet: the last rail's header.
    case openUnavailable
    case openSeries
    case refresh
}

/// "Liste d'envies", cut as the pile is: what came on last — an edition
/// awaited coming back up the day the watch sees it announced, dated or out —
/// then a rail per way a book came onto the list: the reader's own shelf, a
/// friend's, the discoveries, the award winners, a followed author's, the
/// scans, the Goodreads import. An edition awaited sits in the rail of the
/// page it was awaited from, under its day; those not to be had yet leave
/// their rail for the last one, "Non disponibles", every way in together,
/// greyed, each saying where it came from. The pills narrow every rail to a
/// genre; a book with none shows under "Tout" alone. A section with nothing
/// in it is not drawn.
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
                rail("Récemment ajoutés", wishlist.recentlyAdded(now: now).map(recentItem), id: "recent", opens: .openBooks(nil))
                rail("Autres éditions de vos livres", items(of: .library), id: "library", opens: .openBooks(.library))
                rail("Conseillés par vos amis", items(of: .friend), id: "friends", opens: .openBooks(.friend))
                rail("Découvertes", items(of: .discovery), id: "discovered", opens: .openBooks(.discovery))
                rail("Primés", items(of: .award), id: "awarded", opens: .openBooks(.award))
                rail("De vos auteurs", items(of: .author), id: "authors", opens: .openBooks(.author))
                rail("Scannés", items(of: .scan), id: "scanned", opens: .openBooks(.scan))
                rail("Importés de Goodreads", items(of: .goodreads), id: "goodreads", opens: .openBooks(.goodreads))
                rail("Non disponibles", unavailableItems, id: "unavailable", opens: .openUnavailable)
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
        .refreshable { onAction(.refresh) }
        .overlay { emptyState }
    }

    /// One way in's rail: its books and editions to be had, as they came,
    /// the latest first.
    private func items(of source: WishlistSource) -> [PosterRow.Item] {
        wishlist.narrowed(source: source).entries.filter { !$0.isUnavailable }.map(sourceItem)
    }

    /// The last rail: every edition not to be had yet, whatever its way in,
    /// greyed, saying where it came from as its foot in "Livres" does.
    private var unavailableItems: [PosterRow.Item] {
        wishlist.narrowed(unavailable: true).awaited
            .sorted { ($0.addedAt ?? .distantPast) > ($1.addedAt ?? .distantPast) }
            .map { edition($0, caption: $0.mosaicCaption) }
    }

    /// Under a cover in a way in's rail: where it came from for a book
    /// wished for — the friend, the award, the author, the day it was
    /// scanned —, where it stands for an edition awaited not out yet.
    private func sourceItem(_ entry: WishlistEntry) -> PosterRow.Item {
        switch entry {
        case let .wish(wish):
            let caption = switch wish.origin {
            case .scan, .goodreads: dated(wish.wishedAt)
            default: entry.originCaption
            }
            return self.wish(wish, caption: caption)
        case let .edition(edition):
            return self.edition(edition, caption: entry.originCaption)
        }
    }

    private func recentItem(_ entry: WishlistEntry) -> PosterRow.Item {
        switch entry {
        case let .wish(wish): self.wish(wish, caption: entry.addedAt.map(dated) ?? "")
        // An edition still to come says where it stands rather than the day
        // it came up; one out is dated as a wish is.
        case let .edition(edition):
            self.edition(edition, caption: edition.wishlistCaption ?? entry.addedAt.map(dated) ?? "")
        }
    }

    private func wish(_ wish: Wish, caption: String) -> PosterRow.Item {
        PosterRow.Item(
            book: wish.cover,
            caption: caption,
            open: { onAction(.openWish(wish)) },
            dropWished: { onAction(.dropWish(wish)) }
        )
    }

    private func edition(_ edition: AwaitedEdition, caption: String) -> PosterRow.Item {
        PosterRow.Item(
            book: edition.cover,
            caption: caption,
            greyed: edition.isUnavailable,
            open: { onAction(.openEdition(edition)) },
            dropWished: { onAction(.dropEdition(edition)) }
        )
    }

    private func dated(_ date: Date) -> String {
        date.formatted(.dateTime.day().month(.abbreviated))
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
