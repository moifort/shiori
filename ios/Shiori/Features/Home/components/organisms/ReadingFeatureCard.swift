import SwiftUI

/// The book read now, at the head of "En cours" on a phone: its cover the
/// card's whole height on the leading edge, and beside it the text as the TV
/// app's card heads the episode playing — the saga over the title, how long it
/// has been open and how long it runs, how much is left on a small bar, then,
/// held to the card's foot, the next step on Liquid Glass and the way to its
/// saga when it has one.
struct ReadingFeatureCard: View {
    let book: Book
    /// How long it has been open.
    let caption: String
    let onOpen: () -> Void
    let onFinish: () -> Void
    /// The page sheet, in the place of "Marquer lu" on a book read on paper
    /// or a screen.
    var onProgress: () -> Void = {}
    /// Opens the book's saga. Nil for a standalone book, which draws no button.
    var onOpenSeries: (() -> Void)?
    /// The play button of an Audible audiobook, in a build with the player:
    /// it takes the place of "Marquer lu". Nil keeps the next step.
    var listening: ListeningButtonState? = nil
    var onListen: () -> Void = {}
    /// An Audible title kept on the iPhone: a download symbol tagged after
    /// "Audio".
    var isDownloaded = false

    /// The text's and the buttons' heights, which the cover stretches to.
    @State private var leadHeight: CGFloat = 0
    @State private var actionsHeight: CGFloat = 0

    private static let actionsSpacing: CGFloat = 12
    private static let verticalPadding: CGFloat = 14

    /// Its cover's width, which Actualité's large cards share.
    static let coverWidth: CGFloat = 96

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Button(action: onOpen) {
                // Edge to edge, the card's corners rounding it.
                BookCover(
                    book: book,
                    width: Self.coverWidth,
                    showsFormatBadge: false,
                    minHeight: leadHeight + Self.actionsSpacing + actionsHeight
                        + Self.verticalPadding * 2,
                    cornerRadius: 0
                )
            }
            .buttonStyle(.plain)
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 0) {
                Button(action: onOpen) {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(overline)
                            .font(.subheadline)
                            .foregroundStyle(.white.opacity(0.8))
                            .lineLimit(1)
                        Text(book.title)
                            .font(.title3.weight(.bold))
                            .lineLimit(1)
                        detailLine
                            .padding(.top, 6)
                        progressLine
                            .padding(.top, 8)
                    }
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("home-reading-lead")
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { leadHeight = $0 }
                // The buttons sit at the card's foot when the cover runs
                // taller than the text.
                Spacer(minLength: Self.actionsSpacing)
                actions
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { actionsHeight = $0 }
            }
            .padding(.vertical, Self.verticalPadding)
            .padding(.trailing, 14)
            .frame(maxHeight: .infinity, alignment: .top)
        }
        // Sized to its tallest side, so the text column can fill the cover's height.
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        // Dark in both schemes: a card drawn over its cover.
        .environment(\.colorScheme, .dark)
        .background {
            CoverBackdrop(url: book.coverURL, ground: .clear, tint: book.coverGround)
        }
        .clipShape(.rect(cornerRadius: 18))
    }

    /// Over the title: the saga, as the TV app names the show over the
    /// episode, else who wrote it.
    private var overline: String {
        guard let series = book.series else { return book.authorLine }
        guard let volume = series.volume else { return series.name }
        return "\(series.name) · \(String(localized: "Tome \(volume)"))"
    }

    /// How long it has been open and how long it runs, then outlined tags for
    /// a foreign edition and a recording, and a recording kept on the iPhone:
    /// a printed book in the phone's language needs none.
    private var detailLine: some View {
        // A tag stands a point taller than the text: the room is kept for a
        // book without one, so every card of the row stands as tall.
        ZStack(alignment: .leading) {
            CoverTags(language: nil, isAudio: true).hidden()
            // The tags keep their width and the figures used to be cut in the
            // room left ("since 17d · 512 pa…", an audiobook in English at the
            // default size already): where the line does not fit, the time
            // since it was opened goes first, then the tags drop under it.
            ViewThatFits(in: .horizontal) {
                detailRow(figures: [caption, length])
                detailRow(figures: [length ?? caption])
                VStack(alignment: .leading, spacing: 4) {
                    detailFigures([caption, length])
                    HStack(spacing: 6) { detailTags }
                }
            }
        }
    }

    private func detailRow(figures: [String?]) -> some View {
        HStack(spacing: 6) {
            detailFigures(figures)
            detailTags
        }
    }

    private func detailFigures(_ figures: [String?]) -> some View {
        Text(figures.compactMap { $0 }.joined(separator: " · "))
            .font(.caption)
            .foregroundStyle(.white.opacity(0.75))
            .lineLimit(1)
    }

    @ViewBuilder private var detailTags: some View {
        CoverTags(book: book)
        if isDownloaded {
            DownloadedTag()
        }
    }

    /// How far it got. A book with no progress yet keeps the line's room, so
    /// every card of the row stands as tall.
    @ViewBuilder private var progressLine: some View {
        if let progress = book.listeningProgress {
            ListeningProgressLine(progress: progress, durationMinutes: book.durationMinutes)
        } else if let page = book.unfinishedReadingPage {
            ReadingPageLine(page: page, pageCount: book.pageCount)
        } else {
            ListeningProgressLine(progress: 0).hidden()
        }
    }

    private var length: String? {
        if let duration = book.durationLabel { return duration }
        return book.pageCount.map { String(localized: "\($0) pages") }
    }

    /// The next step white, the saga on glass. Held to the column the card
    /// leaves them: a row wider than it pushed the card past its slot in the
    /// row, over the next one (an iPhone 12 in English, "Progress" and "See
    /// the series", or a larger text size). Where the words do not fit, the
    /// saga's button turns round, its symbol alone, as the hero's "+" does;
    /// the next step's words are cut last.
    private var actions: some View {
        ViewThatFits(in: .horizontal) {
            actionRow(seriesIsRound: false, fitsWords: true)
            actionRow(seriesIsRound: true, fitsWords: true)
            actionRow(seriesIsRound: true, fitsWords: false)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func actionRow(seriesIsRound: Bool, fitsWords: Bool) -> some View {
        GlassEffectContainer(spacing: 8) {
            HStack(spacing: 8) {
                nextStepButton(fitsWords: fitsWords)
                if let onOpenSeries {
                    if seriesIsRound {
                        Button(action: onOpenSeries) {
                            Image(systemName: "square.stack")
                                .font(.caption.weight(.semibold))
                        }
                        .buttonStyle(.actionRound())
                        .accessibilityLabel(Text("Voir la série"))
                    } else {
                        Button(action: onOpenSeries) {
                            Text("Voir la série")
                                .font(.caption.weight(.semibold))
                                .lineLimit(1)
                                .fixedSize()
                        }
                        .buttonStyle(.actionGlass)
                    }
                }
            }
            .controlSize(.small)
        }
        .fixedSize(horizontal: fitsWords, vertical: false)
    }

    /// Play, the page sheet or "Marquer lu", white. `fitsWords` keeps its
    /// words whole; off, they are cut to the room left.
    private func nextStepButton(fitsWords: Bool) -> some View {
        Button(action: listening != nil ? onListen : book.tracksPages ? onProgress : onFinish) {
            Group {
                if let listening {
                    Label {
                        Text(listening.title)
                    } icon: {
                        Image(systemName: listening.systemImage)
                    }
                } else {
                    Label(
                        book.tracksPages ? "Progression" : "Marquer lu",
                        systemImage: book.tracksPages ? "bookmark.fill" : "checkmark"
                    )
                }
            }
            .labelStyle(.caption)
            .font(.caption.weight(.semibold))
            .lineLimit(1)
            .fixedSize(horizontal: fitsWords, vertical: false)
        }
        .buttonStyle(.actionPrimary)
    }
}

#Preview {
    ReadingFeatureCard(
        book: Book(
            id: "1", title: "Endymion", authors: ["Dan Simmons"], format: .audiobook,
            durationMinutes: 1310, listeningProgress: 46,
            series: SeriesMembership(id: "h", name: "Les Cantos d'Hypérion", volume: 3, kind: .main),
            coverURL: Book.preview.coverURL, status: .reading
        ),
        caption: "depuis 2j",
        onOpen: {}, onFinish: {}, onOpenSeries: {}
    )
    .padding()
}

#Preview("Audible, under way") {
    ReadingFeatureCard(
        book: Book(
            id: "1", title: "Endymion", authors: ["Dan Simmons"], format: .audiobook,
            durationMinutes: 1310, listeningProgress: 46,
            series: SeriesMembership(id: "h", name: "Les Cantos d'Hypérion", volume: 3, kind: .main),
            coverURL: Book.preview.coverURL, status: .reading
        ),
        caption: "depuis 2j",
        onOpen: {}, onFinish: {}, onOpenSeries: {},
        listening: .resume,
        isDownloaded: true
    )
    .padding()
}
