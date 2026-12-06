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

/// The wishlist's "Livres": every cover, three by row, cut by the month it
/// was added, each saying under it where it came from. The pills narrow it
/// to a genre; the toolbar's menu to a format and to a way in. A saga's own
/// page draws it bare, without either.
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

    @State private var width: CGFloat = 393

    private static let spacing: CGFloat = 13
    private let columns = Array(repeating: GridItem(.flexible(), spacing: spacing, alignment: .top), count: 3)
    private var coverWidth: CGFloat { max(60, (width - 40 - 2 * Self.spacing) / 3) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                if !genres.isEmpty {
                    FilterPills(
                        pills: genres.map { FilterPills.Pill(id: $0.rawValue, label: $0.label) },
                        selected: selectedGenre?.rawValue
                    ) { onAction(.selectGenre($0.flatMap(BookGenre.init(rawValue:)))) }
                    .padding(.bottom, 6)
                }
                ForEach(months) { month in
                    Text(month.title)
                        .font(.title3.weight(.bold))
                        .padding(.horizontal, 20)
                        .padding(.top, 18)
                        .padding(.bottom, 12)
                        .accessibilityAddTraits(.isHeader)
                    LazyVGrid(columns: columns, spacing: 16) {
                        ForEach(month.entries) { entry in
                            Button { onAction(.open(entry)) } label: {
                                PosterCover(book: entry.cover, caption: entry.originCaption, width: coverWidth)
                                    .contentShape(.rect)
                            }
                            .buttonStyle(.plain)
                            .accessibilityElement(children: .ignore)
                            .accessibilityLabel(Text("\(entry.cover.title), \(entry.originCaption)"))
                            .accessibilityAddTraits(.isButton)
                            .accessibilityIdentifier("wishlist-book")
                            .wishContextMenu(entry.cover) { onAction(.drop(entry)) }
                            .transition(.opacity)
                        }
                    }
                    .padding(.horizontal, 20)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 4)
            .padding(.bottom, 32)
            .animation(.smooth, value: months)
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { filterMenu }
        .overlay {
            if months.isEmpty {
                EmptyState(systemImage: "bookmark", title: "Aucune envie", message: "Aucun livre ne correspond à ces filtres.")
            }
        }
    }

    /// The format, then the way in: the genres hold the pills. Only what
    /// the list holds is offered; nothing to choose offers no menu.
    @ToolbarContentBuilder private var filterMenu: some ToolbarContent {
        if formats.count > 1 || sources.count > 1 {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    if formats.count > 1 {
                        Section("Format") {
                            choice(String(localized: "Tout"), isOn: selectedFormat == nil) { onAction(.selectFormat(nil)) }
                            ForEach(formats, id: \.self) { format in
                                choice(format.shelfLabel, isOn: selectedFormat == format) { onAction(.selectFormat(format)) }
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
        [selectedFormat?.shelfLabel, selectedSource?.label].compactMap { $0 }.joined(separator: " · ")
            .nilIfEmpty ?? String(localized: "Tout")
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
