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
        seenAt: Date? = nil,
        availableSince: Date? = nil
    ) -> AwaitedEdition {
        var edition = AwaitedEdition(
            id: id, format: .audiobook, state: state, title: id, originalTitle: id,
            originalLanguage: .en, authors: ["Author"], date: date, coverURL: nil,
            storeURL: nil, awaitedAt: awaitedAt, bookId: bookId, ownerId: "me"
        )
        edition.recommendedBy = recommendedBy
        edition.seenAt = seenAt
        edition.availableSince = availableSince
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
        var fantasy = out
        fantasy.release.genre = .fantasy
        #expect(WishlistEntry.edition(fantasy).foot(in: .source(.library)) == WishlistFoot(text: BookGenre.fantasy.shortLabel))
        // No genre kept: the day it was awaited, never an empty foot.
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

    @Test func theLibraryDiscoveriesScansAndGoodreadsSayTheGenre() {
        for source in [WishlistSource.library, .discovery, .scan, .goodreads] {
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

    // MARK: - A cover's foot in the "Livres" mosaic

    @Test func theMosaicSaysWhatTheRailOfItsWayInSays() {
        #expect(wish(.friend, label: "Léa Martin").mosaicFoot == WishlistFoot(text: "Léa"))
        #expect(wish(.award, label: "Hugo 2027").mosaicFoot == WishlistFoot(text: "Hugo 2027"))
        #expect(wish(.award, label: LiteraryAward.hugo.name).mosaicFoot == WishlistFoot(text: "Hugo"))
        #expect(wish(.author).mosaicFoot == WishlistFoot(text: "F. Herbert"))
        for origin in [Wish.Origin.discovery, .scan, .goodreads] {
            #expect(wish(origin, genre: .scienceFiction).mosaicFoot == WishlistFoot(text: BookGenre.scienceFiction.shortLabel))
        }
        var mine = edition("mine", state: .unannounced)
        mine.release.genre = .fantasy
        #expect(WishlistEntry.edition(mine).mosaicFoot == WishlistFoot(text: BookGenre.fantasy.shortLabel))
        let friend = edition("friend", state: .unannounced, recommendedBy: "Léa Martin")
        #expect(WishlistEntry.edition(friend).mosaicFoot == WishlistFoot(text: "Léa"))
    }

    @Test func theMosaicSaysAnAnnouncedEditionsDayAfterTheCalendar() {
        let dated = WishlistEntry.edition(edition("dated", state: .announced, date: "2099-02-12"))
        #expect(dated.mosaicFoot == WishlistFoot(text: ReleaseDateText.short("2099-02-12"), isReleaseDay: true))
    }

    @Test func theMosaicNeverLeavesAFootEmpty() {
        let day = Date(timeIntervalSince1970: 1_000).formatted(.dateTime.day().month(.abbreviated))
        #expect(wish(.discovery).mosaicFoot.text == day)
        #expect(wish(.friend).mosaicFoot.text == day)
        // An edition awaited from an award: the server keeps no prize name.
        var awarded = edition("awarded", state: .unannounced)
        awarded.origin = .award
        #expect(WishlistEntry.edition(awarded).mosaicFoot.text == day)
        var byAuthor = edition("author", state: .unannounced)
        byAuthor.origin = .author
        #expect(WishlistEntry.edition(byAuthor).mosaicFoot.text == "Author")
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

    @Test func theAvailableFilterKeepsOnlyWhatCanBeHadNow() {
        let list = Wishlist(awaited: [
            edition("none", state: .unannounced),
            edition("dated", state: .announced, date: "2099-02-12"),
            edition("out", state: .available),
        ])
        #expect(list.narrowed(available: true).awaited.map(\.id) == ["out"])
        #expect(list.narrowed(available: true).entries.allSatisfy { $0.isAvailable })
        #expect(list.narrowed(available: false) == list)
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
        #expect(WishlistSource.award.caption(award: "Prix Hugo") == "Prix Hugo")
    }

    @Test func anEditionStaysAtTheDayItWasAwaited() {
        let seen = Date(timeIntervalSince1970: 5_000)
        #expect(edition("seen", state: .announced, seenAt: seen).addedAt == Date(timeIntervalSince1970: 1_000))
        #expect(edition("never", state: .unannounced).addedAt == Date(timeIntervalSince1970: 1_000))
    }

    @Test func anEditionOutLeavesRecentlyAddedForRecentlyAvailable() {
        let now = Date(timeIntervalSince1970: 10_000)
        let list = Wishlist(awaited: [
            edition("waiting", state: .unannounced, awaitedAt: now),
            edition("out", state: .available, awaitedAt: now, availableSince: now),
        ])
        #expect(list.recentlyAdded(now: now).map(\.id) == ["edition-waiting"])
        #expect(list.recentlyAvailable.map(\.id) == ["out"])
    }

    @Test func recentlyAvailableListsTheLastHadFirstAndKeepsTen() {
        let editions = (0..<12).map {
            edition("out-\($0)", state: .available, availableSince: Date(timeIntervalSince1970: Double($0) * 1_000))
        }
        let list = Wishlist(awaited: editions + [edition("coming", state: .announced, date: "2099-01-01")])
        #expect(list.recentlyAvailable.map(\.id) == (2..<12).reversed().map { "out-\($0)" })
    }

    @Test func recentlyAvailableSaysHowLongAgo() {
        let now = Date(timeIntervalSince1970: 1_000_000)
        let today = WishlistEntry.edition(edition("today", state: .available, availableSince: now))
        let days = WishlistEntry.edition(edition("days", state: .available, availableSince: now.addingTimeInterval(-4 * 86_400)))
        #expect(today.foot(in: .available, now: now).text == String(localized: "Aujourd'hui"))
        #expect(days.foot(in: .available, now: now).text == String(localized: "Il y a \(4)j"))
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
