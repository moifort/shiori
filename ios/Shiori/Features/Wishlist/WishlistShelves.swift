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

    /// Where one book came onto the list, in a word or two: what VoiceOver
    /// reads beside a cover of the "Livres" mosaic, whose foot may say the
    /// genre instead, and what a wish's page says it came from.
    func caption(award: String? = nil) -> String {
        switch self {
        case .library: String(localized: "Bibliothèque")
        case .friend: String(localized: "Un ami")
        case .discovery: String(localized: "Découverte")
        case .award: award ?? String(localized: "Primé")
        case .author: String(localized: "Auteur")
        case .scan: String(localized: "Scanné")
        case .goodreads: "Goodreads"
        }
    }
}

extension Wish {
    /// Where it came onto the list, as its source words it for one book.
    var sourceCaption: String {
        origin.source.caption(award: origin == .award ? originLabel : nil)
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

    /// At its foot in one rail of the list, and in the "Livres" mosaic under
    /// its own way in: what that way in wants to know of it — the friend, the
    /// award, the author, else the genre —, the header saying the rest. An edition announced says its release
    /// day everywhere, in plain white like every foot;
    /// one not to be had yet says what its neighbours say, the grey telling
    /// the rest.
    func foot(in rail: WishlistRail, now: Date = .now, calendar: Calendar = .current) -> WishlistFoot {
        if case let .edition(edition) = self, let date = edition.announcedDate {
            return WishlistFoot(text: ReleaseDateText.short(date))
        }
        let listedDay = listedAt.map { $0.formatted(.dateTime.day().month(.abbreviated)) } ?? ""
        let text: String = switch rail {
        case .recent: addedAt.map { PosterLabel.added($0, now: now, calendar: calendar) } ?? listedDay
        case .available: availableSince.map { PosterLabel.since($0, now: now, calendar: calendar) } ?? listedDay
        case .source(.friend): friendName.map(PileSection.firstName) ?? listedDay
        case .source(.award): awardName ?? listedDay
        case .source(.author): authors.first.map { NewsPersonTile.shortName($0) } ?? listedDay
        case .source(.library), .source(.discovery), .source(.scan), .source(.goodreads): genre?.shortLabel ?? listedDay
        }
        return WishlistFoot(text: text)
    }

    /// Once out, when the reader could have it: an edition's alone.
    private var availableSince: Date? {
        if case let .edition(edition) = self { return edition.availableSince }
        return nil
    }

    /// The day it went on the list: wished for, or awaited.
    private var listedAt: Date? {
        switch self {
        case let .wish(wish): wish.wishedAt
        case let .edition(edition): edition.awaitedAt
        }
    }

    /// The friend it came from, whole name.
    private var friendName: String? {
        switch self {
        case let .wish(wish): wish.origin == .friend ? wish.originLabel : nil
        case let .edition(edition): edition.recommendedBy
        }
    }

    /// The award it won, as "Hugo 2022": kept for a wish only. A wish made
    /// before the year was kept holds the award's whole name, "Prix Hugo",
    /// shortened to "Hugo" to fit the foot.
    private var awardName: String? {
        guard case let .wish(wish) = self, wish.origin == .award, let label = wish.originLabel else { return nil }
        return LiteraryAward.allCases.first { $0.name == label }?.shortName ?? label
    }

    private var authors: [String] {
        switch self {
        case let .wish(wish): wish.authors
        case let .edition(edition): edition.authors
        }
    }

    /// At its foot in the "Livres" mosaic: what the rail of its own way in
    /// says, whatever the page is narrowed to — one rule for both.
    var mosaicFoot: WishlistFoot { foot(in: .source(source)) }

    /// An edition awaited with no day to come out on: drawn greyed, as a
    /// volume a series still lacks. One dated stays bright under its day.
    var isUnavailable: Bool {
        if case let .edition(edition) = self { return edition.isUnavailable }
        return false
    }

    /// To be had now: a wish, or an edition out. What "Disponibles" keeps.
    var isAvailable: Bool { availabilityRank == 0 }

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

    /// Where it stands while it is not out, as VoiceOver reads it beside a
    /// cover: the day it comes, or that it cannot be had — never the
    /// language it is awaited in. Out, nothing: being out is what a wish
    /// normally is.
    var wishlistCaption: String? {
        guard state != .available else { return nil }
        return announcedDate.map(ReleaseDateText.short) ?? String(localized: "Indisponible")
    }
}

/// A rail of the wishlist page, which decides what a cover's foot says.
enum WishlistRail: Hashable, Sendable {
    /// "Récemment ajoutés".
    case recent
    /// "Récemment disponibles".
    case available
    /// One way in's rail.
    case source(WishlistSource)
}

/// What a cover of the wishlist says at its foot.
struct WishlistFoot: Hashable, Sendable {
    let text: String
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

    /// The list narrowed to what can be had now — every wish, the editions
    /// out —, as the "Disponibles" pill asks; false keeps it whole.
    func narrowed(available: Bool) -> Wishlist {
        guard available else { return self }
        return Wishlist(wishes: wishes, awaited: awaited.filter { $0.state == .available })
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
        cutByMonth(calendar: calendar).map { WishlistMonth(title: $0.title, entries: $0.entries.availableFirst) }
    }

    private func cutByMonth(calendar: Calendar) -> [WishlistMonth] {
        var months: [(month: ShelfMonth?, title: String, entries: [WishlistEntry])] = []
        for entry in entries {
            let month = entry.addedAt.map { ShelfMonth($0, calendar: calendar) }
            if let last = months.indices.last, months[last].month == month {
                months[last].entries.append(entry)
            } else {
                let title = entry.addedAt.map {
                    $0.formatted(.dateTime.month(.wide).year()).capitalized(with: .current)
                } ?? String(localized: "Plus ancien")
                months.append((month, title, [entry]))
            }
        }
        return months.map { WishlistMonth(title: $0.title, entries: $0.entries) }
    }
}
