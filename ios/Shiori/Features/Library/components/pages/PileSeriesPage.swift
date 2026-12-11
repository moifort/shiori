import SwiftUI

/// Everything the pile's "Séries" can ask for.
enum PileSeriesAction {
    case open(FollowedSeries)
    case selectGenre(BookGenre?)
    case selectFormat(BookFormat?)
    case refresh
}

/// The pile's "Séries": the sagas to continue, a card each, two by row, as
/// the wish list's "Séries" draws them, saying the volume to read next. The
/// pills narrow it to a genre, the toolbar's menu to a format.
struct PileSeriesPage: View {
    let series: [FollowedSeries]
    var genres: [BookGenre] = []
    var selectedGenre: BookGenre?
    var formats: [BookFormat] = []
    var selectedFormat: BookFormat?
    var isLoading = false
    let onAction: (PileSeriesAction) -> Void

    private let columns = [GridItem(.flexible(), spacing: 13), GridItem(.flexible(), spacing: 13)]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if genres.count > 1 {
                    FilterPills(
                        pills: genres.map { FilterPills.Pill(id: $0.rawValue, label: $0.label) },
                        selected: selectedGenre?.rawValue
                    ) { onAction(.selectGenre($0.flatMap(BookGenre.init(rawValue:)))) }
                }
                LazyVGrid(columns: columns, spacing: 13) {
                    ForEach(series) { saga in
                        SeriesShowCard(series: saga.progress, tag: saga.upNextTag, isCompact: true) {
                            onAction(.open(saga))
                        }
                        .frame(height: 128)
                        .accessibilityIdentifier("pile-series-card")
                        .transition(.homeCard)
                    }
                }
                .padding(.horizontal, 20)
            }
            .padding(.top, 4)
            .padding(.bottom, 32)
            .animation(.smooth, value: series.map(\.seriesId))
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Séries")
        .toolbar { formatMenu }
        .refreshable(until: isLoading) { onAction(.refresh) }
        .overlay {
            if series.isEmpty {
                if isLoading {
                    ProgressView()
                } else {
                    EmptyState(systemImage: "square.stack", title: "Aucune série", message: "Aucune série à continuer ne correspond à ces filtres.")
                }
            }
        }
    }

    /// The formats, as the wish list's "Séries" offers them: only with two to choose from.
    @ToolbarContentBuilder private var formatMenu: some ToolbarContent {
        if formats.count > 1 {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    choice(String(localized: "Tout"), isOn: selectedFormat == nil) { onAction(.selectFormat(nil)) }
                    ForEach(formats, id: \.self) { format in
                        choice(format.shelfLabel, isOn: selectedFormat == format) { onAction(.selectFormat(format)) }
                    }
                } label: {
                    ShelfFilterLabel(
                        symbol: "line.3.horizontal.decrease",
                        title: selectedFormat?.shelfLabel ?? String(localized: "Tout")
                    )
                }
                .accessibilityIdentifier("pile-series-filter")
            }
        }
    }

    private func choice(_ title: String, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            if isOn { Label(title, systemImage: "checkmark") } else { Text(title) }
        }
    }
}

#if DEBUG
#Preview {
    NavigationStack {
        PileSeriesPage(series: SeriesFixtures.followed.upNext.map(\.series)) { _ in }
    }
    .environment(\.colorScheme, .dark)
}
#endif
