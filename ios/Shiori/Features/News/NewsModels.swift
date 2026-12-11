import Foundation

/// What a friend did to a book that the feed tells; `recommended`, to the
/// reader alone: a book they finished and pressed on them.
enum FeedEventKind: String, Codable, Sendable {
    case started, finished, loved, recommended
}

/// One thing a friend did, as the feed draws a row.
struct FeedEvent: Identifiable, Hashable, Codable, Sendable {
    let id: String
    let kind: FeedEventKind
    let at: Date
    let friendId: String
    let friendName: String
    /// The hero or colour the friend wears; their initials on slate without one.
    var avatarHero: AvatarHero?
    var avatarColor: AvatarColor?
    let bookId: String
    let title: String
    let authors: [String]
    let format: BookFormat
    /// The edition's language, tagged on the row when it is not the app's.
    var language: BookLanguage?
    let coverURL: URL?
    /// Their stars, when they gave any.
    let rating: Double?
    /// How many of the reader's other friends picked up the same story lately.
    let alsoStartedBy: Int
    /// Whether the reader already holds the story.
    var inLibrary: Bool
    /// On a recommendation: whether it still leads the headlines — not
    /// taken up, not turned down, sent lately. The server decides.
    var putForward = false
    /// The formats it may be wished for in: its recording only once that
    /// recording exists, out or announced — the server's rule. Nil from a
    /// page cached before the server said it: the book alone.
    var wishableFormats: [ReleaseFormat]?

    var avatar: AccountAvatar {
        if let avatarHero { return .hero(avatarHero) }
        if let avatarColor { return .tinted(avatarColor) }
        return .initials
    }

    /// Drawn as the Books tab draws a book, the headphones on a recording.
    var cover: Book {
        Book(id: "feed-\(id)", title: title, authors: authors, format: format, coverURL: coverURL, status: .toRead)
    }
}

/// A narrator the reader follows lending their voice to a recording out lately.
struct NarratorNews: Identifiable, Hashable, Codable, Sendable {
    let id: String
    let narratorKey: String
    let narrator: String
    let title: String
    let authors: [String]
    /// `YYYY`, `YYYY-MM` or `YYYY-MM-DD`: the day it came out.
    let date: String
    let coverURL: URL?
    let format: BookFormat
    /// The language the narrator recorded it in.
    var language: BookLanguage?

    /// Where the feed files it: the first day the date can mean.
    func day(calendar: Calendar) -> Date? {
        let parts = date.split(separator: "-").compactMap { Int($0) }
        guard let year = parts.first else { return nil }
        return calendar.date(from: DateComponents(
            year: year,
            month: parts.count > 1 ? parts[1] : 1,
            day: parts.count > 2 ? parts[2] : 1
        ))
    }

    var cover: Book {
        Book(id: "narrator-\(id)", title: title, authors: authors, format: .audiobook, coverURL: coverURL, status: .toRead)
    }
}

/// Which of the reader's follows an upcoming release comes from.
enum ReleaseSource: String, Codable, Sendable {
    case saga, author, awaited, narrator
}

/// A book announced, as the calendar and the author card draw it.
struct UpcomingRelease: Identifiable, Hashable, Codable, Sendable {
    struct AuthorRef: Hashable, Codable, Sendable {
        let key: String
        let name: String
        let favorite: Bool
        let portraitURL: URL?
    }

    let id: String
    let source: ReleaseSource
    let format: BookFormat
    /// Nil on an announcement that names no title yet.
    let title: String?
    let authors: [String]
    /// `YYYY`, `YYYY-MM` or `YYYY-MM-DD`; nil when announced for a date nobody found.
    let date: String?
    let coverURL: URL?
    let seriesName: String?
    let volume: Int?
    let author: AuthorRef?
    let sagaRating: Double?
    let sagaFavorite: Bool
    /// The narrator who lends their voice, on a recording found for one.
    var narrator: String?
    /// The edition's language, when the watch that announced it knows it.
    var language: BookLanguage?
    /// Whether the reader hearted one of its authors, whatever brought it in —
    /// their saga, their watch, an edition awaited: the server's word, which
    /// every list of the favourite authors' news filters on. Nil in a snapshot
    /// kept before the server said it.
    var favoriteAuthor: Bool?

    /// A favourite author's, as the server tells it.
    var isFavoriteAuthor: Bool { favoriteAuthor == true }

    var cover: Book {
        Book(
            id: "release-\(id)",
            title: title ?? "?",
            authors: authors,
            format: format,
            coverURL: coverURL,
            status: .toRead
        )
    }

    /// "Red Rising · Tome 6", empty outside a saga.
    var seriesLine: String? {
        guard let seriesName else { return nil }
        return volume.map { String(localized: "\(seriesName) · Tome \($0)") } ?? seriesName
    }

    /// The volume's own title under its series line; the series' name for a
    /// volume known only as "Berserk, tome 43".
    var shownTitle: String {
        guard let seriesName else { return title ?? cover.title }
        guard let own = title, !own.lowercased().hasPrefix(seriesName.lowercased()) else { return seriesName }
        return own
    }

    /// Over the title of its card in the rail: the author and the volume's place
    /// in its series, "Takehiko Inoue · Tome 38". A recording says so in a tag.
    var cardPlace: String {
        [
            authors.first,
            volume.map { String(localized: "Tome \($0)") },
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
    }

    /// Why the reader is told of it, under its title in the calendar.
    var reason: String {
        switch source {
        case .author:
            if let author, author.favorite { return String(localized: "Auteur favori · \(author.name)") }
            return authors.first ?? ""
        case .saga:
            if sagaFavorite { return String(localized: "Série en coup de cœur") }
            if let sagaRating, sagaRating > 0 {
                return String(localized: "Série notée \(Self.stars(sagaRating))")
            }
            return seriesName ?? ""
        case .narrator:
            return narrator.map { String(localized: "\($0) prête sa voix") } ?? ""
        case .awaited:
            return format == .audiobook
                ? String(localized: "Dans votre liste d'envie · audio")
                : String(localized: "Dans votre liste d'envie")
        }
    }

    /// Five glyphs, monochrome: "★★★★☆".
    static func stars(_ rating: Double) -> String {
        let filled = min(5, max(0, Int(rating.rounded())))
        return String(repeating: "★", count: filled) + String(repeating: "☆", count: 5 - filled)
    }
}

/// The formats the pills narrow the feed to: every one but the audiobook is a
/// printed object, so "Livres" is the books alone.
extension BookFormat {
    /// The pills' labels, plural: "Livres", "Livres audio", "BD".
    var pillLabel: String {
        switch self {
        case .book: String(localized: "Livres")
        case .audiobook: String(localized: "Livres audio")
        case .bandeDessinee: String(localized: "BD")
        case .comic: String(localized: "Comics")
        case .manga: String(localized: "Mangas")
        }
    }
}

/// The Actu tab's opening, asked in one request so the server reads the
/// library once for every section rather than once each.
struct NewsOpening: Sendable {
    let feed: CursorPage<FeedEvent>
    let upcoming: [UpcomingRelease]
    let yearReleases: [UpcomingRelease]
    let narratorNews: [NarratorNews]
    let awards: [AwardSection]
    let discoveries: [Suggestion]
    /// What the wish list rail shows, in its order.
    var wishlistReleases: [UpcomingRelease] = []
}
