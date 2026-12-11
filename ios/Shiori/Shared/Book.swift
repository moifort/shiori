import Foundation

/// Where a book stands for its reader. The cases are ordered as the pile is
/// worked through, which is the order every picker and filter presents.
/// `dropped` is a book stopped for good, the reader not having liked it: it is
/// set from the book's menu rather than the segmented picker, which holds the
/// states a book moves through.
enum ReadingStatus: String, Codable, CaseIterable, Identifiable, Sendable {
    case toRead
    case reading
    case read
    case dropped

    /// The states a book moves through, as the picker offers them.
    static let progression: [ReadingStatus] = [.toRead, .reading, .read]

    var id: String { rawValue }

    var label: String {
        switch self {
        case .toRead: String(localized: "À lire")
        case .reading: String(localized: "En cours")
        case .read: String(localized: "Lu")
        case .dropped: String(localized: "Abandonné")
        }
    }

    /// One symbol per status, used everywhere the status is drawn — the cover
    /// badge, the status picker, the library filter — so a reader learns it once.
    /// Filled, because it names a state rather than an action.
    var symbol: String {
        switch self {
        case .toRead: "bookmark.fill"
        case .reading: "book.fill"
        case .read: "checkmark"
        case .dropped: "hand.thumbsdown.fill"
        }
    }
}

/// What kind of object the reader holds. Drawn stories are split into the three
/// traditions readers shelve apart; `book` covers everything in prose. Paper or
/// screen is not a format: it is `BookMedium`.
enum BookFormat: String, Codable, CaseIterable, Identifiable, Sendable {
    case book
    case audiobook
    case bandeDessinee
    case comic
    case manga

    var id: String { rawValue }

    var label: String {
        switch self {
        case .book: String(localized: "Livre")
        case .audiobook: String(localized: "Livre audio")
        case .bandeDessinee: String(localized: "BD")
        case .comic: String(localized: "Comics")
        case .manga: String(localized: "Manga")
        }
    }

    var symbol: String {
        switch self {
        case .book: "book.closed"
        case .audiobook: "headphones"
        case .bandeDessinee: "text.bubble"
        case .comic: "bolt"
        case .manga: "character.book.closed.ja"
        }
    }
}

/// Where a read book is held: on paper, on a screen, or both — one record either
/// way, since the reader keeps one book, not a paperback and an ebook. A
/// recording is held on neither.
enum BookMedium: String, Codable, CaseIterable, Identifiable, Sendable {
    case print
    case digital

    var id: String { rawValue }

    var label: String {
        switch self {
        case .print: String(localized: "Papier")
        case .digital: String(localized: "Numérique")
        }
    }

    var symbol: String {
        switch self {
        case .print: "book.closed"
        case .digital: "ipad"
        }
    }

    /// The media as the book sheet names them: "Papier · Numérique".
    static func label(of media: [BookMedium]) -> String {
        allCases.filter(media.contains).map(\.label).joined(separator: " · ")
    }
}

/// What a book is about, from the closed list the server holds. Nuance lives in
/// the free subgenres beside it; the object (manga, BD) is the format.
enum BookGenre: String, Codable, CaseIterable, Identifiable, Sendable {
    case fantasy
    case scienceFiction
    case horror
    case crime
    case thriller
    case romance
    case historicalFiction
    case adventure
    case literaryFiction
    case humor
    case poetry
    case drama
    case biography
    case history
    case essay
    case science
    case selfHelp
    case business
    case art
    case cooking
    case travel
    case other

    var id: String { rawValue }

    /// The list a picker offers: by label, in the reader's language, so a genre
    /// is found where the eye expects it rather than where the server declares
    /// it. `other` closes the list, as a catch-all does.
    static var alphabetical: [BookGenre] {
        allCases
            .filter { $0 != .other }
            .sorted { $0.label.localizedStandardCompare($1.label) == .orderedAscending }
            + [.other]
    }

    var label: String {
        switch self {
        case .fantasy: String(localized: "Fantastique")
        case .scienceFiction: String(localized: "Science-fiction")
        case .horror: String(localized: "Horreur")
        case .crime: String(localized: "Polar")
        case .thriller: String(localized: "Thriller")
        case .romance: String(localized: "Romance")
        case .historicalFiction: String(localized: "Roman historique")
        case .adventure: String(localized: "Aventure")
        case .literaryFiction: String(localized: "Littérature")
        case .humor: String(localized: "Humour")
        case .poetry: String(localized: "Poésie")
        case .drama: String(localized: "Théâtre")
        case .biography: String(localized: "Biographie")
        case .history: String(localized: "Histoire")
        case .essay: String(localized: "Essai")
        case .science: String(localized: "Sciences")
        case .selfHelp: String(localized: "Développement personnel")
        case .business: String(localized: "Économie")
        case .art: String(localized: "Art")
        case .cooking: String(localized: "Cuisine")
        case .travel: String(localized: "Voyage")
        case .other: String(localized: "Autre")
        }
    }

    /// The genre under a cover, where a third of the screen leaves about a
    /// hundred points: the three labels wider than that are shortened.
    var shortLabel: String {
        switch self {
        case .scienceFiction: String(localized: "SF")
        case .historicalFiction: String(localized: "Historique")
        case .selfHelp: String(localized: "Dév. perso")
        default: label
        }
    }
}

/// Where a volume sits in a saga. Only `main` belongs to the numbered spine;
/// everything else orbits it and usually carries no number.
enum VolumeKind: String, Codable, CaseIterable, Identifiable, Sendable {
    case main
    case prequel
    case spinOff
    case novella
    case companion

    var id: String { rawValue }

    var label: String {
        switch self {
        case .main: String(localized: "Tome")
        case .prequel: String(localized: "Préquelle")
        case .spinOff: String(localized: "Hors-série")
        case .novella: String(localized: "Nouvelle")
        case .companion: String(localized: "Compagnon")
        }
    }
}

/// Where the reader stands on a saga: not started, working through it, done
/// with it, or set aside. Derived by the server from what they own and, for
/// `unfollowed`, from their own choice, which overrides the rest. Declared in
/// the order a filter lists them: the saga set aside always comes last.
enum SeriesState: String, Codable, CaseIterable, Identifiable, Sendable {
    case notStarted
    case inProgress
    case complete
    case unfollowed

    var label: String {
        switch self {
        case .notStarted: String(localized: "À lire")
        case .inProgress: String(localized: "En cours")
        case .complete: String(localized: "Terminée")
        case .unfollowed: String(localized: "Non suivie")
        }
    }

    var id: String { rawValue }

    /// The state as a section of the Series tab names its sagas.
    var shelfTitle: String {
        switch self {
        case .notStarted: String(localized: "À lire")
        case .inProgress: String(localized: "En cours")
        case .complete: String(localized: "Terminées")
        case .unfollowed: String(localized: "Non suivies")
        }
    }

    /// The same symbols as the reading statuses they mirror; a saga set aside
    /// has no reading status to mirror, and says it is no longer followed:
    /// the bell, as for an awaited edition, since following means being told.
    var symbol: String {
        switch self {
        case .notStarted: ReadingStatus.toRead.symbol
        case .inProgress: ReadingStatus.reading.symbol
        case .complete: ReadingStatus.read.symbol
        case .unfollowed: "bell.slash"
        }
    }
}

/// A book's place in a saga, carried on the book itself so a list can group
/// without fetching a catalogue per row.
struct SeriesMembership: Identifiable, Hashable, Codable, Sendable {
    let id: String
    let name: String
    let volume: Int?
    let kind: VolumeKind
    /// Where the reader files an annex among the saga's annexes, apart from
    /// the volume numbering. Nil on a main volume.
    var annexNumber: Int? = nil

    /// An annex of the saga — prequel, side story, novella, guide — rather
    /// than one of its volumes.
    var isAnnex: Bool { kind != .main }

    /// How the volume announces itself in a section: "Tome 3", or just the kind
    /// when it sits outside the numbering.
    var label: String {
        guard let volume else { return kind.label }
        return "\(kind.label) \(volume)"
    }
}

/// A book as its reader holds it: the public facts and their own judgment on the
/// same record, because the record belongs to the reader rather than the world.
/// Who recommended a book to the reader, and what they said of it, as in
/// Vinarium's "Conseillé par un ami". Either half may be missing, never both.
/// The name is copied from the reader's contacts, never linked to them.
struct BookRecommendation: Hashable, Codable, Sendable {
    var recommenderName: String?
    var comment: String?
}

/// How a book reached the library, recorded once when it was added: the
/// screen, the share or the import it came from. Absent on books added before
/// origins were recorded.
struct BookOrigin: Hashable, Codable, Sendable {
    enum Kind: String, Codable, Sendable, CaseIterable {
        case scan, shelf, search, manual, share, discover, series, author, friend, awaited, kindle, audible,
            goodreads
    }

    var kind: Kind
    /// The friend whose shelf it was taken from, for `.friend`.
    var friendName: String?

    init(_ kind: Kind, friendName: String? = nil) {
        self.kind = kind
        self.friendName = friendName
    }

    /// The tile's value on the book page: "Scan", "Chez Léa", "Audible".
    var label: String {
        switch kind {
        case .scan: String(localized: "Scan")
        case .shelf: String(localized: "Étagère")
        case .search: String(localized: "Recherche")
        case .manual: String(localized: "Saisie")
        case .share: String(localized: "Partage")
        case .discover: String(localized: "Découvrir")
        case .series: String(localized: "Série")
        case .author: String(localized: "Auteur")
        case .friend:
            friendName.map { String(localized: "Chez \($0)") } ?? String(localized: "Chez un ami")
        case .awaited: String(localized: "Guetté")
        case .kindle: "Kindle"
        case .audible: "Audible"
        case .goodreads: "Goodreads"
        }
    }
}

struct Book: Identifiable, Hashable, Codable, Sendable {
    let id: String
    let title: String
    let authors: [String]
    /// The key of each author's page, in the order of `authors`, as the server
    /// folds them. Nil where the book came without them: a row, a cache.
    var authorKeys: [String]?
    var format: BookFormat = .book
    /// Where the reader holds it, paper first. Empty on an audiobook.
    var media: [BookMedium] = [.print]
    var publisher: String?
    var firstPublishedIn: Int?
    /// The year this edition came out, where `firstPublishedIn` dates the work:
    /// an audiobook's recording, which Audible states.
    var editionYear: Int?
    var synopsis: String?
    var genre: BookGenre?
    var subgenres: [String] = []
    var pageCount: Int?
    /// The page the reader last said they reached, typed on the book page.
    /// Nil on an audiobook, whose progress is the player's, and on a book
    /// whose reader never said.
    var currentPage: Int?
    /// How far into the book the server says the reader is, in whole percent
    /// of its pages: a page typed on the book page, or one a Kindle position
    /// stands for. What a row knows of a book's pages, which never carries them.
    var pageProgress: Int?
    /// An audiobook's running time, in whole minutes. Only Audible knows it: a
    /// scanned cover does not say how long the recording is.
    var durationMinutes: Int?
    /// Who reads the recording. Empty on anything but an audiobook, and empty on
    /// an audiobook no Audible import ever named.
    var narrators: [String] = []
    /// The key of each narrator's page, in the order of `narrators`, as the
    /// server folds them. Nil where the book came without them.
    var narratorKeys: [String]?
    /// How far into the recording the Audible player last stopped, in whole
    /// percent. Nil on anything but an audiobook the player opened.
    var listeningProgress: Int?
    /// The recording's page on the reader's Audible store, which the Audible
    /// app claims as a universal link. Nil on anything but an audiobook
    /// imported from Audible, and once the account is unlinked. Only the
    /// book's own screen carries it.
    var audibleURL: URL?
    /// The recording's ASIN, for an audiobook imported from a linked Audible
    /// account: what the Audible player plays. Nil on anything else.
    var audibleAsin: String?
    /// Where the book is bought on amazon.fr, carrying Shiori's Associates
    /// tag: the Kindle title, the edition its ISBN names, or a search. Only
    /// the book's own screen and a friend's carry it.
    var amazonURL: URL?
    var isbn13: String?
    /// The language of this edition. Nil on every book catalogued before the scan
    /// started reading it off the cover, and on any edition in a language the
    /// closed list does not carry.
    var language: BookLanguage?
    var series: SeriesMembership?
    /// A volume not out yet in this edition, as its saga's catalogue in that
    /// language says: out in English, not yet in French. Only the book's own
    /// screen carries it.
    var forthcoming = false
    /// The cover to draw: the reader's own photo, or the publisher's cover found by
    /// ISBN at scan time. Absent for a book added by hand or from a catalogue, and
    /// either may fail to load — both cases get the typographic placeholder.
    var coverURL: URL?
    var status: ReadingStatus
    var rating: Double?
    /// The rating the reader gave the book's saga, lent to the volumes they left
    /// unrated. Kept apart from `rating` so the edit form still knows whether
    /// the book itself was rated.
    var seriesRating: Double?
    /// A book the reader keeps close, independent of the rating: a five-star
    /// novel one never wants to open again and a three-star one kept for what it
    /// meant are both real, and one field cannot say both.
    var favorite: Bool = false
    var note: String?
    /// Who recommended the book, when the reader recorded it. Nil when nobody
    /// was: the server never keeps one that names nobody and says nothing.
    var recommendation: BookRecommendation?
    /// How the book reached the library; nil on books added before it was kept.
    var origin: BookOrigin?
    var hidden: Bool = false
    /// Added from a shelf photo and not described yet: only what the spine
    /// printed, no summary or genre. The page asks for its description when it
    /// opens.
    var awaitingDescription = false
    var addedAt: Date?
    var startedAt: Date?
    var finishedAt: Date?
    /// The date the Library tab files the book under, as the server decides it:
    /// finished, else started, else added. Only the list rows carry it.
    var shelvedAt: Date?
    /// When the book last moved between the pile, the reading, the read and
    /// the dropped: how long a book given up on has been set down. Only the
    /// list rows carry it.
    var statusChangedAt: Date?

    /// The stars a row draws: the book's own rating, else its saga's. A saga
    /// rated as a whole rates each of its unrated volumes, and a rating given
    /// to the book itself always wins.
    var shownRating: Double? { rating ?? seriesRating }

    /// The stars drawn are the saga's, not the book's own: drawn dimmer, so a
    /// judgement given is told from one lent.
    var ratingIsInherited: Bool { rating == nil && seriesRating != nil }

    /// Who reads the recording, as one line. Nil rather than a placeholder: a
    /// book with no narrator draws no line at all, where an author is always
    /// credited to somebody even when nobody knows who.
    var narratorLine: String? {
        narrators.isEmpty ? nil : narrators.joined(separator: ", ")
    }

    /// The running time as a reader says it out loud — "8h12", "47min". Hours
    /// and minutes rather than a bare minute count: nobody hears "492 minutes"
    /// as a length.
    var durationLabel: String? {
        guard let durationMinutes else { return nil }
        let hours = durationMinutes / 60
        let minutes = durationMinutes % 60
        if hours == 0 { return String(localized: "\(minutes)min") }
        if minutes == 0 { return String(localized: "\(hours)h") }
        return String(localized: "\(hours)h\(String(format: "%02d", minutes))")
    }

    /// The listening progress as a tag says it — "42%" — the figure against
    /// its sign: the French format's space would let a narrow tag break it
    /// in two. Nil where there is no progress to tell.
    var listeningProgressLabel: String? {
        listeningProgress.map { "\($0)%" }
    }

    /// How far the player got, where the book still has a way to go: one under
    /// way, or one given up on, which keeps where the reader stopped. Nil on a
    /// book read, which has nothing left, and on one never opened.
    var unfinishedListeningProgress: Int? {
        status == .reading || status == .dropped ? listeningProgress : nil
    }

    /// How far into the book the reader is, in whole percent of its pages,
    /// rounded down as the server rounds it: from the pages where the book
    /// carries them, else the server's figure. Nil without either.
    var readingProgress: Int? {
        guard let currentPage, let pageCount, pageCount > 0 else { return pageProgress }
        return min(100, currentPage * 100 / pageCount)
    }

    /// How far a book under way has got, whatever it is held on: the player's
    /// position for a recording, the pages for anything else. Nil on a book
    /// not under way, and on one whose progress nobody knows: never a "0%"
    /// that is not true.
    var progressUnderWay: Int? {
        guard status == .reading else { return nil }
        return listeningProgress ?? readingProgress
    }

    /// That progress as a cover says it, "60%": the figure against its sign.
    var progressUnderWayLabel: String? {
        progressUnderWay.map { "\($0)%" }
    }

    /// The page reached, where the book still has a way to go: one under way,
    /// or one given up on. Nil on a book read, and on a recording.
    var unfinishedReadingPage: Int? {
        guard format != .audiobook, status == .reading || status == .dropped else { return nil }
        return currentPage
    }

    /// Where the hero's first button opens the page sheet rather than
    /// marking the book read: a book under way the reader turns pages of. A
    /// recording keeps "Marquer lu" and its Audible progress.
    var tracksPages: Bool { format != .audiobook && status == .reading }

    /// Whether this is a library row as the server lists it, fit to open the
    /// book's page on while the record loads. A cover drawn for a strip or a
    /// card — a saga's volume, a tile made up for a release — names no author
    /// and may guess the rest: a page opened on it would say "Auteur inconnu"
    /// of a book whose author is known.
    var isWholeRow: Bool { !authors.isEmpty && shelvedAt != nil }

    /// Authors as one line. Falls back to a placeholder rather than an empty
    /// string so a row never collapses to a bare title with a gap under it.
    var authorLine: String {
        authors.isEmpty ? String(localized: "Auteur inconnu") : authors.joined(separator: ", ")
    }
}

extension [SeriesStripItem] {
    /// Whether the row lists a volume the reader lacks, which only a catalogue
    /// knows of. Held volumes alone are a saga nobody catalogued yet, or one
    /// held whole, whose stored catalogue then answers at once.
    var listsLackingVolume: Bool {
        contains { if case .missing = $0 { true } else { false } }
    }
}

/// One place in a saga's cover strip: a volume the reader owns, or one of the
/// cycle they do not, drawn as a dimmed placeholder.
enum SeriesStripItem: Identifiable, Hashable, Codable, Sendable {
    case owned(Book)
    /// A volume the reader lacks. `number` is its place along the spine, nil
    /// for an unnumbered related work; `forthcoming` marks one not out yet in
    /// the row's edition, and `date` when it comes out there, as precisely as
    /// it was announced. `title` and `coverURL` are the edition's own when the
    /// release watch found them.
    case missing(
        key: String,
        number: Int?,
        title: String,
        forthcoming: Bool,
        date: String? = nil,
        coverURL: URL? = nil
    )

    var id: String {
        switch self {
        case let .owned(book): book.id
        case let .missing(key, _, _, _, _, _): "missing-\(key)"
        }
    }

    /// The saga's spine in order, announced volumes included: each volume
    /// takes the reader's books when they have it — every part of a novel sold
    /// in two, and every format held — and a placeholder when they do not. The
    /// books off the spine are left out, owned or not — a prequel or novella
    /// is not a volume of the cycle, and a saga marked finished would still
    /// show it unread. The strip is the cycle itself and the saga screen lists
    /// the rest. Just the owned volumes when the saga has
    /// no catalogue yet — the saga screen is what builds it, and a scroll
    /// through the tab must not pay for one per row.
    static func strip(
        owned: [Book],
        spine: [Volume],
        currentYear: Int,
        language: BookLanguage? = nil,
        catalogedAt: Date? = nil
    ) -> [SeriesStripItem] {
        guard !spine.isEmpty else { return owned.map { .owned($0) } }
        let datedUpTo = spine.datedUpTo(in: language, catalogedAt: catalogedAt)
        var placed = Set<String>()
        var items: [SeriesStripItem] = []
        for volume in spine {
            let books = owned.filter { !placed.contains($0.id) && volume.matches($0) }
            if !books.isEmpty {
                items += books.map { .owned($0) }
                placed.formUnion(books.map(\.id))
            } else {
                let release = language.flatMap { volume.release(in: $0) }
                // Announced with no date yet, it still has its title and cover there.
                let edition = language.flatMap { volume.edition(in: $0) }
                items.append(.missing(
                    key: volume.id,
                    number: volume.number,
                    title: release?.title ?? edition?.title ?? volume.title,
                    forthcoming: volume.isForthcoming(asOf: currentYear, in: language, datedUpTo: datedUpTo),
                    date: release?.date,
                    coverURL: release?.coverURL ?? edition?.coverURL
                ))
            }
        }
        return items
    }

    /// The row under a book's facts: the strip, then the books held off the
    /// spine — a prequel or a novella the reader owns — whose page also shows
    /// this row and must find itself in it.
    static func sagaRow(
        owned: [Book],
        spine: [Volume],
        currentYear: Int,
        language: BookLanguage? = nil,
        catalogedAt: Date? = nil
    ) -> [SeriesStripItem] {
        let items = strip(
            owned: owned,
            spine: spine,
            currentYear: currentYear,
            language: language,
            catalogedAt: catalogedAt
        )
        let placed = Set(items.map(\.id))
        return items + owned.filter { !placed.contains($0.id) }.map { .owned($0) }
    }
}

/// One entry of a saga catalogue, owned or not. Most of these are books the
/// reader does not own: the catalogue lists what exists in the world, and
/// nothing enters a library until they add it.
struct Volume: Identifiable, Hashable, Codable, Sendable {
    var id: String { "\(kind.rawValue)-\(number.map(String.init) ?? title)" }
    let number: Int?
    let title: String
    let publishedIn: Int?
    let kind: VolumeKind
    /// When the volume came out or comes out in each language the release
    /// watch found it in, with its title and cover there.
    var releases: [VolumeRelease] = []
    /// The volume in every language the release watch found it in, dated or
    /// not: a volume announced with no date yet has its title and cover here
    /// alone, never in `releases`, which counts every entry as dated. Optional
    /// so the snapshots written before it still decode.
    var editions: [VolumeEdition]? = nil

    /// The volume in one edition's language, when the release watch found it.
    func release(in language: BookLanguage) -> VolumeRelease? {
        releases.first { $0.language == language }
    }

    /// The volume in one edition's language, dated or not.
    func edition(in language: BookLanguage) -> VolumeEdition? {
        editions?.first { $0.language == language }
    }

    /// The date that decides for an edition: its own, or without an edition,
    /// the earliest announced to the day in any.
    private func releaseDate(in language: BookLanguage?) -> String? {
        if let language { return release(in: language)?.date }
        return releases.map(\.date).filter { $0.count == 10 }.min()
    }

    /// A volume not out yet in that edition. The edition's own date decides
    /// when the watch found one — a volume out in English can be months away in
    /// French. A volume past `datedUpTo`, the last one the edition has a date
    /// for, is not translated yet: another edition's date never makes it out
    /// there. Else the first date it comes out in any language — a volume not
    /// out anywhere is not out in French either; otherwise the year of first
    /// publication does. Kept in the catalogue on purpose: it is what a release
    /// alert will attach to. The server's rule.
    func isForthcoming(asOf year: Int, in language: BookLanguage? = nil, datedUpTo: Int? = nil) -> Bool {
        if language.flatMap({ release(in: $0) }) == nil, let datedUpTo, let number, number > datedUpTo {
            return true
        }
        let earliest = releases.map(\.date).min { ReleaseDateText.lastDay($0) < ReleaseDateText.lastDay($1) }
        if let date = releaseDate(in: language) ?? earliest { return ReleaseDateText.isUpcoming(date) }
        guard let publishedIn else { return false }
        return publishedIn > year
    }

    /// Whether the volume counts in the saga the reader is measured on: out,
    /// or announced to the day in their edition — a reader up to date whose
    /// next volume comes out on October 8th is waiting for it, not done. The
    /// server's rule, so the ring and the saga's state agree.
    func counts(asOf year: Int, in language: BookLanguage? = nil, datedUpTo: Int? = nil) -> Bool {
        guard isForthcoming(asOf: year, in: language, datedUpTo: datedUpTo) else { return true }
        return releaseDate(in: language)?.count == 10
    }

    /// Whether the reader's book is this volume: the same kind at the same
    /// number, or by title — for an unnumbered related work, and for a book
    /// the reader filed in the saga without a number, which would otherwise
    /// sit apart from the volume it is while that volume shows as missing.
    func matches(_ book: Book) -> Bool {
        let kind = book.series?.kind ?? .main
        guard kind == self.kind else { return false }
        if let number, let held = book.series?.volume { return held == number }
        // A catalogue that titles its volumes after the saga — "One Piece" —
        // tells none of them apart by title.
        if number != nil, let saga = book.series?.name, Self.words(title) == Self.words(saga) { return false }
        return ([title] + releases.map(\.title) + (editions ?? []).map(\.title))
            .contains { Self.sameTitle(book.title, $0) }
    }

    private static func words(_ text: String) -> [String] {
        text.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
            .components(separatedBy: CharacterSet.alphanumerics.inverted)
            .filter { !$0.isEmpty }
    }

    /// One title the other with its subtitle, or the same: "Homo deus" is
    /// "Homo deus : Une brève histoire du futur". Cut at a word, so "Dune"
    /// is not "Dunes".
    private static func sameTitle(_ left: String, _ right: String) -> Bool {
        let (a, b) = (words(left), words(right))
        guard !a.isEmpty, !b.isEmpty else { return false }
        let (short, long) = a.count <= b.count ? (a, b) : (b, a)
        return Array(long.prefix(short.count)) == short
    }
}

extension [Volume] {
    /// When the catalogues began listing only the volumes out in their
    /// edition's language. The server's `EDITION_CATALOGUES_SINCE`.
    static let editionCataloguesSince = Date(timeIntervalSince1970: 1_790_852_400) // 2026-10-01T11:00:00Z

    /// The highest volume the edition has a date for: how far its release
    /// watch dated it. A translation comes out in order, so a volume past it
    /// is not out in that language yet. Only for a catalogue built before the
    /// catalogues of each edition, which listed every edition's volumes: one
    /// built since lists what is out in its own, whatever the watch dated —
    /// Old Boy's four-volume reissue of 2020 against its eight volumes of 2005.
    func datedUpTo(in language: BookLanguage?, catalogedAt: Date? = nil) -> Int? {
        guard let language else { return nil }
        if let catalogedAt, catalogedAt >= Self.editionCataloguesSince { return nil }
        return filter { $0.release(in: language) != nil }.compactMap(\.number).max()
    }
}

/// A volume in one language, as the weekly release watch found it.
struct VolumeRelease: Hashable, Codable, Sendable {
    let language: BookLanguage
    /// `YYYY`, `YYYY-MM` or `YYYY-MM-DD`: as precisely as it was announced.
    let date: String
    let title: String
    let coverURL: URL?
}

/// A volume in one language as the release watch found it, dated or not.
struct VolumeEdition: Hashable, Codable, Sendable {
    let language: BookLanguage
    /// `YYYY`, `YYYY-MM` or `YYYY-MM-DD`; nil while no date is announced.
    let date: String?
    let title: String
    let coverURL: URL?
}

/// The shared catalogue of a saga. A public fact with no reader in it, which is
/// why one fetch serves every reader of that saga.
struct BookSeries: Identifiable, Codable, Sendable {
    /// The edition: the saga in one language, as the server names it.
    let id: String
    /// The language of that edition, which the hero tags when it is not the
    /// reader's own. Nil for a catalogue drawn before the field existed.
    var language: BookLanguage? = nil
    let name: String
    let author: String
    var description: String?
    /// The numbered main volumes, ascending.
    var spine: [Volume] = []
    /// Prequels, spin-offs, novellas and companions — everything off the spine.
    var relatedWorks: [Volume] = []
    /// Drawn from the reader's own count of the volumes rather than from the
    /// world: nobody has catalogued the saga, and they said how many volumes it
    /// has. Their volumes sit at their numbers and the saga's name stands in
    /// for the rest, with no year and no description.
    var isProvisional = false
    /// Nobody had catalogued the saga: only the volumes held, while the AI
    /// builds the catalogue the screen asks for next.
    var isAwaitingCatalogue = false
    /// The saga heard rather than read: its volumes are the ones recorded as
    /// audiobooks, dated by their recordings. The same saga in print is another
    /// saga, under another id.
    var isAudio = false
    /// When the catalogue was built: one built before the catalogues of each
    /// edition is read with `datedUpTo`'s caution.
    var catalogedAt: Date?
}

/// What one reader makes of one saga — never part of the shared catalogue, which
/// is a fact about the world with no reader in it.
///
/// The rating is a judgement of the saga itself and deliberately not the average
/// of the volume ratings: a cycle can be worth more than its books, the shape
/// only showing at the end, or rather less when three good volumes are followed
/// by four that should not exist.
///
/// Held per saga, never per saga and language: the split the library draws by
/// language is about editions on a shelf, and this is about the work.
struct SeriesOpinion: Sendable, Equatable, Codable {
    let seriesId: String
    var rating: Double?
    var favorite: Bool = false
    /// How many volumes the saga has by the reader's own count, for a saga
    /// nobody has catalogued. Nil until they say.
    var volumeCount: Int?
    /// False once the reader set the saga aside as a whole: every edition is
    /// then `unfollowed`, whatever its volumes say. Only the saga — its volumes
    /// keep their own statuses.
    var followed: Bool = true
    /// The editions set aside one by one while the saga as a whole is followed.
    var unfollowedLanguages: [BookLanguage] = []

    /// Whether the reader follows the edition held in `language`. Nil names
    /// no edition — the dashboard's card, which draws them all as one — and
    /// asks about the saga as a whole.
    func follows(_ language: BookLanguage?) -> Bool {
        guard followed else { return false }
        guard let language else { return true }
        return !unfollowedLanguages.contains(language)
    }
}

/// A saga the reader follows. Its identity comes from their own books, not from
/// the catalogue: an Audible import and a book typed by hand both name a saga
/// without describing it, and reading the catalogue first lost every one of them.
struct FollowedSeries: Identifiable, Codable, Sendable {
    /// The edition: a saga held in two languages follows as two rows under two
    /// series ids, as the server names them.
    var id: String { seriesId }

    let seriesId: String
    let name: String
    /// The saga heard rather than read: a reader holding a saga in both formats
    /// follows two sagas, and the headphones tell the two rows apart.
    var isAudio = false
    /// The saga every edition of this one shares, as the server names it: what
    /// tells the rows of one saga in two languages apart from other sagas —
    /// their opinion is one. Never opened. Nil where the row did not carry it.
    var saga: String? = nil
    /// Taken from a volume the reader owns, which is what answers for a saga the
    /// catalogue has never described.
    let author: String?
    /// The language the reader holds these volumes in. Nil on a saga whose
    /// volumes carry no recorded language.
    let language: BookLanguage?
    /// Nil when every owned volume is read and no catalogue says whether more
    /// exist: whether the saga is over is precisely what is unknown then.
    let state: SeriesState?
    /// The genre most of the owned volumes carry. Nil when none of them has one.
    let genre: BookGenre?
    let ownedCount: Int
    /// The latest date any owned volume is shelved on — finished, else started,
    /// else added: what the Series tab is ordered and cut into months by.
    var shelvedAt: Date?
    /// The owned volumes in the order the saga runs, each with its cover and
    /// status. Only the Series tab asks for them — every one costs the server
    /// a signed cover URL — so they are empty anywhere else.
    var volumes: [Book] = []
    /// What the tab's cover strip draws: the owned volumes and, between them,
    /// the published volumes of the cycle the reader does not have, in the
    /// order of the cycle — nothing off it. Just the owned volumes when no
    /// catalogue exists.
    var strip: [SeriesStripItem] = []
    /// Whether the saga had a catalogue when the row was drawn. Without one the
    /// strip is the owned volumes alone, and opening the saga is what builds
    /// it: the tab then asks for the row again on the way back.
    var isCatalogued = false
    /// Nil until the reader says something about the saga. The two rows of a
    /// saga held in two languages carry the same one.
    var opinion: SeriesOpinion?
    /// The next volume announced the reader does not hold, as the server lays
    /// the release watch over the catalogue — the saga screen's release card,
    /// and what "Prochaines sorties" lists. Only the Series tab's rows carry it.
    var announced: DiscoveredVolume?
}
