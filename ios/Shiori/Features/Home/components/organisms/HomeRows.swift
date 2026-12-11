import SwiftUI

extension AnyTransition {
    /// A card arriving in one of the home's rows, or leaving it, when a
    /// refresh lands: it grows into its place as the others make room, so the
    /// reader sees what came in.
    static var homeCard: AnyTransition {
        .scale(scale: 0.8).combined(with: .opacity)
    }
}

/// The year's reading as the App Store sets an app's figures under its name:
/// each a figure over what it counts in small capitals, parted by hairlines,
/// with nothing else drawn — no mark, no box, no chevron. The books, pages and
/// hours are this year's, the favourites and the pile the whole shelf's. The
/// whole line is the way into the statistics. Columns that fit the width are
/// spread across it; past that, the line scrolls sideways as the App Store's
/// does.
struct HomeFiguresLine: View {
    let year: Int
    let readCount: Int
    let favoriteCount: Int
    let toReadCount: Int
    let pagesRead: Int
    let hoursListened: Int
    /// Draws the pages even at zero, which the line otherwise leaves out.
    var showsPagesAtZero = false
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            FiguresLine(items: items)
                .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text("Statistiques"))
        .accessibilityIdentifier("home-figures")
    }

    private var items: [FiguresLine.Item] {
        // The year as text: a figure would be grouped, "2 026".
        var items = [
            FiguresLine.Item(value: readCount.formatted(), label: String(localized: "lus en \(String(year))")),
            FiguresLine.Item(value: favoriteCount.formatted(), label: String(localized: "favoris")),
            FiguresLine.Item(value: toReadCount.formatted(), label: String(localized: "à lire")),
        ]
        // Pages in thousands — "16k" — so the line stays short.
        if pagesRead > 0 || showsPagesAtZero {
            items.append(FiguresLine.Item(value: FiguresLine.compact(pagesRead), label: String(localized: "pages")))
        }
        if hoursListened > 0 {
            items.append(FiguresLine.Item(value: "\(hoursListened.formatted())h", label: String(localized: "écoutées")))
        }
        return items
    }
}

/// The book read now, at the head of "En cours", as the TV app leads a row with
/// the episode playing: its cover the card's whole height on the leading edge,
/// then over its own colours how long it has been open or how far the
/// recording got, and the next step on Liquid Glass.
struct ReadingLeadCard: View {
    let book: Book
    let caption: String
    let onOpen: () -> Void
    let onFinish: () -> Void
    let onRate: () -> Void

    /// The text's height, which the cover stretches to.
    @State private var textHeight: CGFloat = 0

    private static let coverWidth: CGFloat = 100

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Button(action: onOpen) {
                // Edge to edge, the card's corners rounding it.
                BookCover(
                    book: book,
                    width: Self.coverWidth,
                    showsFormatBadge: false,
                    minHeight: textHeight,
                    cornerRadius: 0
                )
                .overlay(alignment: .topTrailing) {
                    // Inside the corner: overhanging, the card clipped it.
                    if book.format == .audiobook {
                        AudiobookBadge(size: 26).padding(6)
                    }
                }
            }
            .buttonStyle(.plain)
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 8) {
                Button(action: onOpen) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(book.title)
                            .font(.headline)
                            .foregroundStyle(.white)
                            .lineLimit(2)
                        Text(subtitle)
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.75))
                            .lineLimit(1)
                        if let progress = book.listeningProgress {
                            ProgressView(value: Double(progress), total: 100)
                                .tint(.white)
                                .padding(.top, 4)
                        }
                        Text(caption)
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.75))
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("home-reading-lead")
                // Both labelled where they fit, the rating as its star alone
                // in a narrow column: a label never breaks over lines.
                ViewThatFits(in: .horizontal) {
                    actions(ratingLabelled: true)
                    actions(ratingLabelled: false)
                }
            }
            .padding(.vertical, 14)
            .padding(.trailing, 12)
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { textHeight = $0 }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        // Dark in both schemes: a card drawn over its cover.
        .environment(\.colorScheme, .dark)
        .background {
            CoverBackdrop(url: book.coverURL, ground: .clear, tint: book.coverGround)
        }
        .clipShape(.rect(cornerRadius: 18))
    }

    private func actions(ratingLabelled: Bool) -> some View {
        GlassEffectContainer(spacing: 8) {
            HStack(spacing: 8) {
                Button(action: onFinish) {
                    Label("Marquer lu", systemImage: "checkmark")
                        .labelStyle(.caption)
                        .font(.caption.weight(.semibold))
                        .lineLimit(1)
                        .fixedSize()
                }
                .buttonStyle(.actionPrimary)
                Button(action: onRate) {
                    Group {
                        if ratingLabelled {
                            Label("Noter", systemImage: "star").labelStyle(.caption)
                        } else {
                            Label("Noter", systemImage: "star").labelStyle(.iconOnly)
                        }
                    }
                    .font(.caption.weight(.semibold))
                    .lineLimit(1)
                    .fixedSize()
                }
                .buttonStyle(.actionGlass)
            }
            .controlSize(.small)
        }
        .fixedSize()
    }

    private var subtitle: String {
        guard let volume = book.series?.volume else { return book.authorLine }
        return "\(book.authorLine) · \(String(localized: "Tome \(volume)"))"
    }
}

/// A row of covers that scrolls sideways as the TV app's shelves do: larger,
/// with nothing under them, a short line set inside each cover's foot, where
/// the cover melts into a blur that keeps it readable on any cover.
struct PosterRow: View {
    struct Item: Identifiable {
        let book: Book
        let label: PosterLabel
        /// What a tap opens, when it is not the book itself: a release, a
        /// friend's favourite.
        var open: (() -> Void)?
        /// "Retirer" on the long press, for a cover of the wishlist:
        /// what takes it off the list, when it is not the row's own.
        var dropWished: (() -> Void)?
        var id: String { book.id }
        var caption: String { label.caption }

        /// `greyed` draws it in black and white and dimmed, as a volume a
        /// series still lacks: on the wishlist, an edition not to be had yet.
        /// `spokenState` is read out after the line.
        init(
            book: Book,
            caption: String,
            greyed: Bool = false,
            spokenState: String? = nil,
            open: (() -> Void)? = nil,
            dropWished: (() -> Void)? = nil
        ) {
            self.book = book
            var label = greyed
                ? PosterLabel(caption: caption, dimming: PosterLabel.setAsideDimming, isGreyed: true)
                : PosterLabel(caption: caption)
            label.spokenState = spokenState
            self.label = label
            self.open = open
            self.dropWished = dropWished
        }

        init(book: Book, label: PosterLabel, open: (() -> Void)? = nil) {
            self.book = book
            self.label = label
            self.open = open
        }
    }

    let items: [Item]
    var coverWidth: CGFloat = 102
    /// Two rows that scroll together, as an author's books: only when the
    /// row holds enough to fill both.
    var rows = 1
    let onOpen: (Book) -> Void
    /// The long press on a cover; nil leaves the covers without one.
    var onMenu: ((Book, BookQuickAction) -> Void)?
    /// The long press on a cover of the wishlist: "Retirer" alone.
    var onDropWished: ((Book) -> Void)?

    var body: some View {
        ScrollView(.horizontal) {
            Group {
                if rows > 1 {
                    LazyHGrid(
                        rows: Array(repeating: GridItem(.fixed(coverWidth * 1.5), spacing: 13), count: rows),
                        spacing: 13
                    ) { posters }
                } else {
                    LazyHStack(alignment: .top, spacing: 13) { posters }
                }
            }
            .scrollTargetLayout()
        }
        .scrollIndicators(.hidden)
        .scrollTargetBehavior(.viewAligned)
        .scrollClipDisabled()
    }

    private var posters: some View {
        ForEach(items) { item in
            Button { item.open?() ?? onOpen(item.book) } label: {
                PosterCover(book: item.book, label: item.label, width: coverWidth)
                    .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text([item.book.title, item.label.spokenState, item.caption, item.label.cornerTag].compactMap { $0 }.joined(separator: ", ")))
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("book-tile")
            .bookContextMenu(item.book, onAction: onMenu.map { menu in { menu(item.book, $0) } })
            .wishContextMenu(item.book, onDrop: item.dropWished ?? onDropWished.map { drop in { drop(item.book) } })
            .transition(.homeCard)
        }
    }
}

/// A row of covers that scrolls sideways, each with its title and a line in
/// the colour of what it says — how long open, when added, out or to come.
struct CoverRow: View {
    struct Item: Identifiable {
        let book: Book
        let caption: String
        var captionTint: Color?
        var id: String { book.id }
    }

    let items: [Item]
    var coverWidth: CGFloat = 76
    let onOpen: (Book) -> Void

    var body: some View {
        ScrollView(.horizontal) {
            LazyHStack(alignment: .top, spacing: 14) {
                ForEach(items) { item in
                    Button { onOpen(item.book) } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            BookCover(book: item.book, width: coverWidth, formatBadgeSize: 18)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(item.book.title)
                                    .font(.caption.weight(.medium))
                                    .lineLimit(1)
                                Text(item.caption)
                                    .font(.caption2)
                                    .foregroundStyle(item.captionTint.map(AnyShapeStyle.init) ?? AnyShapeStyle(.secondary))
                                    .lineLimit(1)
                            }
                            .frame(width: coverWidth, alignment: .leading)
                        }
                        .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("book-tile")
                    .transition(.homeCard)
                }
            }
            .scrollTargetLayout()
        }
        .scrollIndicators(.hidden)
        .scrollTargetBehavior(.viewAligned)
        .scrollClipDisabled()
    }
}

/// A tile of "Prochaines sorties": a volume out or to come,
/// its cover small over its own colours, the date in green once out and orange
/// while announced.
struct NewsTile: View {
    let book: Book
    let caption: String
    var captionTint: Color?
    let onOpen: () -> Void

    var body: some View {
        Button(action: onOpen) {
            HStack(spacing: 10) {
                BookCover(book: book, width: 34, showsFormatBadge: false, cornerRadius: 4)
                VStack(alignment: .leading, spacing: 1) {
                    Text(book.series.flatMap { series in series.volume.map { "\(series.name) \($0)" } } ?? book.title)
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(.white)
                    Text(caption)
                        .font(.caption)
                        .foregroundStyle(captionTint.map { AnyShapeStyle($0) } ?? AnyShapeStyle(.white.opacity(0.7)))
                }
                .lineLimit(1)
                Spacer(minLength: 0)
            }
            .padding(6)
            .padding(.trailing, 4)
            // Dark in both schemes: a card drawn over its cover.
            .environment(\.colorScheme, .dark)
            .background { CoverBackdrop(url: book.coverURL, ground: .clear, tint: book.coverGround) }
            .clipShape(.rect(cornerRadius: 12))
            .contentShape(.rect(cornerRadius: 12))
        }
        .buttonStyle(.plain)
    }
}

/// A saga in progress as a card of "Séries en cours", as the TV app draws a show
/// under "Up Next": the cover of the first volume across the card, the
/// name, how far the reader is, and the news of it in a tag — a volume out, the
/// next one's date.
struct SeriesShowCard: View {
    let series: Dashboard.SeriesProgress
    /// "Tome 11 disponible", "Tome 6 · 5 nov.": the release of the saga, if
    /// any, in the same glass either way.
    var tag: String?
    /// The smaller card of a rail on two rows: the name on two lines.
    var isCompact = false
    /// A line under the name where no progress is known: the wishlist's
    /// "2 envies".
    var note: String?
    /// A saga set aside: the card greyed, to say it sleeps.
    var isSetAside = false
    /// The volume's day, `YYYY-MM-DD` or looser: a calendar leaf in the top
    /// corner, past days included, and over the name "Audio" and how long is left when it
    /// is ahead; the tag then names the volume alone.
    var releaseDate: String?
    let onOpen: () -> Void

    var body: some View {
        Button(action: onOpen) {
            VStack(alignment: .leading, spacing: 3) {
                Spacer(minLength: 0)
                // Over the name, on one line from the left: "Audio" first for
                // a saga heard, how long is left before a volume ahead — a
                // volume out says nothing of how long ago —, then a language
                // other than the phone's.
                if releaseDate != nil, !footTags.isEmpty {
                    HStack(spacing: 4) {
                        ForEach(footTags, id: \.self) { OutlinedTag(text: $0) }
                    }
                    .padding(.bottom, 3)
                }
                Text(series.name)
                    .font(isCompact ? .subheadline.weight(.semibold) : .headline)
                    .lineLimit(isCompact ? 2 : 1)
                    .multilineTextAlignment(.leading)
                // No count where it is not known: Découvrir's followed series.
                if series.totalCount > 0 {
                    progressLine
                } else if let note {
                    Text(note)
                        .font(.caption.weight(.medium))
                        .foregroundStyle(.white.opacity(0.85))
                }
            }
            .foregroundStyle(.white)
            // Lifts the white text off a pale cover, now the card is no longer
            // darkened under it.
            .shadow(color: .black.opacity(0.35), radius: 6, y: 1)
            .padding(isCompact ? 10 : 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            // At least a card's height, more with larger text.
            .frame(minHeight: isCompact ? 128 : 176)
            .background { artwork.saturation(isSetAside ? 0 : 1).opacity(isSetAside ? 0.55 : 1) }
            .overlay(alignment: .topLeading) {
                if let tag {
                    Text(tag)
                        .font(.caption2.weight(.bold))
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .foregroundStyle(.white)
                        .glassEffect(.regular, in: .capsule)
                        .padding(8)
                }
            }
            // A saga heard says so in the corner, as the posters above do,
            // and an edition in another language than the phone's beside it.
            .overlay(alignment: .topTrailing) {
                if let releaseDate {
                    ReleaseDateBadge(date: releaseDate, onGlass: true)
                        .padding(8)
                } else {
                    CoverTags(language: series.language, isAudio: series.isAudio)
                        .padding(10)
                }
            }
            .clipShape(.rect(cornerRadius: 18))
            // The thin light rim inside the edge, as the posters carry.
            .overlay {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .strokeBorder(.white.opacity(0.22), lineWidth: 1)
            }
            .contentShape(.rect(cornerRadius: 18))
            // Dark in both schemes: a card drawn over its cover.
            .environment(\.colorScheme, .dark)
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
    }

    /// The cover across the card, melting into a blur at its foot as the
    /// posters do, under a light veil where the text sits.
    private var artwork: some View {
        // Held to the card's size: filled, the cover would otherwise grow the
        // card to its own proportions.
        ZStack {
            Color(white: 0.15)
            if let url = series.coverURL {
                Color.clear.overlay {
                    CoverImage(url: url) { Color.clear } fallback: { Color.clear }
                }
                .clipped()
                footBlur(url)
            }
            // A light veil at the foot only, the blur doing the rest: white
            // text stays readable on a pale cover without dimming the card.
            LinearGradient(
                stops: (0...10).map { step in
                    let t = Double(step) / 10
                    return .init(color: .black.opacity(0.3 * t * t * (3 - 2 * t)), location: 0.4 + 0.6 * t)
                },
                startPoint: .top,
                endPoint: .bottom
            )
        }
    }

    /// The cover blurred under the name and the progress, more the lower it
    /// goes, as PosterCover melts a cover under its line: the print never
    /// fights the text.
    private func footBlur(_ url: URL) -> some View {
        Color.clear
            .overlay {
                CoverEffectImage(
                    url: url,
                    effect: .melt(
                        width: isCompact ? 200 : 180,
                        height: isCompact ? 128 : 176,
                        blur: isCompact ? 16 : 20,
                        fadeStart: 0.3,
                        fadeEnd: 0.8,
                        dimming: 0
                    )
                ) { Color.clear }
            }
            .clipped()
            .allowsHitTesting(false)
    }

    /// How far the reader is through the saga, as the TV app sets an
    /// episode's: a short white bar, then "3 sur 10 lus" beside it.
    /// The tags of a card with a release day, as the large cards of
    /// Actualité write them: "Audio", the countdown, a foreign language.
    private var footTags: [String] {
        var tags: [String] = []
        if series.isAudio { tags.append(String(localized: "Audio")) }
        if let releaseDate, let countdown = ReleaseDateText.countdown(releaseDate) { tags.append(countdown) }
        if let language = series.language, language.isForeign { tags.append(language.code) }
        return tags
    }

    private var progressLine: some View {
        HStack(spacing: isCompact ? 6 : 8) {
            ProgressBar(fraction: Double(fraction), width: isCompact ? 24 : 40)
            Text(progressText)
                .font(isCompact ? .caption2 : .caption)
                .foregroundStyle(.white.opacity(0.8))
                .lineLimit(1)
        }
    }

    private var fraction: CGFloat {
        guard series.totalCount > 0 else { return 0 }
        return CGFloat(min(series.readCount, series.totalCount)) / CGFloat(series.totalCount)
    }

    private var progressText: String {
        series.isAudio
            ? String(localized: "\(series.readCount) sur \(series.totalCount) écoutés")
            : String(localized: "\(series.readCount) sur \(series.totalCount) lus")
    }
}

#Preview("Figures") {
    VStack(spacing: 40) {
        HomeFiguresLine(year: 2026, readCount: 18, favoriteCount: 15, toReadCount: 18, pagesRead: 6320, hoursListened: 0) {}
        HomeFiguresLine(year: 2026, readCount: 18, favoriteCount: 15, toReadCount: 18, pagesRead: 6320, hoursListened: 66) {}
        HomeFiguresLine(year: 2026, readCount: 0, favoriteCount: 0, toReadCount: 1, pagesRead: 0, hoursListened: 0) {}
    }
    .padding()
}

#Preview("Lead card") {
    ReadingLeadCard(book: .preview, caption: "depuis 6j", onOpen: {}, onFinish: {}, onRate: {})
        .padding()
}

#Preview("Cover row") {
    CoverRow(items: Dashboard.preview.reading.map { .init(book: $0, caption: "depuis 3j") }) { _ in }
        .padding()
}

#Preview("Series card") {
    SeriesShowCard(series: Dashboard.preview.series[0], tag: "Tome 111 disponible") {}
        .frame(width: 180)
        .padding()
}
