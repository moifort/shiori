import SwiftUI

/// Everything the pile's page can ask for.
enum PileAction {
    case openBook(Book)
    case openSeries(FollowedSeries)
    /// A volume the reader lacks, on its own page.
    case openVolume(DiscoveryVolume)
    case selectGenre(BookGenre?)
    case menu(Book, BookQuickAction)
    /// The pile's "Livres": from its row or "Récemment ajoutés" whole (nil),
    /// from a rail's chevron narrowed to its reason, as the wish list's rails
    /// open its "Livres".
    case openBooks(PileSectionKind?)
    /// The pile's "Séries": from its row or the chevron of "Séries à continuer".
    case openSeriesShelf
    case refresh
}

/// "Pile à lire", for choosing the next book, as the wish list is laid out:
/// the rows "Livres" and "Séries" at the top, the genre pills, then a rail
/// per reason to read one —
/// what was begun, the next volume of each saga in progress as the series
/// screen's "Séries à continuer" draws it, what was added last, what someone recommended, the favourite
/// authors and narrators, the award winners, the authors never read. The pills narrow every rail to a genre.
struct PilePage: View {
    let pile: Pile
    /// The series screen's "Séries à continuer", narrowed to the pills: a rail after
    /// the books begun, above "Récemment ajoutés".
    var upNext: [(series: FollowedSeries, volume: FollowedSeries.NextVolume)] = []
    var genres: [BookGenre] = []
    var selectedGenre: BookGenre?
    /// The genre the rails on screen were cut for, which trails the pill
    /// while a genre never shown is on its way: they dim until it arrives,
    /// then give way in one beat. Nil follows the pill.
    var shownGenre: BookGenre?? = nil
    let isLoading: Bool
    let errorMessage: String?
    let onAction: (PileAction) -> Void

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 28) {
                linkRows
                pills
                if sections.isEmpty, upNext.isEmpty {
                    empty
                } else {
                    // Another genre is another set of rails, not the same
                    // ones retouched: the old ones leave at once and the new
                    // ones fade in where they stand, so no rail slides
                    // through another on its way out.
                    VStack(alignment: .leading, spacing: 28) {
                        if sections.first?.kind != .toFinish { followOn }
                        ForEach(sections) { section in
                            rail(section)
                            if section.kind == .toFinish { followOn }
                        }
                        // The sagas to continue came first, from their own
                        // snapshot: the books' rails are still on their way.
                        if sections.isEmpty, isLoading {
                            ProgressView()
                                .frame(maxWidth: .infinity)
                                .padding(.top, 12)
                        }
                    }
                    .id(railsGenre)
                    .transition(.asymmetric(insertion: .opacity, removal: .identity))
                    .opacity(isSwitching ? 0.35 : 1)
                    .allowsHitTesting(!isSwitching)
                    .animation(.smooth, value: isSwitching)
                }
            }
            .padding(.bottom, 32)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(BookShelf.toRead.title)
        .refreshable(until: isLoading) { onAction(.refresh) }
    }

    /// The genre the rails are those of.
    private var railsGenre: BookGenre? { shownGenre ?? selectedGenre }
    private var isSwitching: Bool { railsGenre != selectedGenre }

    /// The server's sections but its "La suite", which "Séries à continuer" replaces.
    private var sections: [PileSection] {
        pile.sections.filter { $0.kind != .nextVolume }
    }

    /// What comes after the books begun: "Séries à continuer". The server's
    /// "Récemment ajoutés" follows it.
    @ViewBuilder private var followOn: some View {
        if !upNext.isEmpty {
            SeriesUpNextRail(upNext: upNext, onOpenAll: { onAction(.openSeriesShelf) }) { onAction(.open($0)) }
        }
    }

    /// "Livres" and "Séries", as the wish list opens its lists: "Séries" only
    /// while a saga is to continue.
    @ViewBuilder private var linkRows: some View {
        if !sections.isEmpty || !upNext.isEmpty || selectedGenre != nil {
            VStack(spacing: 0) {
                LibraryLinkRow(symbol: "book.pages", title: String(localized: "Livres")) {
                    onAction(.openBooks(nil))
                }
                .accessibilityIdentifier("pile-books")
                if !upNext.isEmpty {
                    LibraryLinkRow(symbol: "square.stack", title: String(localized: "Séries")) {
                        onAction(.openSeriesShelf)
                    }
                    .accessibilityIdentifier("pile-series")
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, -12)
        }
    }

    @ViewBuilder private var pills: some View {
        if genres.count > 1 {
            FilterPills(
                pills: genres.map { FilterPills.Pill(id: $0.rawValue, label: $0.label) },
                selected: selectedGenre?.rawValue
            ) { onAction(.selectGenre($0.flatMap(BookGenre.init(rawValue:)))) }
        }
    }

    private func rail(_ section: PileSection) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            RowHeader(
                title: LocalizedStringKey(section.kind.title),
                style: .inline,
                action: { onAction(.openBooks(section.kind == .recentlyAdded ? nil : section.kind)) }
            )
            .padding(.horizontal, 20)
            PosterRow(
                items: section.picks.map { .init(book: $0.book, label: section.label(of: $0)) },
                onOpen: { onAction(.openBook($0)) },
                onMenu: { onAction(.menu($0, $1)) }
            )
            .contentMargins(.horizontal, 20, for: .scrollContent)
        }
        .accessibilityIdentifier("pile-section-\(section.kind.rawValue)")
    }

    @ViewBuilder private var empty: some View {
        if let errorMessage, !isLoading {
            EmptyState.failure("Pile indisponible", message: errorMessage) { onAction(.refresh) }
                .padding(.top, 60)
        } else if isLoading {
            ProgressView()
                .frame(maxWidth: .infinity)
                .padding(.top, 80)
        } else {
            EmptyState(
                systemImage: "book.pages",
                title: "Pile vide",
                message: "Les livres à lire et ceux en cours s'afficheront ici."
            )
            .padding(.top, 60)
        }
    }
}

#if DEBUG
#Preview("Pile") {
    NavigationStack {
        PilePage(
            pile: Showcase.pile(view: ShelvesView()),
            upNext: Showcase.seriesPage(limit: 200, after: nil, mode: .all, state: nil).items.filter { !$0.isSetAside }.upNext,
            genres: Showcase.pile(view: ShelvesView()).genres,
            isLoading: false,
            errorMessage: nil
        ) { _ in }
    }
}

#Preview("Empty") {
    NavigationStack {
        PilePage(pile: Pile(), isLoading: false, errorMessage: nil) { _ in }
    }
}
#endif
