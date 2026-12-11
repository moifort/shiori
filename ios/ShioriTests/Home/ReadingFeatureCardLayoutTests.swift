import SwiftUI
import Testing
@testable import Shiori

/// The "En cours" row hands each card a slot of the row's width: a card
/// wider than its slot draws over its neighbour, the row's clipping being
/// off so the next card shows past the edge.
@MainActor
struct ReadingFeatureCardLayoutTests {
    /// The slot a card gets on a phone this wide: the row less its 16-point
    /// margins and the 32 points the next card shows past the edge.
    private static func slot(onPhone width: CGFloat) -> CGFloat { width - 32 - 32 }

    private func width(of card: ReadingFeatureCard, in slot: CGFloat, size: DynamicTypeSize = .large) -> CGFloat {
        let host = UIHostingController(
            rootView: card
                .environment(\.dynamicTypeSize, size)
                .environment(\.locale, Locale(identifier: "en"))
        )
        return host.sizeThatFits(in: CGSize(width: slot, height: .greatestFiniteMagnitude)).width
    }

    private func card(_ book: Book, series: Bool) -> ReadingFeatureCard {
        ReadingFeatureCard(
            book: book,
            caption: "since 2d",
            onOpen: {}, onFinish: {},
            onOpenSeries: series ? {} : nil
        )
    }

    /// A Serbian edition imported with no cover, in a series, read on paper.
    private static let coverless = Book(
        id: "1", title: "Gospodar prstenova: Družina prstena", authors: ["Džon Ronald Ruel Tolkin"],
        pageCount: 512,
        series: SeriesMembership(id: "s", name: "Gospodar prstenova", volume: 1, kind: .main),
        coverURL: nil, status: .reading
    )

    /// An iPhone SE and an iPhone 12, where an English reader's card first
    /// spilled over the next one, at the default and two larger text sizes.
    @Test(arguments: [375, 390] as [CGFloat], [DynamicTypeSize.large, .xLarge, .xxxLarge])
    func aCardStaysInsideItsSlot(phoneWidth: CGFloat, size: DynamicTypeSize) {
        let slot = Self.slot(onPhone: phoneWidth)
        #expect(width(of: card(Self.coverless, series: true), in: slot, size: size) <= slot)
        #expect(width(of: card(Self.coverless, series: false), in: slot, size: size) <= slot)
    }

    /// The column the card leaves its text: the slot less the cover, the
    /// gap beside it and the trailing margin.
    private static func column(onPhone width: CGFloat) -> CGFloat {
        slot(onPhone: width) - ReadingFeatureCard.coverWidth - 14 - 14
    }

    private func idealWidth(of view: some View, size: DynamicTypeSize, language: String) -> CGFloat {
        UIHostingController(
            rootView: view
                .fixedSize()
                .environment(\.dynamicTypeSize, size)
                .environment(\.locale, Locale(identifier: language))
        )
        .sizeThatFits(in: CGSize(width: CGFloat.greatestFiniteMagnitude, height: .greatestFiniteMagnitude))
        .width
    }

    /// The figures under the title were cut in the room the tags left
    /// (« 17 PAG », an audiobook in English already at the default size):
    /// the card's last resort, the figures on their line and the tags under
    /// them, and the page or the time left without its bar, fit the column
    /// at every size.
    @Test(arguments: [375, 390] as [CGFloat], [DynamicTypeSize.large, .xLarge, .xxLarge, .xxxLarge])
    func theFiguresAreNeverCut(phoneWidth: CGFloat, size: DynamicTypeSize) {
        let column = Self.column(onPhone: phoneWidth)
        for (language, caption) in [("fr", "depuis 17j"), ("en", "since 17d")] {
            for figures in ["\(caption) · 512 pages", "\(caption) · 21 h 50 min"] {
                let line = Text(figures).font(.caption)
                #expect(idealWidth(of: line, size: size, language: language) <= column, "\(figures) at \(size)")
            }
            let tags = HStack(spacing: 6) { CoverTags(language: .en, isAudio: true); DownloadedTag() }
            #expect(idealWidth(of: tags, size: size, language: language) <= column, "tags at \(size)")
            for progress in ["page 1 247 · 100%", "11h47 restantes", "11h47 remaining"] {
                let line = Text(verbatim: progress).font(.caption.weight(.semibold)).monospacedDigit()
                #expect(idealWidth(of: line, size: size, language: language) <= column, "\(progress) at \(size)")
            }
        }
    }
}
