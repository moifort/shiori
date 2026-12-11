import Foundation
import Testing
@testable import Shiori

struct NewsAgendaTests {
    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC") ?? .gmt
        calendar.locale = Locale(identifier: "fr_FR")
        return calendar
    }

    /// Tuesday 10 November 2026, noon UTC.
    private let now = Date(timeIntervalSince1970: 1_794_312_000)

    private func day(_ iso: String) -> Date {
        let parts = iso.split(separator: "-").compactMap { Int($0) }
        return calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))!
    }

    private func release(_ id: String, _ date: String?) -> UpcomingRelease {
        UpcomingRelease(
            id: id, source: .saga, format: .book, title: id, authors: [], date: date, coverURL: nil,
            seriesName: nil, volume: nil, author: nil, sagaRating: nil, sagaFavorite: false
        )
    }

    private func event(_ id: String, at: Date) -> FeedEvent {
        FeedEvent(
            id: id, kind: .loved, at: at, friendId: "marc-\(id)", friendName: "Marc", bookId: id, title: id,
            authors: [], format: .book, coverURL: nil, rating: 5, alsoStartedBy: 0, inLibrary: false
        )
    }

    private func agenda(
        released: [UpcomingRelease] = [],
        events: [FeedEvent] = [],
        upcoming: [UpcomingRelease] = []
    ) -> NewsAgenda {
        NewsAgenda(
            released: NewsFeedLayout.released(releases: released, narrator: [], format: nil, now: now, calendar: calendar),
            events: events,
            upcoming: upcoming,
            suggestions: [],
            awards: [],
            now: now,
            calendar: calendar
        )
    }

    @Test func onlyTheDaysWithNewsAreInTheStripAndItOpensOnToday() {
        let agenda = agenda(released: [release("today", "2026-11-10"), release("old", "2026-10-28")])

        #expect(agenda.days.map(\.day) == [day("2026-10-28"), day("2026-11-10")])
        #expect(agenda.today == day("2026-11-10"))
        #expect(agenda.openingDay == day("2026-11-10"))
        #expect(agenda.days.last?.cards.map(\.id) == ["release-today"])
    }

    @Test func eachDayHoldsItsOwnNewsNewestFirst() {
        let agenda = agenda(
            released: [release("monday", "2026-11-09")],
            events: [
                event("early", at: day("2026-11-09").addingTimeInterval(3600)),
                event("late", at: day("2026-11-09").addingTimeInterval(20 * 3600)),
            ]
        )

        #expect(agenda.days.first?.cards.map(\.id) == ["friend-late", "friend-early", "release-monday"])
    }

    @Test func aQuietTodayOpensOnTheNearestDayTheOneToComeOnATie() {
        let agenda = agenda(
            released: [release("before", "2026-11-07")],
            upcoming: [release("after", "2026-11-13")]
        )

        #expect(!agenda.days.contains { $0.day == day("2026-11-10") })
        #expect(agenda.openingDay == day("2026-11-13"))
    }

    @Test func daysToComeHoldEveryDayAnnouncedHoweverFar() {
        let agenda = agenda(upcoming: [
            release("thursday", "2026-11-12"), release("nextWeek", "2026-11-18"),
            release("month", "2026-12"), release("past", "2026-11-08"), release("far", "2027-01-20"),
        ])

        #expect(agenda.days.map(\.day) == [day("2026-11-12"), day("2026-11-18"), day("2027-01-20")])
        #expect(agenda.days.first?.cards.map(\.id) == ["upcoming-thursday"])
    }

    @Test func theHeadlinesRunTwentyDaysBackNewestFirstThenThirtyAheadSoonestFirst() {
        let agenda = agenda(
            released: [release("recent", "2026-11-08"), release("older", "2026-10-25"), release("stale", "2026-10-15")],
            events: [event("friend", at: day("2026-11-09"))],
            upcoming: [
                release("later", "2026-12-05"), release("soon", "2026-11-12"), release("month", "2026-12"),
                release("far", "2026-12-20"),
            ]
        )

        #expect(agenda.headlines.map(\.id) == [
            "friend-friend", "release-recent", "release-older", "upcoming-soon", "upcoming-later",
        ])
    }

    @Test func theAgendaAndTheHeadlinesHoldNoPrize() {
        let base = AwardWinner.preview
        let winner = AwardWinner(
            id: "prize", format: base.format, title: "prize", originalTitle: "prize", originalLanguage: nil, authors: [],
            mentions: [AwardMention(award: .hugo, year: 2026)], state: base.state, watched: false,
            date: nil, coverURL: nil, storeURL: nil, awaitableFormats: base.awaitableFormats,
            awaitedEditionId: nil, key: "prize"
        )
        let agenda = NewsAgenda(
            released: [], events: [], upcoming: [], suggestions: [],
            awards: [AwardSection(genre: .fantasy, winners: [winner])], now: now, calendar: calendar
        )

        #expect(agenda.days.flatMap(\.cards).isEmpty)
        #expect(agenda.headlines.isEmpty)
        #expect(agenda.prizes.map(\.id) == ["award-prize"])
    }

    @Test func theYearsPrizesAreOnlyThisYearsWinnersBarTheDismissed() {
        func winner(_ id: String, _ year: Int) -> AwardWinner {
            let base = AwardWinner.preview
            return AwardWinner(
                id: id, format: base.format, title: id, originalTitle: id, originalLanguage: nil, authors: [],
                mentions: [AwardMention(award: .hugo, year: year)], state: base.state, watched: false,
                date: nil, coverURL: nil, storeURL: nil, awaitableFormats: base.awaitableFormats,
                awaitedEditionId: nil, key: id
            )
        }
        let sections = [
            AwardSection(genre: .fantasy, winners: [winner("now", 2026), winner("old", 2025), winner("gone", 2026)]),
        ]
        let agenda = NewsAgenda(
            released: [], events: [], upcoming: [], suggestions: [], awards: sections,
            dismissed: ["award-gone"], now: now, calendar: calendar
        )
        let none = NewsAgenda(
            released: [], events: [], upcoming: [], suggestions: [],
            awards: [AwardSection(genre: .fantasy, winners: [winner("old", 2025)])], now: now, calendar: calendar
        )

        #expect(agenda.prizes.map(\.id) == ["award-now"])
        #expect(none.prizes.isEmpty)
    }

    private func move(_ id: String, _ kind: FeedEventKind, friend: String, at: Date, rating: Double? = nil) -> FeedEvent {
        FeedEvent(
            id: id, kind: kind, at: at, friendId: friend, friendName: friend, bookId: id, title: id,
            authors: [], format: .book, coverURL: nil, rating: rating, alsoStartedBy: 0, inLibrary: false
        )
    }

    @Test func theActivityShowsEachFriendsLatestMoveHoweverOld() {
        let agenda = agenda(events: [
            move("leaOld", .loved, friend: "lea", at: day("2025-06-01")),
            move("marcNew", .started, friend: "marc", at: day("2026-11-09")),
            move("marcOld", .finished, friend: "marc", at: day("2026-11-01"), rating: 4),
            move("sophie", .finished, friend: "sophie", at: day("2026-11-05"), rating: 5),
        ])
        let activity = agenda.shelves.activity

        #expect(activity.map(\.id) == ["friend-marcNew", "friend-sophie", "friend-leaOld"])
        #expect(activity[0].caption == String(localized: "Commencé"))
        #expect(activity[0].pillName == "marc")
        #expect(activity[1].rating == 5)
    }

    @Test func theFavouritesSayHowLongAgo() {
        let agenda = agenda(events: [
            move("yesterday", .loved, friend: "marc", at: day("2026-11-09")),
            move("lastYear", .loved, friend: "lea", at: day("2025-10-01")),
        ])

        #expect(agenda.shelves.loves.map(\.caption) == ["Hier", "Il y a 1 an"])
        #expect(agenda.shelves.loves.allSatisfy { $0.rating == nil })
    }

    private func followed(
        _ id: String, _ source: ReleaseSource, _ date: String?, series: String? = nil, volume: Int? = nil,
        favorite: Bool = true, narrator: String? = nil, favoriteAuthor: Bool? = nil
    ) -> UpcomingRelease {
        UpcomingRelease(
            id: id, source: source, format: .book, title: id, authors: ["Martha Wells"], date: date, coverURL: nil,
            seriesName: series, volume: volume,
            author: .init(key: "wells", name: "Martha Wells", favorite: favorite, portraitURL: nil),
            sagaRating: nil, sagaFavorite: false, narrator: narrator,
            favoriteAuthor: favoriteAuthor ?? (source == .author && favorite)
        )
    }

    @Test func theFavouriteAuthorsRailTakesWhatTheServerSaysIsTheirsWhateverBroughtItIn() {
        let ahead = [
            followed("sagaVolume", .saga, "2026-11-20", series: "Murderbot", volume: 8, favoriteAuthor: true),
            followed("ownWork", .author, "2027-01"),
            followed("waitUndated", .awaited, nil, favoriteAuthor: true),
            followed("otherSaga", .saga, "2026-11-18", series: "Frieren", volume: 15, favoriteAuthor: false),
            followed("recording", .narrator, "2026-11-25", narrator: "Bernard Gabay", favoriteAuthor: true),
        ]
        let shelves = NewsAgenda(
            released: [], events: [], upcoming: [], announced: ahead, suggestions: [], awards: [],
            now: now, calendar: calendar
        ).shelves

        #expect(shelves.authors.map(\.id) == ["upcoming-sagaVolume", "upcoming-ownWork", "upcoming-waitUndated"])
        #expect(shelves.authors.map(\.caption) == [
            NewsShelves.shortDate("2026-11-20", calendar: calendar), "janvier", String(localized: "Annoncé"),
        ])
        // A followed saga's volume keeps its card in "Séries suivies" too.
        #expect(shelves.series.map(\.id).contains("upcoming-sagaVolume"))
    }

    @Test func aCaptionIsTheDateAloneOrDisponibleWithoutOne() {
        #expect(NewsShelves.outCaption(day("2026-10-12")) == day("2026-10-12").formatted(.dateTime.day().month(.abbreviated)))
        #expect(NewsShelves.announcedCaption("2027-01", calendar: calendar) == "janvier")
        #expect(NewsShelves.announcedCaption(nil, calendar: calendar) == String(localized: "Annoncé"))
    }

    @Test func theWishListKeepsTheServersOrderAndSaysWhereEachStands() {
        let wishes = NewsAgenda(
            released: [], events: [], upcoming: [], announced: [],
            wishlist: [
                followed("soon", .awaited, "2026-11-14"), followed("december", .awaited, "2026-12-03"),
                followed("outLately", .awaited, "2026-11-05"), followed("foundAtOnce", .awaited, "2024-03-02"),
            ],
            suggestions: [], awards: [], now: now, calendar: calendar
        ).shelves.wishes

        #expect(wishes.map(\.id) == ["upcoming-soon", "upcoming-december", "upcoming-outLately", "upcoming-foundAtOnce"])
        #expect(wishes[2].caption == NewsShelves.outCaption(day("2026-11-05")))
        #expect(wishes[3].caption == String(localized: "Disponible"))
    }

    @Test func theShelvesSortEachFollowOutFirstThenToCome() {
        let out = [
            followed("witcherOut", .saga, "2026-11-02", series: "Le Sorceleur", volume: 8),
            followed("authorOut", .author, "2026-10-28"),
            followed("shyAuthor", .author, "2026-11-01", favorite: false),
            followed("wishOut", .awaited, "2026-11-05"),
        ]
        let ahead = [
            followed("witcherNext", .saga, "2026-11-14", series: "Le Sorceleur", volume: 9),
            followed("frierenNext", .saga, "2026-12", series: "Frieren", volume: 15),
            followed("authorNext", .author, "2027-03"),
            followed("voice", .narrator, "2026-11-20", narrator: "Bernard Gabay"),
            followed("wishNext", .awaited, nil),
            followed("gone", .awaited, "2026-11-08"),
        ]
        let agenda = agenda(released: out, upcoming: ahead)
        let shelves = NewsAgenda(
            released: NewsFeedLayout.released(releases: out, narrator: [], format: nil, now: now, calendar: calendar),
            events: [], upcoming: [], announced: ahead, suggestions: [], awards: [], now: now, calendar: calendar
        ).shelves

        #expect(agenda.shelves.series.isEmpty == false)
        #expect(shelves.series.map(\.id) == ["release-witcherOut", "upcoming-frierenNext"])
        #expect(shelves.series.first?.caption == String(localized: "Tome \(8) · \(String(localized: "disponible"))"))
        #expect(shelves.authors.map(\.id) == ["release-authorOut", "upcoming-authorNext"])
        #expect(shelves.authors.first?.person == "Martha Wells")
        #expect(shelves.narrators.map(\.id) == ["upcoming-voice"])
        #expect(shelves.narrators.first?.person == "Bernard Gabay")
        #expect(shelves.wishes.isEmpty)
    }

    @Test func theFriendsShelfHoldsTheirRecentFavouritesOnly() {
        var finished = event("finished", at: day("2026-11-09"))
        finished = FeedEvent(
            id: finished.id, kind: .finished, at: finished.at, friendId: "sophie", friendName: "Sophie",
            bookId: "finished", title: "finished", authors: [], format: .book, coverURL: nil, rating: 4,
            alsoStartedBy: 0, inLibrary: false
        )
        let agenda = agenda(events: [event("loved", at: day("2026-11-08")), finished])

        #expect(agenda.shelves.loves.map(\.id) == ["friend-loved"])
    }

    @Test func aPersonsNameShortensToItsInitialAndLastName() {
        #expect(NewsPersonTile.shortName("Martha Wells") == "M. Wells")
        #expect(NewsPersonTile.shortName("Adrian Tchaikovsky") == "A. Tchaikovsky")
        #expect(NewsPersonTile.shortName("Moebius") == "Moebius")
        #expect(NewsPersonTile.shortName("Ursula K. Le Guin") == "U. Le Guin")
    }

    @Test func nothingAtAllIsEmpty() {
        #expect(agenda().isEmpty)
        #expect(!agenda().hasFriends)
    }
}
