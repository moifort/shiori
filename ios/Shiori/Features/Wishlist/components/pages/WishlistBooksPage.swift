import SwiftUI

/// Everything the wishlist's "Livres" page can ask for.
enum WishlistBooksAction {
    case open(WishlistEntry)
    /// "Retirer", from a cover's long press.
    case drop(WishlistEntry)
    case selectGenre(BookGenre?)
    case selectSource(WishlistSource?)
    /// "Non disponible", the menu's switch: the editions not to be had yet alone.
    case selectUnavailable(Bool)
}

/// The wishlist's "Livres", as the library's: the covers alone, five by row,
/// edge to edge, under the month each came onto the list. Every cover says at
/// its foot what the rail of its way in says, an edition announced its day; one
/// not to be had yet is greyed. The pills narrow it to a genre; the toolbar's
/// menu to a way in and to what is not to be had yet. A saga's own page draws
/// it bare, without either.
struct WishlistBooksPage: View {
    let title: String
    let months: [WishlistMonth]
    var genres: [BookGenre] = []
    var selectedGenre: BookGenre?
    var sources: [WishlistSource] = []
    var selectedSource: WishlistSource?
    /// The menu's "Non disponible" switch; nil offers none, as on a saga's
    /// page or a list with nothing to wait for.
    var unavailable: Bool?
    /// "Partager" beside the filter; a saga's page offers none.
    var sharesLists = true
    let onAction: (WishlistBooksAction) -> Void

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 2), count: 5)

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if genres.count > 1 {
                    FilterPills(
                        pills: genres.map { FilterPills.Pill(id: $0.rawValue, label: $0.label) },
                        selected: selectedGenre?.rawValue
                    ) { onAction(.selectGenre($0.flatMap(BookGenre.init(rawValue:)))) }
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
                            Button { onAction(.open(entry)) } label: { cell(entry) }
                                .buttonStyle(.plain)
                                .accessibilityElement(children: .ignore)
                                .accessibilityLabel(Text(accessibilityLabel(of: entry)))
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
    private func cell(_ entry: WishlistEntry) -> some View {
        GeometryReader { proxy in
            BookCover(book: entry.cover, width: proxy.size.width, showsFormatBadge: false, cornerRadius: 0)
                .saturation(entry.isUnavailable ? 0 : 1)
                .overlay { if entry.isUnavailable { Color.black.opacity(PosterLabel.setAsideDimming) } }
        }
        .aspectRatio(2 / 3, contentMode: .fit)
        .overlay(alignment: .bottom) {
            MosaicFoot(foot: entry.mosaicFoot)
        }
        .clipped()
        .contentShape(.rect)
    }

    private func accessibilityLabel(of entry: WishlistEntry) -> String {
        // The grey is read out too: "Indisponible", then what the foot says,
        // then where it came from, which a genre at the foot leaves unsaid.
        var parts = [entry.cover.title]
        if case let .edition(edition) = entry, let state = edition.wishlistCaption { parts.append(state) }
        let source: String = if case let .wish(wish) = entry { wish.sourceCaption } else { entry.source.caption() }
        for part in [entry.mosaicFoot.text, source] where !parts.contains(part) { parts.append(part) }
        return parts.joined(separator: ", ")
    }

    /// The way in, then what is not to be had yet, as the library's menu
    /// puts "Coups de cœur" under the statuses: the genres hold the pills.
    /// Only what the list holds is offered; nothing to choose offers no menu.
    @ToolbarContentBuilder private var filterMenu: some ToolbarContent {
        if sources.count > 1 || unavailable != nil {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    if sources.count > 1 {
                        Section("Provenance") {
                            choice(String(localized: "Toutes"), isOn: selectedSource == nil) { onAction(.selectSource(nil)) }
                            ForEach(sources) { source in
                                choice(source.label, isOn: selectedSource == source) { onAction(.selectSource(source)) }
                            }
                        }
                    }
                    if let unavailable {
                        Divider()
                        Toggle(isOn: Binding(get: { unavailable }, set: { onAction(.selectUnavailable($0)) })) {
                            Label("Non disponible", systemImage: "hourglass")
                        }
                    }
                } label: {
                    ShelfFilterLabel(
                        symbol: unavailable == true ? "hourglass" : "line.3.horizontal.decrease",
                        title: filterTitle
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

    /// What the menu's button says: what narrows the page, "Tout" when nothing does.
    private var filterTitle: String {
        [selectedSource?.label, unavailable == true ? String(localized: "Non disponible") : nil]
            .compactMap { $0 }.joined(separator: " · ")
            .nilIfEmpty ?? String(localized: "Tout")
    }
}

/// A line at a cover's foot, in white on a blur of the cover, as the library's
/// mosaic draws its stars: what the book's way in says of it, or the day an
/// edition comes, after the calendar as in the rails.
private struct MosaicFoot: View {
    let foot: WishlistFoot

    var body: some View {
        HStack(spacing: 3) {
            if foot.isReleaseDay { Image(systemName: "calendar").font(.system(size: 9, weight: .semibold)) }
            Text(foot.text)
        }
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
                    .environment(\.colorScheme, .dark)
                    .mask(LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .center))
            }
    }
}

private extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}

#Preview {
    NavigationStack {
        WishlistBooksPage(
            title: "Livres",
            months: Wishlist.preview.months(),
            genres: Wishlist.preview.genres,
            sources: Wishlist.preview.sources,
            unavailable: false
        ) { _ in }
    }
    .environment(\.colorScheme, .dark)
}
