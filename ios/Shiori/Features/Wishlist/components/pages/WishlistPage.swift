import SwiftUI

/// Everything the wishlist's page can ask for.
enum WishlistAction {
    case openEdition(AwaitedEdition)
    case openWish(Wish)
    /// "Retirer", from a cover's long press: off the list.
    case dropWish(Wish)
    case dropEdition(AwaitedEdition)
    case selectFormat(BookFormat?)
    case selectGenre(BookGenre?)
    case openBooks
    case openSeries
    case refresh
}

/// "Liste d'envies", cut as the pile is: what came on last, then a rail per
/// way a book came onto the list — the editions awaited that are out, a
/// friend's, the discoveries, the award winners, a followed author's, the
/// scans, the Goodreads import — and last the editions awaited still to come,
/// on two rows once there are many. The pills narrow every rail to a genre,
/// the toolbar's menu to a format. A section with nothing in it is not drawn.
struct WishlistPage: View {
    let wishlist: Wishlist
    var formats: [BookFormat] = []
    var selectedFormat: BookFormat?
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
                if !wishlist.isEmpty || selectedGenre != nil || selectedFormat != nil {
                    // As the library and a friend's page open their lists.
                    VStack(spacing: 0) {
                        LibraryLinkRow(symbol: "book.pages", title: String(localized: "Livres")) {
                            onAction(.openBooks)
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
                rail("Récemment ajoutés", wishlist.recentlyAdded(now: now).map(recentItem), id: "recent")
                rail("Guettés · disponibles", wishlist.released.map { edition(
                    $0,
                    caption: $0.date.map { String(localized: "Sorti \(ReleaseDateText.short($0))") }
                        ?? String(localized: "Sorti")
                ) }, id: "released")
                rail("Conseillés par vos amis", wishlist.wishes(from: .friend).map { wish(
                    $0,
                    caption: $0.originLabel.map { String(localized: "Par \(PileSection.firstName($0))") }
                        ?? String(localized: "Un ami")
                ) }, id: "friends")
                rail("Découvertes", wishlist.wishes(from: .discovery).map { wish($0, caption: $0.originCaption) }, id: "discovered")
                rail("Primés", wishlist.wishes(from: .award).map { wish($0, caption: $0.originCaption) }, id: "awarded")
                rail("De vos auteurs", wishlist.wishes(from: .author).map { wish(
                    $0,
                    caption: $0.authors.first.map(PileSection.surname) ?? $0.originCaption
                ) }, id: "authors")
                rail("Scannés", wishlist.wishes(from: .scan).map { wish($0, caption: dated($0.wishedAt)) }, id: "scanned")
                rail("Importés de Goodreads", wishlist.wishes(from: .goodreads).map { wish($0, caption: dated($0.wishedAt)) }, id: "goodreads")
                rail("Guettés · en cours", wishlist.pending.map { edition($0, caption: pendingCaption($0)) }, id: "pending", rows: wishlist.pending.count > 6 ? 2 : 1)
            }
            // Full width even with every section empty, so the empty state
            // laid over the page is not squeezed into a zero-wide column.
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 4)
            .padding(.bottom, 32)
            .animation(.smooth, value: selectedGenre)
            .animation(.smooth, value: selectedFormat)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Liste d'envies")
        .refreshable { onAction(.refresh) }
        .overlay { emptyState }
        .toolbar { formatMenu }
    }

    /// The format, in the toolbar rather than a second row of pills: the
    /// genres hold the row. Only when the list holds more than one.
    @ToolbarContentBuilder private var formatMenu: some ToolbarContent {
        if formats.count > 1 {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Picker("Format", selection: Binding(
                        get: { selectedFormat },
                        set: { onAction(.selectFormat($0)) }
                    )) {
                        Text("Tout").tag(BookFormat?.none)
                        ForEach(formats, id: \.self) { format in
                            Text(format.shelfLabel).tag(BookFormat?.some(format))
                        }
                    }
                } label: {
                    ShelfFilterLabel(
                        symbol: "line.3.horizontal.decrease",
                        title: selectedFormat?.shelfLabel ?? String(localized: "Tout")
                    )
                }
                .accessibilityIdentifier("wishlist-format-filter")
            }
        }
    }

    private func recentItem(_ entry: WishlistEntry) -> PosterRow.Item {
        let caption = entry.addedAt.map(dated) ?? ""
        return switch entry {
        case let .wish(wish): self.wish(wish, caption: caption)
        case let .edition(edition): self.edition(edition, caption: caption)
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
            open: { onAction(.openEdition(edition)) },
            dropWished: { onAction(.dropEdition(edition)) }
        )
    }

    /// An edition still to come: the day it is announced for, else what is
    /// awaited of it — the recording, or the translation.
    private func pendingCaption(_ edition: AwaitedEdition) -> String {
        if let date = edition.announcedDate { return ReleaseDateText.short(date) }
        return edition.format == .audiobook ? String(localized: "Audio") : String(localized: "Traduction")
    }

    private func dated(_ date: Date) -> String {
        date.formatted(.dateTime.day().month(.abbreviated))
    }

    @ViewBuilder
    private func rail(_ title: LocalizedStringKey, _ items: [PosterRow.Item], id: String, rows: Int = 1) -> some View {
        if !items.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                RowHeader(title: title, style: .inline).padding(.horizontal, 20)
                PosterRow(items: items, rows: rows) { _ in }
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
            formats: [.book, .audiobook],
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
