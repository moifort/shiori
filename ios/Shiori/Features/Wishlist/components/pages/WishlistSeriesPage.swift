import SwiftUI

/// Everything the wishlist's "Séries" page can ask for.
enum WishlistSeriesAction {
    case open(WishlistSeries)
    case selectGenre(BookGenre?)
    case selectFormat(BookFormat?)
}

/// The wishlist's "Séries": a card per saga, two by row, as a friend's
/// "Séries" draws them, saying how many of its books are wished for. The
/// pills narrow it to a genre, the toolbar's menu to a format.
struct WishlistSeriesPage: View {
    let series: [WishlistSeries]
    var genres: [BookGenre] = []
    var selectedGenre: BookGenre?
    var formats: [BookFormat] = []
    var selectedFormat: BookFormat?
    let onAction: (WishlistSeriesAction) -> Void

    private let columns = [GridItem(.flexible(), spacing: 13), GridItem(.flexible(), spacing: 13)]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if !genres.isEmpty {
                    FilterPills(
                        pills: genres.map { FilterPills.Pill(id: $0.rawValue, label: $0.label) },
                        selected: selectedGenre?.rawValue
                    ) { onAction(.selectGenre($0.flatMap(BookGenre.init(rawValue:)))) }
                }
                LazyVGrid(columns: columns, spacing: 13) {
                    ForEach(series) { saga in
                        SeriesShowCard(series: saga.progress, isCompact: true, note: saga.countLine) {
                            onAction(.open(saga))
                        }
                        .frame(height: 128)
                        .accessibilityIdentifier("wishlist-series-card")
                        .transition(.homeCard)
                    }
                }
                .padding(.horizontal, 20)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 4)
            .padding(.bottom, 32)
            .animation(.smooth, value: series)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Séries")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { formatMenu }
        .overlay {
            if series.isEmpty {
                EmptyState(systemImage: "square.stack", title: "Aucune série", message: "Aucune série ne correspond à ces filtres.")
            }
        }
    }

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
            }
        }
    }
}

#Preview {
    NavigationStack {
        WishlistSeriesPage(series: Wishlist.preview.series, genres: Wishlist.preview.genres, formats: [.book, .audiobook]) { _ in }
    }
    .environment(\.colorScheme, .dark)
}
