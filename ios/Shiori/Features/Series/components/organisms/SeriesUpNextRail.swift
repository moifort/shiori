import SwiftUI

/// "Séries à continuer": the next volume of each saga in progress, held or not, as the
/// series screen and the pile both draw it. A cover opens its volume.
struct SeriesUpNextRail: View {
    let upNext: [(series: FollowedSeries, volume: FollowedSeries.NextVolume)]
    /// The header's chevron, where a page lists these sagas: the pile's "Séries".
    var onOpenAll: (() -> Void)? = nil
    let onOpen: (FollowedSeries.UpNextTarget) -> Void

    init(
        upNext: [(series: FollowedSeries, volume: FollowedSeries.NextVolume)],
        onOpenAll: (() -> Void)? = nil,
        onOpen: @escaping (FollowedSeries.UpNextTarget) -> Void
    ) {
        self.upNext = upNext
        self.onOpenAll = onOpenAll
        self.onOpen = onOpen
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            RowHeader(title: "Séries à continuer", style: .inline, action: onOpenAll).padding(.horizontal, 20)
            PosterRow(items: upNext.map(item)) { _ in }
                .contentMargins(.horizontal, 20, for: .scrollContent)
        }
        .accessibilityIdentifier("series-up-next")
    }

    private func item(_ entry: (series: FollowedSeries, volume: FollowedSeries.NextVolume)) -> PosterRow.Item {
        let open = { onOpen(entry.series.target(of: entry.volume)) }
        switch entry.volume {
        case let .owned(book):
            let caption = book.series?.volume.map { String(localized: "Tome \($0)") } ?? book.title
            return PosterRow.Item(
                book: book,
                label: PosterLabel(caption: caption, marksReading: book.status == .reading),
                open: open
            )
        case let .missing(number, title, _, coverURL):
            let book = Book(
                id: "next-\(entry.series.id)",
                title: title,
                authors: entry.series.author.map { [$0] } ?? [],
                format: entry.series.isAudio ? .audiobook : .book,
                language: entry.series.language,
                coverURL: coverURL,
                status: .toRead
            )
            return PosterRow.Item(
                book: book,
                caption: number.map { String(localized: "Tome \($0)") } ?? title,
                open: open
            )
        }
    }
}

#if DEBUG
#Preview("Séries à continuer") {
    ScrollView {
        SeriesUpNextRail(upNext: SeriesFixtures.followed.upNext) { _ in }
    }
    .preferredColorScheme(.dark)
}
#endif
