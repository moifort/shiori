import Foundation

/// A book the reader does not hold and would like to: wished for from a
/// friend's shelf, a discovery, an award, an author's works or a scan. Never
/// on the shelf, counted or shared; it goes on its own once the library holds
/// the story.
struct Wish: Identifiable, Hashable, Codable, Sendable {
    /// Where the reader came across it.
    enum Origin: String, Codable, Sendable, Hashable {
        case friend, discovery, award, author, scan, goodreads
    }

    let id: String
    let title: String
    let authors: [String]
    let format: BookFormat
    let language: BookLanguage?
    let seriesName: String?
    let volume: Int?
    let coverURL: URL?
    let isbn13: String?
    /// Its genre, kept from the page it was wished from: what the pills
    /// narrow the list by.
    var genre: BookGenre? = nil
    let origin: Origin
    /// The friend's first name, the award's: what the cover is labelled with.
    let originLabel: String?
    let friendId: String?
    let wishedAt: Date

    /// Under its cover in the pile and beside "Liste d'envies" on its page:
    /// where it came from — the friend's whole name, "Auteur", else the word
    /// its source has for one book ("Découverte", the award, "Scanné").
    var originCaption: String {
        switch origin {
        case .friend: originLabel ?? sourceCaption
        case .author: String(localized: "Auteur")
        case .discovery, .award, .scan, .goodreads: sourceCaption
        }
    }

    /// Drawn as the shelves draw a book, the headphones on a recording's cover.
    var cover: Book {
        Book(
            id: "wish-\(id)",
            title: title,
            authors: authors,
            format: format,
            language: language,
            coverURL: coverURL,
            status: .toRead
        )
    }

    /// What putting it on the shelf sends: the facts it was wished with. The
    /// server finds its saga again from its title and author.
    func draft(status: ReadingStatus) -> BookDraft {
        var draft = BookDraft(title: title, authors: authors)
        draft.format = format
        if format == .audiobook { draft.media = [] }
        draft.language = language
        draft.isbn13 = isbn13
        draft.coverURL = coverURL
        draft.status = status
        draft.origin = bookOrigin
        return draft
    }

    /// Where the book came from once it is on the shelf: where it was wished
    /// from, the wishlist being only the stop on the way.
    var bookOrigin: BookOrigin {
        switch origin {
        case .friend: BookOrigin(.friend, friendName: originLabel)
        case .discovery, .award: BookOrigin(.discover)
        case .author: BookOrigin(.author)
        case .scan: BookOrigin(.scan)
        case .goodreads: BookOrigin(.goodreads)
        }
    }
}

extension SnapshotCache where Value == Wishlist {
    /// The one wishlist snapshot, shared by the wishlist screen and the pile's
    /// rail: whichever loaded last leaves it for the other to open on. Bump
    /// the version whenever `Wishlist` changes shape.
    static var wishlist: SnapshotCache<Wishlist> { SnapshotCache("wishlist", version: 3) }
}

/// Everything the reader would like and does not hold: the books wished for
/// and the editions awaited, cut into the sections the list draws — one per
/// way a book came onto it.
struct Wishlist: Codable, Sendable, Equatable {
    var wishes: [Wish] = []
    var awaited: [AwaitedEdition] = []

    var isEmpty: Bool { wishes.isEmpty && awaited.isEmpty }

    /// How far back "Récemment ajoutés" reaches.
    static let recentDays = 30

    /// What came onto the list in the last month, wished for or awaited, the
    /// latest first, each at the day it was added. An edition out is left to
    /// "Récemment disponibles": one cover in one of the two rails.
    func recentlyAdded(now: Date = .now, calendar: Calendar = .current) -> [WishlistEntry] {
        guard let since = calendar.date(byAdding: .day, value: -Self.recentDays, to: now) else { return [] }
        let entries = wishes.map(WishlistEntry.wish) + awaited.filter { $0.state != .available }.map(WishlistEntry.edition)
        return entries
            .filter { ($0.addedAt ?? .distantPast) >= since }
            .sorted { ($0.addedAt ?? .distantPast) > ($1.addedAt ?? .distantPast) }
    }

    /// How many covers "Récemment disponibles" holds at most.
    static let recentlyAvailableLimit = 10

    /// The editions awaited that are out, the one the reader could have last
    /// first, whenever that was: a book wished for was always to be had, and
    /// is not among them.
    var recentlyAvailable: [AwaitedEdition] {
        released
            .sorted { ($0.availableSince ?? .distantPast) > ($1.availableSince ?? .distantPast) }
            .prefix(Self.recentlyAvailableLimit)
            .map(\.self)
    }

    /// The editions awaited that are out.
    var released: [AwaitedEdition] { awaited.filter { $0.state == .available } }

    /// The editions awaited still to come: the ones announced for a day, the
    /// soonest first, then the others as the server ordered them.
    var pending: [AwaitedEdition] {
        let waiting = awaited.filter { $0.state != .available }
        let dated = waiting.filter { $0.announcedDate != nil }.sorted { ($0.date ?? "") < ($1.date ?? "") }
        return dated + waiting.filter { $0.announcedDate == nil }
    }

    /// The books wished for from one origin, the latest first as the server
    /// sends them.
    func wishes(from origin: Wish.Origin) -> [Wish] { wishes.filter { $0.origin == origin } }

    /// The genres on the list, as the pills offer them: alphabetical.
    var genres: [BookGenre] {
        let held = Set(wishes.compactMap(\.genre) + awaited.compactMap(\.genre))
        return held.sorted { $0.label.localizedStandardCompare($1.label) == .orderedAscending }
    }

    /// The list narrowed to a format and a genre; nil keeps every one.
    func narrowed(format: BookFormat?, genre: BookGenre?) -> Wishlist {
        Wishlist(
            wishes: wishes.filter { (format == nil || $0.format == format) && (genre == nil || $0.genre == genre) },
            awaited: awaited.filter {
                (format == nil || $0.cover.format == format) && (genre == nil || $0.genre == genre)
            }
        )
    }

    /// What can be had now, for the pile's rail: the editions out, then every
    /// book wished for.
    var availableNow: [Book] { released.map(\.cover) + wishes.map(\.cover) }
}

/// One cover of the wishlist, whichever way it came: a book wished for or an
/// edition awaited.
enum WishlistEntry: Identifiable, Hashable {
    case wish(Wish)
    case edition(AwaitedEdition)

    var id: String {
        switch self {
        case let .wish(wish): "wish-\(wish.id)"
        case let .edition(edition): "edition-\(edition.id)"
        }
    }

    var addedAt: Date? {
        switch self {
        case let .wish(wish): wish.wishedAt
        case let .edition(edition): edition.addedAt
        }
    }
}

extension AwaitedEdition {
    /// When it came onto the list, as "Récemment ajoutés" files it: the day
    /// it was awaited.
    var addedAt: Date? { awaitedAt }

    /// Its genre, the source book's or its description's: what the pills
    /// narrow the list by.
    var genre: BookGenre? { release.genre }
}

extension Wishlist {
    /// The pile's rail labels each book with where it came from.
    func caption(of book: Book) -> String {
        if let wish = wishes.first(where: { $0.cover.id == book.id }) { return wish.originCaption }
        return String(localized: "Guetté")
    }

    /// The wish a cover of the pile's rail stands for, if it is one.
    func wish(for book: Book) -> Wish? { wishes.first { $0.cover.id == book.id } }

    /// The edition a cover of the pile's rail stands for, if it is one.
    func edition(for book: Book) -> AwaitedEdition? { awaited.first { $0.cover.id == book.id } }
}
