import Foundation
import Testing
@testable import Shiori

/// How the wishlist files and labels an edition awaited: by the page it was
/// awaited from, under its day, greyed when it cannot be had yet.
struct WishlistShelvesTests {
    private func edition(
        _ id: String,
        state: AwaitedState,
        date: String? = nil,
        bookId: String? = "book",
        awaitedAt: Date? = Date(timeIntervalSince1970: 1_000),
        recommendedBy: String? = nil,
        seenAt: Date? = nil
    ) -> AwaitedEdition {
        var edition = AwaitedEdition(
            id: id, format: .audiobook, state: state, title: id, originalTitle: id,
            originalLanguage: .en, authors: ["Author"], date: date, coverURL: nil,
            storeURL: nil, awaitedAt: awaitedAt, bookId: bookId, ownerId: "me"
        )
        edition.recommendedBy = recommendedBy
        edition.seenAt = seenAt
        return edition
    }

    @Test func anEditionIsFiledUnderThePageItWasAwaitedFrom() {
        #expect(edition("own", state: .unannounced).source == .library)
        #expect(edition("friend", state: .unannounced, recommendedBy: "Sophie").source == .friend)
        #expect(edition("scan", state: .unannounced, bookId: nil).source == .scan)
    }

    @Test func aDatedEditionStaysBrightUnderItsDay() {
        let dated = edition("dated", state: .announced, date: "2099-02-12")
        #expect(!dated.isUnavailable)
        #expect(dated.wishlistCaption == ReleaseDateText.short("2099-02-12"))
    }

    @Test func anEditionWithNoDayIsUnavailable() {
        let unannounced = edition("none", state: .unannounced)
        #expect(unannounced.isUnavailable)
        #expect(unannounced.wishlistCaption == String(localized: "Indisponible"))
        #expect(edition("undated", state: .announced).isUnavailable)
    }

    @Test func anEditionOutIsAWishLikeAnyOther() {
        let out = edition("out", state: .available, date: "2026-12-04")
        #expect(!out.isUnavailable)
        #expect(out.wishlistCaption == nil)
        let fromFriend = edition("friend", state: .available, date: "2026-12-04", recommendedBy: "Marie Curie")
        #expect(WishlistEntry.edition(fromFriend).foot(in: .source(.friend)) == WishlistFoot(text: "Marie"))
        let awaitedAt = Date(timeIntervalSince1970: 1_000)
        #expect(
            WishlistEntry.edition(out).foot(in: .source(.library))
                == WishlistFoot(text: awaitedAt.formatted(.dateTime.day().month(.abbreviated)))
        )
    }

    // MARK: - A cover's foot, rail by rail

    private func wish(
        _ origin: Wish.Origin, label: String? = nil, genre: BookGenre? = nil, wishedAt: Date = Date(timeIntervalSince1970: 1_000)
    ) -> WishlistEntry {
        .wish(Wish(
            id: "w", title: "Dune", authors: ["Frank Herbert"], format: .book, language: nil,
            seriesName: nil, volume: nil, coverURL: nil, isbn13: nil, genre: genre, origin: origin,
            originLabel: label, friendId: nil, wishedAt: wishedAt
        ))
    }

    @Test func recentlyAddedSaysHowLongAgo() {
        let now = Date(timeIntervalSince1970: 1_000_000)
        let sixDaysAgo = now.addingTimeInterval(-6 * 86_400)
        #expect(wish(.discovery, wishedAt: sixDaysAgo).foot(in: .recent, now: now).text == String(localized: "Il y a \(6)j"))
        #expect(wish(.discovery, wishedAt: now).foot(in: .recent, now: now).text == String(localized: "Ajouté"))
    }

    @Test func aFriendsRailSaysTheFirstNameAlone() {
        #expect(wish(.friend, label: "Marie-Christine Dupont").foot(in: .source(.friend)).text == "Marie-Christine")
    }

    @Test func anAwardsRailSaysTheAward() {
        #expect(wish(.award, label: "Hugo 2022").foot(in: .source(.award)).text == "Hugo 2022")
        // Wished before the year was kept: the award's name, short.
        #expect(wish(.award, label: LiteraryAward.hugo.name).foot(in: .source(.award)).text == "Hugo")
    }

    @Test func anAuthorsRailSaysTheInitialAndSurname() {
        #expect(wish(.author).foot(in: .source(.author)).text == "F. Herbert")
    }

    @Test func discoveriesScansAndGoodreadsSayTheGenre() {
        for source in [WishlistSource.discovery, .scan, .goodreads] {
            #expect(wish(.scan, genre: .scienceFiction).foot(in: .source(source)).text == String(localized: "SF"))
        }
        let day = Date(timeIntervalSince1970: 1_000).formatted(.dateTime.day().month(.abbreviated))
        #expect(wish(.scan).foot(in: .source(.scan)).text == day)
    }

    @Test func anAnnouncedEditionSaysItsReleaseDayInEveryRail() {
        let dated = WishlistEntry.edition(edition("dated", state: .announced, date: "2099-02-12", recommendedBy: "Léa"))
        let release = WishlistFoot(text: ReleaseDateText.short("2099-02-12"), isReleaseDay: true)
        #expect(dated.foot(in: .recent) == release)
        #expect(dated.foot(in: .source(.friend)) == release)
    }

    @Test func anEditionNotToBeHadSaysWhatItsRailSays() {
        let greyed = WishlistEntry.edition(edition("none", state: .unannounced, recommendedBy: "Léa Martin"))
        #expect(greyed.foot(in: .source(.friend)) == WishlistFoot(text: "Léa"))
        #expect(greyed.foot(in: .source(.friend)).text != String(localized: "Indisponible"))
    }

    @Test func theMosaicSaysWhereAnEditionNotToBeHadCameFrom() {
        #expect(edition("mine", state: .unannounced).mosaicCaption == String(localized: "Bibliothèque"))
        #expect(edition("scan", state: .unannounced, bookId: nil).mosaicCaption == String(localized: "Scanné"))
        #expect(edition("friend", state: .unannounced, recommendedBy: "Léa Martin").mosaicCaption == String(localized: "Par \("Léa")"))
        #expect(edition("dated", state: .announced, date: "2099-02-12").mosaicCaption == ReleaseDateText.short("2099-02-12"))
        #expect(edition("out", state: .available, date: "2026-12-04").mosaicCaption == String(localized: "Bibliothèque"))
    }

    @Test func everyCoverOfTheMosaicSaysWhereItCameFrom() {
        let wish = Wish(
            id: "w", title: "Dune", authors: ["Frank Herbert"], format: .book, language: nil,
            seriesName: nil, volume: nil, coverURL: nil, isbn13: nil, origin: .discovery,
            originLabel: nil, friendId: nil, wishedAt: Date(timeIntervalSince1970: 1_000)
        )
        #expect(WishlistEntry.wish(wish).mosaicCaption == String(localized: "Découverte"))
        let friendOut = edition("friend", state: .available, recommendedBy: "Léa Martin")
        #expect(WishlistEntry.edition(friendOut).mosaicCaption == String(localized: "Par \("Léa")"))
    }

    @Test func aRailHoldsEverythingWhatCanBeHadFirst() {
        func at(_ seconds: TimeInterval) -> Date { Date(timeIntervalSince1970: seconds) }
        let wish = Wish(
            id: "wish", title: "Dune", authors: ["Frank Herbert"], format: .book, language: nil,
            seriesName: nil, volume: nil, coverURL: nil, isbn13: nil, origin: .friend,
            originLabel: "Léa Martin", friendId: nil, wishedAt: at(1_000)
        )
        let list = Wishlist(wishes: [wish], awaited: [
            edition("none-new", state: .unannounced, awaitedAt: at(5_000), recommendedBy: "Léa"),
            edition("dated", state: .announced, date: "2099-02-12", awaitedAt: at(4_000), recommendedBy: "Léa"),
            edition("out", state: .available, awaitedAt: at(3_000), recommendedBy: "Léa"),
            edition("none-old", state: .unannounced, awaitedAt: at(2_000), recommendedBy: "Léa"),
        ])
        let rail = list.narrowed(source: .friend).entries.availableFirst.map(\.id)
        #expect(rail == ["edition-out", "wish-wish", "edition-dated", "edition-none-new", "edition-none-old"])
        // "Livres", opened from that rail, keeps the same order within a month.
        #expect(list.narrowed(source: .friend).months().flatMap { $0.entries.map(\.id) } == rail)
    }

    @Test func aWayInWithNothingToBeHadYetStillHasItsBooks() {
        let list = Wishlist(awaited: [
            edition("scan-a", state: .unannounced, bookId: nil),
            edition("scan-b", state: .unannounced, bookId: nil),
        ])
        #expect(list.sources == [.scan])
        #expect(list.narrowed(source: .scan).entries.availableFirst.count == 2)
    }

    @Test func theUnavailableFilterKeepsOnlyWhatCannotBeHad() {
        let list = Wishlist(awaited: [
            edition("none", state: .unannounced),
            edition("dated", state: .announced, date: "2099-02-12"),
            edition("out", state: .available),
        ])
        #expect(list.narrowed(unavailable: true).awaited.map(\.id) == ["none"])
        #expect(list.narrowed(unavailable: false) == list)
    }

    @Test func everySourceIsWordedForOneBook() {
        let words: [WishlistSource: String] = [
            .library: String(localized: "Bibliothèque"),
            .friend: String(localized: "Un ami"),
            .discovery: String(localized: "Découverte"),
            .award: String(localized: "Primé"),
            .author: String(localized: "Auteur"),
            .scan: String(localized: "Scanné"),
            .goodreads: "Goodreads",
        ]
        for source in WishlistSource.allCases { #expect(source.caption() == words[source]) }
        #expect(WishlistSource.friend.caption(friend: "Léa Martin") == String(localized: "Par \("Léa")"))
        #expect(WishlistSource.award.caption(award: "Prix Hugo") == "Prix Hugo")
        #expect(WishlistSource.author.caption(authors: ["Brandon Sanderson"]) == "Sanderson")
    }

    @Test func anEditionAwaitedFromDiscoverSaysSoAtItsFoot() {
        var discovered = edition("discovered", state: .unannounced)
        discovered.origin = .discovery
        #expect(discovered.mosaicCaption == String(localized: "Découverte"))
        var awarded = edition("awarded", state: .unannounced)
        awarded.origin = .award
        #expect(awarded.mosaicCaption == String(localized: "Primé"))
        var byAuthor = edition("author", state: .unannounced)
        byAuthor.origin = .author
        #expect(byAuthor.mosaicCaption == "Author")
    }

    @Test func anEditionComesBackUpWhenTheWatchSeesItAgain() {
        let seen = Date(timeIntervalSince1970: 5_000)
        #expect(edition("seen", state: .available, seenAt: seen).addedAt == seen)
        #expect(edition("older", state: .available, seenAt: Date(timeIntervalSince1970: 10)).addedAt == Date(timeIntervalSince1970: 1_000))
        #expect(edition("never", state: .unannounced).addedAt == Date(timeIntervalSince1970: 1_000))
    }

    @Test func aWayInNarrowsTheEditionsToo() {
        let list = Wishlist(awaited: [
            edition("own", state: .unannounced),
            edition("friend", state: .unannounced, recommendedBy: "Sophie"),
        ])
        #expect(list.narrowed(source: .friend).awaited.map(\.id) == ["friend"])
        #expect(list.sources == [.library, .friend])
    }
}
