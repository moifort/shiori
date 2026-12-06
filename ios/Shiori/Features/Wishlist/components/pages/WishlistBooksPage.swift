import SwiftUI

/// Everything the wishlist's "Livres" page can ask for.
enum WishlistBooksAction {
    case open(WishlistEntry)
    /// "Retirer", from a cover's long press.
    case drop(WishlistEntry)
    case selectGenre(BookGenre?)
    case selectFormat(BookFormat?)
    case selectSource(WishlistSource?)
}

/// The wishlist's "Livres", as the library's: the covers alone, five by row,
/// edge to edge, under the month each came onto the list. An edition awaited
/// says its day at its foot; one not to be had yet is greyed and says where
/// it came from. The
/// pills narrow it to a format; the toolbar's menu to a genre and a way in. A
/// saga's own page draws it bare, without either.
struct WishlistBooksPage: View {
    let title: String
    let months: [WishlistMonth]
    var genres: [BookGenre] = []
    var selectedGenre: BookGenre?
    var formats: [BookFormat] = []
    var selectedFormat: BookFormat?
    var sources: [WishlistSource] = []
    var selectedSource: WishlistSource?
    let onAction: (WishlistBooksAction) -> Void

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 2), count: 5)

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if formats.count > 1 {
                    FilterPills(
                        pills: formats.map { FilterPills.Pill(id: $0.rawValue, label: $0.shelfLabel) },
                        selected: selectedFormat?.rawValue
                    ) { onAction(.selectFormat($0.flatMap(BookFormat.init(rawValue:)))) }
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
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(title)
        .toolbar { filterMenu }
        .overlay {
            if months.isEmpty {
                EmptyState(systemImage: "bookmark", title: "Aucune envie", message: "Aucun livre ne correspond à ces filtres.")
            }
        }
    }

    /// One cover, as the library's mosaic draws it; an edition not to be
    /// had yet in black and white and dimmed, as a volume a series lacks.
    private func cell(_ entry: WishlistEntry) -> some View {
        GeometryReader { proxy in
            BookCover(book: entry.cover, width: proxy.size.width, showsFormatBadge: false, cornerRadius: 0)
                .saturation(entry.isUnavailable ? 0 : 1)
                .overlay { if entry.isUnavailable { Color.black.opacity(PosterLabel.setAsideDimming) } }
        }
        .aspectRatio(2 / 3, contentMode: .fit)
        .overlay(alignment: .bottom) {
            if case let .edition(edition) = entry, let caption = edition.mosaicCaption { MosaicFoot(text: caption) }
        }
        .clipped()
        .contentShape(.rect)
    }

    private func accessibilityLabel(of entry: WishlistEntry) -> String {
        // The grey is read out too: "Indisponible", then where it came from.
        guard case let .edition(edition) = entry else { return entry.cover.title }
        let captions = [edition.wishlistCaption, edition.isUnavailable ? edition.mosaicCaption : nil]
        return ([entry.cover.title] + captions.compactMap { $0 }).joined(separator: ", ")
    }

    /// The genre, then the way in: the formats hold the pills. Only what
    /// the list holds is offered; nothing to choose offers no menu.
    @ToolbarContentBuilder private var filterMenu: some ToolbarContent {
        if genres.count > 1 || sources.count > 1 {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    if genres.count > 1 {
                        Section("Genre") {
                            choice(String(localized: "Tous"), isOn: selectedGenre == nil) { onAction(.selectGenre(nil)) }
                            ForEach(genres, id: \.self) { genre in
                                choice(genre.label, isOn: selectedGenre == genre) { onAction(.selectGenre(genre)) }
                            }
                        }
                    }
                    if sources.count > 1 {
                        Section("Provenance") {
                            choice(String(localized: "Toutes"), isOn: selectedSource == nil) { onAction(.selectSource(nil)) }
                            ForEach(sources) { source in
                                choice(source.label, isOn: selectedSource == source) { onAction(.selectSource(source)) }
                            }
                        }
                    }
                } label: {
                    ShelfFilterLabel(symbol: "line.3.horizontal.decrease", title: filterTitle)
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
        [selectedGenre?.label, selectedSource?.label].compactMap { $0 }.joined(separator: " · ")
            .nilIfEmpty ?? String(localized: "Tout")
    }
}

/// A line at a cover's foot, in white on a blur of the cover, as the library's
/// mosaic draws its stars: the day an edition comes, "Indisponible".
private struct MosaicFoot: View {
    let text: String

    var body: some View {
        Text(text)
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
            formats: [.book, .audiobook],
            sources: Wishlist.preview.sources
        ) { _ in }
    }
    .environment(\.colorScheme, .dark)
}
