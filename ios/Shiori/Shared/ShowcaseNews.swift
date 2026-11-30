#if DEBUG
import Foundation

/// Actu as the App Store shows it: every section filled — "À la une", the
/// agenda's days back and ahead, the friends' moves, a narrator's new
/// recording and the year's prizes — on the showcase's own covers, so no
/// cover waits on the network.
extension Showcase {
    static var newsOpening: NewsOpening {
        NewsOpening(
            feed: CursorPage(items: recommendedEvents + newsEvents, hasMore: false, endCursor: nil),
            upcoming: newsUpcoming,
            yearReleases: newsReleased,
            narratorNews: [newsNarrator],
            awards: newsAwards,
            discoveries: monthlyDiscoveries.suggestions
        )
    }

    /// What the friends did lately: two coups de cœur for the headlines, a
    /// book finished, two started.
    private static var newsEvents: [FeedEvent] {
        func event(
            _ friendId: String, _ name: String, _ hero: AvatarHero, _ kind: FeedEventKind, _ slug: String,
            _ title: String, _ author: String, _ format: BookFormat = .book, days: Double, rating: Double? = nil
        ) -> FeedEvent {
            FeedEvent(
                id: "\(friendId)~\(kind.rawValue)~\(slug)", kind: kind, at: daysAgo(days),
                friendId: friendId, friendName: name, avatarHero: hero, bookId: "\(friendId)-\(slug)",
                title: title, authors: [author], format: format, language: language, coverURL: cover(slug),
                rating: rating, alsoStartedBy: 0, inLibrary: false
            )
        }
        let lea = local("Léa", "Emma"), hugo = local("Hugo", "Jack"), camille = local("Camille", "Chloe")
        return [
            event("lea", lea, .katniss, .loved, "sorceleur-01", local("Le Dernier Vœu", "The Last Wish"),
                  "Andrzej Sapkowski", days: 0.4, rating: 5),
            event("camille", camille, .alice, .loved, "station-eleven", "Station Eleven",
                  "Emily St. John Mandel", days: 1.5, rating: 5),
            event("lea", lea, .katniss, .started, "furtifs", local("Les Furtifs", "The Wind Chasers"),
                  "Alain Damasio", days: 2),
            event("hugo", hugo, .kvothe, .finished, "dune", "Dune", "Frank Herbert", days: 3, rating: 4),
            event("hugo", hugo, .kvothe, .started, "frieren-14", local("Frieren, tome 14", "Frieren, Vol. 14"),
                  "Kanehito Yamada", .manga, days: 4),
        ]
    }

    /// Out lately in the series followed: the headlines and the agenda's past days.
    private static var newsReleased: [UpcomingRelease] {
        [
            seriesRelease("frieren", 15, local("Frieren", "Frieren"), "Kanehito Yamada", .manga, days: -2),
            seriesRelease("blue-lock", 34, "Blue Lock", "Muneyuki Kaneshiro", .manga, days: -5),
            seriesRelease("one-piece", 113, "One Piece", "Eiichiro Oda", .manga, days: -9),
        ]
    }

    /// Announced for a day soon: the agenda's days ahead.
    private static var newsUpcoming: [UpcomingRelease] {
        let dinniman = UpcomingRelease.AuthorRef(
            key: "matt-dinniman", name: "Matt Dinniman", favorite: true,
            portraitURL: cover("portrait-matt-dinniman")
        )
        return [
            seriesRelease("one-piece", 114, "One Piece", "Eiichiro Oda", .manga, days: 9),
            UpcomingRelease(
                id: "saga~dungeon-crawler-carl~6", source: .saga, format: .book,
                title: local("L'Œil de la Veuve du Chaos", "The Eye of the Bedlam Bride"),
                authors: ["Matt Dinniman"], date: isoDay(12), coverURL: cover("dcc-06"),
                seriesName: "Dungeon Crawler Carl", volume: 6, author: dinniman, sagaRating: 5, sagaFavorite: true,
                language: language
            ),
            seriesRelease("blue-lock", 35, "Blue Lock", "Muneyuki Kaneshiro", .manga, days: 16),
        ]
    }

    /// A narrator the reader follows lent their voice to a new recording.
    private static var newsNarrator: NarratorNews {
        let narrator = local("Frédéric Kneip", "Victor Bevine")
        return NarratorNews(
            id: "\(narratorKey(narrator))~fondation", narratorKey: narratorKey(narrator), narrator: narrator,
            title: local("Fondation", "Foundation"), authors: ["Isaac Asimov"], date: isoDay(-3),
            coverURL: cover("fondation"), format: .audiobook, language: language
        )
    }

    /// The year's prizes, crowned this year so the section shows.
    private static var newsAwards: [AwardSection] {
        let year = calendar.component(.year, from: .now)
        return AwardSection.previews.map { section in
            AwardSection(genre: section.genre, winners: section.winners.map { winner in
                AwardWinner(
                    id: winner.id, format: winner.format, title: winner.title, originalTitle: winner.originalTitle,
                    originalLanguage: winner.originalLanguage, authors: winner.authors,
                    mentions: winner.mentions.map { AwardMention(award: $0.award, year: year) },
                    state: winner.state, watched: winner.watched, date: winner.date,
                    coverURL: cover(winner.title == "La Maison vide" ? "maison-vide" : "buffalo-hunter"),
                    storeURL: nil, awaitableFormats: winner.awaitableFormats, awaitedEditionId: nil
                )
            })
        }
    }

    private static func seriesRelease(
        _ slug: String, _ volume: Int, _ series: String, _ author: String, _ format: BookFormat, days: Int
    ) -> UpcomingRelease {
        UpcomingRelease(
            id: "saga~\(slug)~\(volume)", source: .saga, format: format,
            title: local("\(series), tome \(volume)", "\(series), Vol. \(volume)"), authors: [author],
            date: isoDay(days), coverURL: cover("\(slug)-\(String(format: "%02d", volume))"),
            seriesName: series, volume: volume, author: nil, sagaRating: 5, sagaFavorite: true,
            language: language
        )
    }

    private static func isoDay(_ days: Int) -> String {
        Date.now.addingTimeInterval(Double(days) * 86400).formatted(.iso8601.year().month().day())
    }
}
#endif
