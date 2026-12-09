import Foundation

/// Where a book of the wishlist came from, as the list files it in a rail and
/// the "Livres" page's menu narrows it: the wish's origin, or for an edition
/// awaited, the page it was awaited from — the reader's own shelf, a friend's,
/// a scan.
enum WishlistSource: String, CaseIterable, Identifiable, Sendable {
    case library, friend, discovery, award, author, scan, goodreads

    var id: String { rawValue }

    var label: String {
        switch self {
        case .library: String(localized: "Bibliothèque")
        case .friend: String(localized: "Amis")
        case .discovery: String(localized: "Découvertes")
        case .award: String(localized: "Primés")
        case .author: String(localized: "Auteurs")
        case .scan: String(localized: "Scans")
        case .goodreads: "Goodreads"
        }
    }

    /// Where one book came onto the list, in a word or two: what a cover's
    /// foot in the "Livres" mosaic and its line in a rail say. The one place
    /// a way in is worded for a single book, wishes and editions alike.
    func caption(friend: String? = nil, award: String? = nil, authors: [String] = []) -> String {
        switch self {
        case .library: String(localized: "Bibliothèque")
        case .friend: friend.map { String(localized: "Par \(PileSection.firstName($0))") } ?? String(localized: "Un ami")
        case .discovery: String(localized: "Découverte")
        case .award: award ?? String(localized: "Primé")
        case .author: authors.first.map(PileSection.surname) ?? String(localized: "Auteur")
        case .scan: String(localized: "Scanné")
        case .goodreads: "Goodreads"
        }
    }
}

extension Wish {
    /// Where it came onto the list, as its source words it for one book.
    var sourceCaption: String {
        origin.source.caption(
            friend: origin == .friend ? originLabel : nil,
            award: origin == .award ? originLabel : nil,
            authors: authors
        )
    }
}

extension Wish.Origin {
    var source: WishlistSource {
        switch self {
        case .friend: .friend
        case .discovery: .discovery
        case .award: .award
        case .author: .author
        case .scan: .scan
        case .goodreads: .goodreads
        }
    }
}

extension WishlistEntry {
    var source: WishlistSource {
        switch self {
        case let .wish(wish): wish.origin.source
        case let .edition(edition): edition.source
        }
    }

    /// Drawn as the shelves draw a book.
    var cover: Book {
        switch self {
        case let .wish(wish): wish.cover
        case let .edition(edition): edition.cover
        }
    }

    var genre: BookGenre? {
        switch self {
        case let .wish(wish): wish.genre
        case let .edition(edition): edition.genre
        }
    }

    /// The saga it belongs to, by name: what the "Séries" page groups by.
    var seriesName: String? {
        switch self {
        case let .wish(wish): wish.seriesName
        case let .edition(edition): edition.release.series?.name
        }
    }

    /// Under its cover in a rail: where it came from — the friend,
    /// "Découverte", the award, the author — or, for an edition awaited not
    /// out yet, where it stands. One out is a wish like its neighbours: the
    /// friend it came from, else the day it was awaited.
    var originCaption: String {
        switch self {
        case let .wish(wish): wish.sourceCaption
        case let .edition(edition): edition.wishlistCaption ?? edition.originCaption
        }
    }

    /// At its foot in the "Livres" mosaic: where it came from, or the day
    /// an edition announced comes.
    var mosaicCaption: String {
        switch self {
        case let .wish(wish): wish.sourceCaption
        case let .edition(edition): edition.mosaicCaption
        }
    }

    /// An edition awaited with no day to come out on: drawn greyed, as a
    /// volume a series still lacks. One dated stays bright under its day.
    var isUnavailable: Bool {
        if case let .edition(edition) = self { return edition.isUnavailable }
        return false
    }

    /// Where it falls in a rail: to be had now — a wish, an edition out —,
    /// then announced for a day, then not to be had yet.
    fileprivate var availabilityRank: Int {
        guard case let .edition(edition) = self, edition.state != .available else { return 0 }
        return edition.announcedDate == nil ? 2 : 1
    }
}

extension Array where Element == WishlistEntry {
    /// What can be had first, then what is announced, then what is not to be
    /// had yet; each group keeps its own order. One rule for a rail and the
    /// "Livres" page its header opens.
    var availableFirst: [WishlistEntry] {
        enumerated()
            .sorted { ($0.element.availabilityRank, $0.offset) < ($1.element.availabilityRank, $1.offset) }
            .map(\.element)
    }
}

extension AwaitedEdition {
    /// Where it was awaited from: the origin the server kept, as a wish's
    /// files it — a friend's shelf, Découvrir, an award, an author, a scan —,
    /// else the reader's own shelf, or a scan for a book on none awaited
    /// before origins were kept.
    var source: WishlistSource {
        if let origin { return origin.source }
        if recommendedBy != nil { return .friend }
        return bookId == nil ? .scan : .library
    }

    /// Not out and not dated: nothing to get, no day to wait for.
    var isUnavailable: Bool { state != .available && announcedDate == nil }

    /// Under its cover on the wishlist, while it is not out: the day it
    /// comes, or that it cannot be had — never the language it is awaited
    /// in. Out, nothing: being out is what a wish normally is.
    var wishlistCaption: String? {
        guard state != .available else { return nil }
        return announcedDate.map(ReleaseDateText.short) ?? String(localized: "Indisponible")
    }

    /// Under an edition out, as under a wish of its rail: the friend it came
    /// from, else the day it was awaited.
    var originCaption: String {
        if source == .friend { return sourceCaption }
        return awaitedAt?.formatted(.dateTime.day().month(.abbreviated)) ?? ""
    }

    /// Where it was awaited from, as its source words it for one book.
    var sourceCaption: String { source.caption(friend: recommendedBy, authors: authors) }

    /// At its foot in the "Livres" mosaic: the day it comes while it is
    /// announced, else — out, or not to be had, the grey says so — the way it
    /// came onto the list, as every other cover there.
    var mosaicCaption: String {
        if state != .available, let announcedDate { return ReleaseDateText.short(announcedDate) }
        return sourceCaption
    }
}

/// A saga of the wishlist: the books wished for or awaited in it.
struct WishlistSeries: Identifiable, Hashable {
    let name: String
    let entries: [WishlistEntry]
    var id: String { name }

    /// Drawn with its first cover, as a saga always is.
    var progress: Dashboard.SeriesProgress {
        let books = entries.map(\.cover)
        let languages = Set(books.compactMap(\.language))
        return Dashboard.SeriesProgress(
            id: "wishlist-\(name)",
            name: name,
            isAudio: books.allSatisfy { $0.format == .audiobook },
            language: languages.count == 1 ? languages.first : nil,
            readCount: 0,
            totalCount: 0,
            coverURL: books.lazy.compactMap(\.coverURL).first
        )
    }

    /// "2 envies", under its name.
    var countLine: String {
        entries.count == 1 ? String(localized: "1 envie") : String(localized: "\(entries.count) envies")
    }
}

/// The books added in one month, as the "Livres" page cuts them.
struct WishlistMonth: Identifiable, Hashable {
    let title: String
    let entries: [WishlistEntry]
    var id: String { title }
}

extension Wishlist {
    /// Every cover of the list, the latest added first.
    var entries: [WishlistEntry] {
        (wishes.map(WishlistEntry.wish) + awaited.map(WishlistEntry.edition))
            .sorted { ($0.addedAt ?? .distantPast) > ($1.addedAt ?? .distantPast) }
    }

    /// The ways the list's books came onto it, in the menu's order.
    var sources: [WishlistSource] {
        let held = Set(entries.map(\.source))
        return WishlistSource.allCases.filter(held.contains)
    }

    /// The list narrowed to one way in; nil keeps every one.
    func narrowed(source: WishlistSource?) -> Wishlist {
        guard let source else { return self }
        return Wishlist(
            wishes: wishes.filter { $0.origin.source == source },
            awaited: awaited.filter { $0.source == source }
        )
    }

    /// The list narrowed to the editions not to be had yet; false keeps it whole.
    func narrowed(unavailable: Bool) -> Wishlist {
        guard unavailable else { return self }
        return Wishlist(wishes: [], awaited: awaited.filter(\.isUnavailable))
    }

    /// The list narrowed to one saga.
    func narrowed(series name: String) -> Wishlist {
        Wishlist(
            wishes: wishes.filter { $0.seriesName == name },
            awaited: awaited.filter { $0.release.series?.name == name }
        )
    }

    /// The sagas on the list, alphabetical.
    var series: [WishlistSeries] {
        Dictionary(grouping: entries.filter { $0.seriesName != nil }) { $0.seriesName ?? "" }
            .map { WishlistSeries(name: $0.key, entries: $0.value) }
            .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    /// The covers by month added, the latest first; those with no date last.
    /// Within a month, what can be had comes first, as in a rail.
    func months(calendar: Calendar = .current) -> [WishlistMonth] {
        cutByMonth().map { WishlistMonth(title: $0.title, entries: $0.entries.availableFirst) }
    }

    private func cutByMonth() -> [WishlistMonth] {
        var months: [WishlistMonth] = []
        for entry in entries {
            let title = entry.addedAt.map {
                $0.formatted(.dateTime.month(.wide).year()).capitalized(with: .current)
            } ?? String(localized: "Plus ancien")
            if let last = months.last, last.title == title {
                months[months.count - 1] = WishlistMonth(title: title, entries: last.entries + [entry])
            } else {
                months.append(WishlistMonth(title: title, entries: [entry]))
            }
        }
        return months
    }
}
