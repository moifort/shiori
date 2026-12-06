import Foundation
import Testing
@testable import Shiori

/// An edition awaited from a page on no shelf is filed where a wish from that
/// page is: Découvrir's with the discoveries, an award's with the prizes.
struct AwaitedOriginTests {
    private func edition(origin: Wish.Origin?, bookId: String? = nil) -> AwaitedEdition {
        var edition = AwaitedEdition(
            id: "id", format: .audiobook, state: .unannounced, title: "Klara and the Sun",
            originalTitle: "Klara and the Sun", originalLanguage: .en, authors: ["Kazuo Ishiguro"],
            date: nil, coverURL: nil, storeURL: nil, awaitedAt: nil, bookId: bookId, ownerId: "me"
        )
        edition.origin = origin
        return edition
    }

    @Test func anEditionIsFiledUnderTheOriginTheServerKept() {
        #expect(edition(origin: .discovery).source == .discovery)
        #expect(edition(origin: .award).source == .award)
        #expect(edition(origin: .author).source == .author)
        #expect(edition(origin: .scan).source == .scan)
    }

    @Test func anEditionAwaitedBeforeOriginsWereKeptStaysWhereItWas() {
        #expect(edition(origin: nil).source == .scan)
        #expect(edition(origin: nil, bookId: "book").source == .library)
    }

    @Test func aDiscoveryAwaitedLandsInTheDiscoveriesRail() {
        let wishlist = Wishlist(wishes: [], awaited: [edition(origin: .discovery)])

        #expect(wishlist.narrowed(source: .discovery).awaited.count == 1)
        #expect(wishlist.narrowed(source: .scan).awaited.isEmpty)
    }
}
