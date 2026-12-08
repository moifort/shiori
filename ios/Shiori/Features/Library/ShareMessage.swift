import Foundation

/// The lists the reader can send a friend from "Livres": whatever the page it
/// is opened from, the same three.
enum ShareList: String, CaseIterable, Identifiable, Sendable {
    /// "Coups de cœur": the hearted books and sagas.
    case loved
    /// "Lus en 12 mois": every book finished over the last year, with its stars.
    case readLastYear
    /// "Idées cadeaux": the wishes a friend can buy now, from the wish list.
    case wishlist

    var id: String { rawValue }
}

/// A list as a message for WhatsApp or any chat: cut by genre, then by
/// format, a saga on one line whatever number of its volumes it holds, a book
/// outside any saga on its own line, and the site's link last, so a friend
/// without the app can get it. A recording counts as the book it reads, as
/// paper and screen already do. Bold and italics are WhatsApp's asterisks and
/// underscores, which other apps show as they are. Written on the phone, in
/// the phone's language: no server call, nothing paid.
struct ShareMessage: Equatable, Sendable {
    let text: String
    /// Every book the list holds, a saga's volumes each counted.
    let bookCount: Int
    /// The sagas among its lines.
    let seriesCount: Int

    var isEmpty: Bool { bookCount == 0 }

    /// The site, which offers the stores: an App Store link alone would be
    /// of no use to a friend on Android.
    static let siteURL = "https://shiori.polyforms.co"

    /// "Coups de cœur": the hearted books, and the sagas hearted whole.
    static func loved(books: [Book], series: [FollowedSeries]) -> ShareMessage {
        var entries = Entries()
        for saga in series {
            entries.add(Entry(genre: saga.genre, format: saga.volumes.first?.format ?? .book, name: saga.name, author: saga.author, isSeries: true))
        }
        for book in books { entries.add(Entry(book: book)) }
        let lines = [String(localized: "Mes coups de cœur 📚")] + entries.body(showing: { $0.line })
        return ShareMessage(
            text: (lines + footer(String(localized: "Télécharge Boukin pour suivre tes lectures :"))).joined(separator: "\n"),
            bookCount: books.count,
            seriesCount: entries.seriesCount
        )
    }

    /// "Lus en 12 mois": every book finished since `since`, a saga with the
    /// number of its volumes read, each line with its stars. A book read with
    /// no date counts by the day it was shelved, as "Livres" files it.
    static func readLastYear(books: [Book], since: Date) -> ShareMessage {
        let read = books.filter { $0.status == .read && ($0.shelvedAt ?? .distantPast) >= since }
        var entries = Entries()
        for book in read { entries.add(Entry(book: book)) }
        let count = String(localized: "\(String(localized: "\(read.count) livres")), dont \(String(localized: "\(entries.seriesCount) séries"))")
        let lines = [String(localized: "Mes lectures des 12 derniers mois 📚"), count]
            + entries.body(showing: { $0.lineWithVolumesAndStars })
        return ShareMessage(
            text: (lines + footer(String(localized: "Télécharge Boukin pour suivre tes lectures :"))).joined(separator: "\n"),
            bookCount: read.count,
            seriesCount: entries.seriesCount
        )
    }

    /// "Idées cadeaux": what a friend can buy now from the wish list, the wishes and the
    /// editions out, each by its own title and volume, since a gift is one
    /// book. The editions not out yet, or out of print, are left out.
    static func wishlist(_ wishlist: Wishlist) -> ShareMessage {
        var entries = Entries()
        for wish in wishlist.wishes {
            entries.add(Entry(genre: wish.genre, format: wish.format, name: wish.title, author: wish.authors.first, isSeries: false, saga: wish.seriesName, volume: wish.volume))
        }
        for edition in wishlist.released {
            let cover = edition.cover
            entries.add(Entry(genre: edition.genre, format: cover.format, name: cover.title, author: cover.authors.first, isSeries: false, saga: edition.release.series?.name, volume: edition.release.series?.volume))
        }
        let lines = [String(localized: "Mes idées cadeaux 🎁")] + entries.body(showing: { $0.lineWithSaga })
        return ShareMessage(
            text: (lines + footer(String(localized: "Télécharge Boukin :"))).joined(separator: "\n"),
            bookCount: entries.count,
            seriesCount: entries.sagaCount
        )
    }

    /// One book from its menu: its title and authors, then the same closing
    /// lines as a list, so a friend without the app can get it.
    static func book(_ book: Book) -> ShareMessage {
        let line = book.authorList.map { "\(book.title) — \($0)" } ?? book.title
        return ShareMessage(
            text: ([line] + footer(String(localized: "Télécharge Boukin pour suivre tes lectures :"))).joined(separator: "\n"),
            bookCount: 1,
            seriesCount: 0
        )
    }

    private static func footer(_ invitation: String) -> [String] {
        ["", invitation, siteURL]
    }
}

private struct Entries {
    private(set) var all: [Entry] = []
    private var index: [String: Int] = [:]

    var count: Int { all.count }
    var seriesCount: Int { all.filter(\.isSeries).count }
    /// The distinct sagas the wished volumes belong to.
    var sagaCount: Int { Set(all.compactMap { $0.saga?.folded }).count }

    /// A second volume of a saga already listed joins its line.
    mutating func add(_ entry: Entry) {
        if let at = index[entry.key] {
            all[at].absorb(entry)
        } else {
            index[entry.key] = all.count
            all.append(entry)
        }
    }

    func body(showing line: (Entry) -> String) -> [String] {
        var lines: [String] = []
        let byGenre = Dictionary(grouping: all) { $0.genre ?? .other }
        for genre in BookGenre.alphabetical {
            guard let ofGenre = byGenre[genre] else { continue }
            lines += ["", "*\(genre.label)*"]
            let byFormat = Dictionary(grouping: ofGenre, by: \.format)
            let formats = BookFormat.allCases.filter { byFormat[$0] != nil }
            for format in formats {
                if formats.count > 1 || format != .book {
                    lines.append("_\(format.label)_")
                }
                lines += byFormat[format, default: []].sorted(by: Entry.order).map(line)
            }
        }
        return lines
    }
}

private struct Entry {
    let genre: BookGenre?
    let format: BookFormat
    let name: String
    let author: String?
    let isSeries: Bool
    /// A wish's saga and volume, said beside its own title.
    var saga: String?
    var volume: Int?
    /// The volumes a saga line holds.
    private(set) var volumes = 1
    /// The saga's own stars, else its volumes'.
    private var sagaRating: Double?
    private var ratings: [Double] = []

    init(
        genre: BookGenre?, format: BookFormat, name: String, author: String?, isSeries: Bool,
        saga: String? = nil, volume: Int? = nil
    ) {
        self.genre = genre
        self.format = format == .audiobook ? .book : format
        self.name = name
        self.author = author
        self.isSeries = isSeries
        self.saga = saga
        self.volume = volume
    }

    init(book: Book) {
        if let membership = book.series, !membership.name.isEmpty {
            self.init(genre: book.genre, format: book.format, name: membership.name, author: book.authors.first, isSeries: true)
            sagaRating = book.seriesRating
        } else {
            self.init(genre: book.genre, format: book.format, name: book.title, author: book.authorList, isSeries: false)
        }
        if let rating = book.rating { ratings = [rating] }
    }

    mutating func absorb(_ other: Entry) {
        volumes += other.volumes
        sagaRating = sagaRating ?? other.sagaRating
        ratings += other.ratings
    }

    /// One saga per format: its volumes are one line.
    var key: String {
        "\(isSeries ? "series" : "book")|\(format.rawValue)|\(name.folded)|\(volume.map(String.init) ?? "")"
    }

    var line: String { Self.line(title: isSeries ? String(localized: "\(name) (série)") : name, author: author) }

    var lineWithVolumesAndStars: String {
        let title = !isSeries ? name
            : volumes > 1 ? String(localized: "\(name) (série, \(volumes) tomes)")
            : String(localized: "\(name) (série)")
        let line = Self.line(title: title, author: author)
        guard let stars else { return line }
        return "\(line) \(stars)"
    }

    var lineWithSaga: String {
        let title: String = switch (saga, volume) {
        case let (saga?, volume?) where !saga.isEmpty && saga.folded != name.folded:
            String(localized: "\(name) (\(saga), tome \(volume))")
        case let (_, volume?): String(localized: "\(name), tome \(volume)")
        default: name
        }
        return Self.line(title: title, author: author)
    }

    /// The saga's stars, else the rounded mean of its volumes', to the half.
    private var rating: Double? {
        if let sagaRating { return sagaRating }
        guard !ratings.isEmpty else { return nil }
        return (ratings.reduce(0, +) / Double(ratings.count) * 2).rounded() / 2
    }

    /// Full stars, a half for the half star given.
    private var stars: String? {
        guard let rating, rating > 0 else { return nil }
        let full = Int(rating)
        return String(repeating: "★", count: full) + (rating - Double(full) >= 0.5 ? "½" : "")
    }

    private static func line(title: String, author: String?) -> String {
        guard let author, !author.isEmpty else { return "• \(title)" }
        return "• \(title) — \(author)"
    }

    /// The sagas first, then the books on their own, each by name.
    static func order(_ lhs: Entry, _ rhs: Entry) -> Bool {
        if lhs.isSeries != rhs.isSeries { return lhs.isSeries }
        return lhs.name.localizedStandardCompare(rhs.name) == .orderedAscending
    }
}

private extension String {
    var folded: String { folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil) }
}

private extension Book {
    var authorList: String? {
        authors.isEmpty ? nil : authors.joined(separator: ", ")
    }
}
