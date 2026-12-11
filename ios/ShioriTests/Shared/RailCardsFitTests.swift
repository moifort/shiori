import SwiftUI
import Testing
@testable import Shiori

/// A rail hands each card a slot of its width and does not clip it: a card
/// wider than its slot draws over its neighbour. Every rail card with buttons
/// keeps inside its slot on the narrow iPhones, in English, at the default
/// and larger text sizes.
@MainActor
struct RailCardsFitTests {
    nonisolated static let phones: [CGFloat] = [375, 390]
    nonisolated static let sizes: [DynamicTypeSize] = [.large, .xLarge, .xxxLarge]

    /// A rail's card among several: the phone less the rail's 20-point
    /// content margins, less the 50 points the next card shows past the edge.
    private static func railSlot(onPhone width: CGFloat) -> CGFloat {
        SeriesReleaseCard.railWidth(width - 40, count: 2)
    }

    private func width(of view: some View, in slot: CGFloat, size: DynamicTypeSize) -> CGFloat {
        let host = UIHostingController(
            rootView: view
                .environment(\.dynamicTypeSize, size)
                .environment(\.locale, Locale(identifier: "en"))
        )
        return host.sizeThatFits(in: CGSize(width: slot, height: .greatestFiniteMagnitude)).width
    }

    @Test(arguments: phones, sizes)
    func newsLargeCardsStayInsideTheirSlot(phoneWidth: CGFloat, size: DynamicTypeSize) {
        let shelves = NewsShelves(
            released: NewsFeedLayout.released(
                releases: UpcomingRelease.releasedPreviews, narrator: [.preview], format: nil
            ),
            moves: NewsFeedLayout.friendSections(events: FeedEvent.previews).flatMap(\.moves),
            upcoming: UpcomingRelease.previews,
            today: .now,
            calendar: .current
        )
        let slot = Self.railSlot(onPhone: phoneWidth)
        let items = shelves.loves + shelves.series
        #expect(!items.isEmpty)
        for item in items {
            #expect(width(of: NewsLargeCard(item: item) { _ in }, in: slot, size: size) <= slot)
        }
    }

    @Test(arguments: phones, sizes)
    func seriesReleaseCardStaysInsideItsSlot(phoneWidth: CGFloat, size: DynamicTypeSize) {
        let card = SeriesReleaseCard(
            volume: DiscoveredVolume(
                number: 12,
                title: "Sabrana dela Ive Andrića u šesnaest knjiga",
                date: Calendar.current.date(byAdding: .day, value: 10, to: .now)!
                    .formatted(.iso8601.year().month().day()),
                isbn13: "9782017227311",
                coverURL: nil
            ),
            author: "Ivo Andrić",
            isAudio: false,
            language: .ru,
            isAwaited: true
        ) {}
        let slot = Self.railSlot(onPhone: phoneWidth)
        #expect(width(of: card, in: slot, size: size) <= slot)
    }
}
