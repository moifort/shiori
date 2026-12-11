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

    /// What the friends did lately: each friend's latest move a book of its
    /// own, their coups de cœur older than the headlines reach, so no cover
    /// shows twice on the page's first screens.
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
            event("lea", lea, .katniss, .finished, "horde-du-contrevent",
                  local("La Horde du Contrevent", "The Wind Chasers"), "Alain Damasio", days: 1.3, rating: 5),
            event("hugo", hugo, .kvothe, .started, "neuromancien", local("Neuromancien", "Neuromancer"),
                  "William Gibson", days: 1.6),
            event("camille", camille, .alice, .started, "rama", local("Rendez-vous avec Rama", "Rendezvous with Rama"),
                  "Arthur C. Clarke", days: 2.2),
            event("lea", lea, .katniss, .loved, "sorceleur-01", local("Le Dernier Vœu", "The Last Wish"),
                  "Andrzej Sapkowski", days: 22, rating: 5),
            event("camille", camille, .alice, .loved, "station-eleven", "Station Eleven",
                  "Emily St. John Mandel", days: 24, rating: 5),
            event("hugo", hugo, .kvothe, .loved, "dune", "Dune", "Frank Herbert", days: 26, rating: 5),
        ]
    }

    /// Out lately: two new novels for the headlines, then the series' volumes,
    /// older than the headlines reach, for the series' rail.
    private static var newsReleased: [UpcomingRelease] {
        [
            // A prize novel of the reader's own language, its cover in that language.
            novel(local("jacaranda", "james"), local("Jacaranda", "James"),
                  local("Gaël Faye", "Percival Everett"), days: -2),
            novel("anomalie", local("L'Anomalie", "The Anomaly"), "Hervé Le Tellier", days: -6),
            seriesRelease("frieren", 15, local("Frieren", "Frieren"), "Kanehito Yamada", .manga, days: -22),
            seriesRelease("blue-lock", 34, "Blue Lock", "Muneyuki Kaneshiro", .manga, days: -25),
            seriesRelease("one-piece", 113, "One Piece", "Eiichiro Oda", .manga, days: -28),
        ]
    }

    /// Announced: a novel soon for the headlines, the series' next volumes
    /// further out; the favourite authors' news — a volume of a hearted
    /// author's saga, their own next novel, an edition awaited still undated.
    private static var newsUpcoming: [UpcomingRelease] {
        [
            novel("silo", "Silo", "Hugh Howey", days: 8),
            UpcomingRelease(
                id: "saga~dungeon-crawler-carl~6", source: .saga, format: .book,
                title: local("L'Œil de la Veuve du Chaos", "The Eye of the Bedlam Bride"),
                authors: ["Matt Dinniman"], date: isoDay(40), coverURL: cover("dcc-06"),
                seriesName: "Dungeon Crawler Carl", volume: 6, author: nil, sagaRating: 5, sagaFavorite: true,
                language: language, favoriteAuthor: true
            ),
            novel("murderbot", local("Journal d'un AssaSynth", "The Murderbot Diaries"), "Martha Wells",
                  days: 34, hearted: true),
            seriesRelease("one-piece", 114, "One Piece", "Eiichiro Oda", .manga, days: 45),
            seriesRelease("blue-lock", 35, "Blue Lock", "Muneyuki Kaneshiro", .manga, days: 50),
            UpcomingRelease(
                id: "awaited~hyperion-audio-04", source: .awaited, format: .audiobook,
                title: local("La Chute d'Endymion", "The Rise of Endymion"), authors: ["Dan Simmons"],
                date: nil, coverURL: cover("hyperion-audio-04"), seriesName: nil, volume: nil, author: nil,
                sagaRating: nil, sagaFavorite: false, language: language, favoriteAuthor: true
            ),
        ]
    }

    /// A novel by an author the reader follows: the headlines show it, the
    /// favourite authors' rail only when the reader `hearted` them.
    private static func novel(
        _ slug: String, _ title: String, _ author: String, days: Int, hearted: Bool = false
    ) -> UpcomingRelease {
        UpcomingRelease(
            id: "author~\(slug)", source: .author, format: .book, title: title, authors: [author],
            date: isoDay(days), coverURL: cover(slug), seriesName: nil, volume: nil,
            author: .init(key: slug, name: author, favorite: hearted, portraitURL: nil),
            sagaRating: nil, sagaFavorite: false, language: language, favoriteAuthor: hearted
        )
    }

    /// A narrator the reader follows lent their voice to a new recording.
    private static var newsNarrator: NarratorNews {
        let narrator = local("Frédéric Kneip", "Victor Bevine")
        return NarratorNews(
            id: "\(narratorKey(narrator))~fondation", narratorKey: narratorKey(narrator), narrator: narrator,
            title: local("Fondation", "Foundation"), authors: ["Isaac Asimov"], date: isoDay(-23),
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
