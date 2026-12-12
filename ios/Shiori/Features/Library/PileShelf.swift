import Foundation

/// A book of the pile's "Livres": every section that holds it, in the
/// screen's order, and the prize "Primés" names it with.
struct PileShelfEntry: Identifiable, Hashable, Sendable {
    let book: Book
    var kinds: [PileSectionKind]
    var award: AwardMention?

    var id: String { book.id }

    /// What its cover says at its foot, as the wish list's mosaic names where
    /// each wish came from: where the book came from — "Scan", "Kindle",
    /// "Chez Léa" —, whatever the menu picked. Never a date, the months give
    /// it. Nothing on a book added before origins were kept.
    var originCaption: String { book.origin?.label ?? "" }

    /// What its cover says at its foot: how far a book under way has got,
    /// "60%", as the library's mosaic says it; else where it came from.
    var footCaption: String { book.progressUnderWayLabel ?? originCaption }
}

/// A month of the pile's "Livres", the books added in it.
struct PileShelfMonth: Identifiable, Hashable {
    let title: String
    let entries: [PileShelfEntry]
    var id: String { title }
}

extension PileSectionKind {
    /// The reasons the menu of the pile's "Livres" offers, in its order.
    /// "Récemment ajoutés" is not one: it is the whole pile, "Toutes".
    static let shelfReasons: [PileSectionKind] = [
        .toFinish, .nextVolume, .recommended, .favoriteAuthors, .favoriteNarrators, .awarded, .newAuthors,
    ]

    /// The reason as the menu names it: the server's "La suite" is what the
    /// pile's page calls "Séries à continuer".
    var shelfTitle: String {
        self == .nextVolume ? String(localized: "Séries à continuer") : title
    }
}

extension Pile {
    /// Every book of the pile and of those in progress, once, the one added
    /// last first, with the sections that hold it.
    var shelfEntries: [PileShelfEntry] {
        var order: [String] = []
        var byId: [String: PileShelfEntry] = [:]
        for section in sections {
            for pick in section.picks {
                if var entry = byId[pick.book.id] {
                    if !entry.kinds.contains(section.kind) { entry.kinds.append(section.kind) }
                    if entry.award == nil { entry.award = pick.award }
                    byId[pick.book.id] = entry
                } else {
                    order.append(pick.book.id)
                    byId[pick.book.id] = PileShelfEntry(book: pick.book, kinds: [section.kind], award: pick.award)
                }
            }
        }
        return order.compactMap { byId[$0] }
            .sorted { ($0.book.shelvedAt ?? .distantPast) > ($1.book.shelvedAt ?? .distantPast) }
    }
}

extension [PileShelfEntry] {
    /// The books of one reason and one genre; nil keeps them all.
    func narrowed(kind: PileSectionKind?, genre: BookGenre?) -> [PileShelfEntry] {
        filter { entry in
            (kind == nil || entry.kinds.contains(kind!)) && (genre == nil || entry.book.genre == genre)
        }
    }

    /// The reasons these books are offered for, in the menu's order.
    var reasons: [PileSectionKind] {
        PileSectionKind.shelfReasons.filter { kind in contains { $0.kinds.contains(kind) } }
    }

    /// The genres of these books, in alphabetical order.
    var genres: [BookGenre] {
        let held = Set(compactMap(\.book.genre))
        return BookGenre.alphabetical.filter(held.contains)
    }

    /// The books under the month each was added in, the latest first; a book
    /// with no date under "Plus ancien", last.
    func months() -> [PileShelfMonth] {
        let calendar = Calendar.current
        var months: [(month: ShelfMonth?, title: String, entries: [PileShelfEntry])] = []
        for entry in self {
            let month = entry.book.shelvedAt.map { ShelfMonth($0, calendar: calendar) }
            if let last = months.indices.last, months[last].month == month {
                months[last].entries.append(entry)
            } else {
                let title = entry.book.shelvedAt.map {
                    $0.formatted(.dateTime.month(.wide).year()).capitalized(with: .current)
                } ?? String(localized: "Plus ancien")
                months.append((month, title, [entry]))
            }
        }
        return months.map { PileShelfMonth(title: $0.title, entries: $0.entries) }
    }
}

extension FollowedSeries {
    /// What the card says on the pile's "Séries": the volume to read next,
    /// "Tome 7 à lire", or the one to add when the reader lacks it.
    var upNextTag: String? {
        switch nextVolume {
        case let .owned(book):
            guard let number = book.series?.volume else { return String(localized: "À lire") }
            return String(localized: "Tome \(number) à lire")
        case let .missing(number, _, _, _):
            guard let number else { return String(localized: "À ajouter") }
            return String(localized: "Tome \(number) à ajouter")
        case nil:
            return nil
        }
    }
}
