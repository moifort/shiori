import SwiftUI

/// Everything the wishlist's "Livres" page can ask for.
enum WishlistBooksAction {
    case open(WishlistEntry)
    /// "Retirer", from a cover's long press.
    case drop(WishlistEntry)
    case selectGenre(BookGenre?)
    case selectSource(WishlistSource?)
    /// "Disponibles", the pill after "Tout": what can be had now alone.
    case selectAvailable(Bool)
}

/// The wishlist's "Livres", as the library's: the covers alone, five by row,
/// edge to edge, under the month each came onto the list. Every cover says at
/// its foot what the rail of its way in says, an edition announced its day; one
/// not to be had yet is greyed. The pills narrow it to what can be had now and
/// to a genre; the toolbar's menu to a way in. A saga's own page draws it bare,
/// without either.
struct WishlistBooksPage: View {
    let title: String
    let months: [WishlistMonth]
    var genres: [BookGenre] = []
    var selectedGenre: BookGenre?
    var sources: [WishlistSource] = []
    var selectedSource: WishlistSource?
    /// The "Disponibles" pill; nil offers none, as on a saga's page or a list
    /// with nothing to wait for.
    var available: Bool?
    /// "Partager" beside the filter; a saga's page offers none.
    var sharesLists = true
    let onAction: (WishlistBooksAction) -> Void

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 2), count: 5)

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if genres.count > 1 || available != nil {
                    FilterPills(
                        pills: genres.count > 1
                            ? genres.map { FilterPills.Pill(id: $0.rawValue, label: $0.label) } : [],
                        selected: selectedGenre?.rawValue,
                        onSelect: { onAction(.selectGenre($0.flatMap(BookGenre.init(rawValue:)))) },
                        toggle: available.map { FilterPills.Switch(label: String(localized: "Disponibles"), isOn: $0) },
                        onToggle: { onAction(.selectAvailable($0)) }
                    )
                    .padding(.bottom, 8)
                }
                ForEach(months) { month in
                    Text(month.title)
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 20)
                        .padding(.top, 14)
                        .padding(.bottom, 8)
                        .accessibilityAddTraits(.isHeader)
                        .transition(.opacity)
                    LazyVGrid(columns: columns, spacing: 2) {
                        ForEach(month.entries) { entry in
                            let foot = entry.mosaicFoot
                            Button { onAction(.open(entry)) } label: { cell(entry, foot: foot) }
                                .buttonStyle(.plain)
                                .accessibilityElement(children: .ignore)
                                .accessibilityLabel(Text(accessibilityLabel(of: entry, foot: foot)))
                                .accessibilityAddTraits(.isButton)
                                .accessibilityIdentifier("wishlist-book")
                                .wishContextMenu(entry.cover) { onAction(.drop(entry)) }
                                .transition(.homeCard)
                        }
                    }
                }
            }
            .padding(.bottom, 32)
            .animation(.smooth, value: months)
            .animation(.smooth, value: selectedGenre)
            .animation(.smooth, value: available)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(title)
        .toolbar {
            if sharesLists {
                ToolbarItem(placement: .primaryAction) { ShareListsButton() }
                ToolbarSpacer(.fixed, placement: .primaryAction)
            }
            filterMenu
        }
        .overlay {
            if months.isEmpty {
                EmptyState(systemImage: "bookmark", title: "Aucune envie", message: "Aucun livre ne correspond à ces filtres.")
            }
        }
    }

    /// One cover, as the library's mosaic draws it, its way in's word at its
    /// foot; an edition not to be had yet in black and white and dimmed, as a
    /// volume a series lacks.
    private func cell(_ entry: WishlistEntry, foot: WishlistFoot) -> some View {
        GeometryReader { proxy in
            BookCover(book: entry.cover, width: proxy.size.width, showsFormatBadge: false, cornerRadius: 0)
                .saturation(entry.isUnavailable ? 0 : 1)
                .overlay { if entry.isUnavailable { Color.black.opacity(PosterLabel.setAsideDimming) } }
        }
        .aspectRatio(2 / 3, contentMode: .fit)
        .overlay(alignment: .bottom) {
            MosaicFoot(foot: foot)
        }
        .clipped()
        .contentShape(.rect)
    }

    private func accessibilityLabel(of entry: WishlistEntry, foot: WishlistFoot) -> String {
        // The grey is read out too: "Indisponible", then what the foot says,
        // then where it came from, which a genre at the foot leaves unsaid.
        var parts = [entry.cover.title]
        if case let .edition(edition) = entry, let state = edition.wishlistCaption { parts.append(state) }
        let source: String = if case let .wish(wish) = entry { wish.sourceCaption } else { entry.source.caption() }
        for part in [foot.text, source] where !parts.contains(part) { parts.append(part) }
        return parts.joined(separator: ", ")
    }

    /// The way in: the pills hold what can be had and the genres. Only what
    /// the list holds is offered; a single way in offers no menu.
    @ToolbarContentBuilder private var filterMenu: some ToolbarContent {
        if sources.count > 1 {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Section("Provenance") {
                        choice(String(localized: "Toutes"), isOn: selectedSource == nil) { onAction(.selectSource(nil)) }
                        ForEach(sources) { source in
                            choice(source.label, isOn: selectedSource == source) { onAction(.selectSource(source)) }
                        }
                    }
                } label: {
                    ShelfFilterLabel(
                        symbol: "line.3.horizontal.decrease",
                        title: selectedSource?.label ?? String(localized: "Tout")
                    )
                }
                .accessibilityIdentifier("wishlist-books-filter")
            }
        }
    }

    /// One line of the menu, ticked when it is the one picked.
    private func choice(_ title: String, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            if isOn { Label(title, systemImage: "checkmark") } else { Text(title) }
        }
    }
}

/// A line at a cover's foot, in white on a blur of the cover, as the library's
/// mosaic draws its stars: what the book's way in says of it, or the day an
/// edition comes.
private struct MosaicFoot: View {
    let foot: WishlistFoot

    var body: some View {
        Text(foot.text)
            .font(.system(size: 10, weight: .semibold))
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .foregroundStyle(.white)
            .shadow(color: .black.opacity(0.45), radius: 2)
            .frame(maxWidth: .infinity)
            .padding(.horizontal, 2)
            .padding(.top, 10)
            .padding(.bottom, 4)
            .background(alignment: .bottom) {
                Rectangle()
                    .fill(.ultraThinMaterial)
                    // Dark in both schemes: the line is white, over the cover.
                    .environment(\.colorScheme, .dark)
                    .mask(LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .center))
            }
    }
}

#Preview {
    NavigationStack {
        WishlistBooksPage(
            title: "Livres",
            months: Wishlist.preview.months(),
            genres: Wishlist.preview.genres,
            sources: Wishlist.preview.sources,
            available: false
        ) { _ in }
    }
    .environment(\.colorScheme, .dark)
}

#Preview("Disponibles, une seule provenance") {
    NavigationStack {
        WishlistBooksPage(
            title: "Livres",
            months: Wishlist.preview.narrowed(available: true).months(),
            genres: Wishlist.preview.narrowed(available: true).genres,
            available: true
        ) { _ in }
    }
    .environment(\.colorScheme, .dark)
}
