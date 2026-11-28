import Foundation

/// Everything the scan flows ask of the server, as closures: `.live` goes
/// through the APIs, `.preview` answers from fixtures, and a test builds the
/// one it needs inline.
struct ScanClient: Sendable {
    var scan: @Sendable (_ jpeg: Data) async throws -> ScannedBook
    var lookUpLink: @Sendable (String) async throws -> ScannedBook
    var lookUpTitle: @Sendable (String) async throws -> ScannedBook
    /// The books a typed title may name, as the reader types it.
    var searchTitle: @Sendable (String) async throws -> [TitleCandidate]
    var add: @Sendable (BookDraft) async throws -> Book
    var update: @Sendable (_ id: String, BookCorrection) async throws -> Book
    var rate: @Sendable (_ id: String, _ stars: Double) async throws -> Book
    var setFavorite: @Sendable (_ id: String, Bool) async throws -> Book
    /// The editions in the app's language a book in this language and format
    /// may be awaited in.
    var awaitableFormats: @Sendable (BookLanguage, BookFormat) async throws -> [ReleaseFormat]
    var vocabulary: @Sendable () async throws -> BookVocabulary
    var subgenres: @Sendable () async throws -> [String]
    var detectShelf: @Sendable (_ jpeg: Data) async throws -> [DetectedBook]
    /// Saves a ticked book from what its spine printed; spends one scan.
    var addDetected: @Sendable (DetectedBook) async throws -> Book
    /// Scans left, month and granted together; nil when unknown.
    var remainingScans: @Sendable () async -> Int?
    /// Onto the wishlist rather than the shelf: the scan is then over.
    var wish: @Sendable (BookDraft) async throws -> Void = { _ in }
    /// The volumes of the scanned book's saga, held or lacking, for the row
    /// the review draws as a book's page does. None by default.
    var sagaVolumes: @Sendable (_ seriesId: String, BookLanguage?) async throws -> [SeriesStripItem] = { _, _ in [] }
    /// The same row with the saga's catalogue built when nobody had: one
    /// grounded model call, paid once for every reader. None by default.
    var cataloguedSagaVolumes: @Sendable (_ seriesId: String, BookLanguage?, SeriesProposal?) async throws -> [SeriesStripItem] = { _, _, _ in [] }
}

extension ScanClient {
    static let live = ScanClient(
        scan: { try await ScanAPI.scan(jpeg: $0) },
        lookUpLink: { try await ScanAPI.lookUp(link: $0) },
        lookUpTitle: { try await ScanAPI.lookUp(title: $0) },
        searchTitle: { try await ScanAPI.searchTitle($0) },
        add: { try await BookAPI.add($0) },
        update: { try await BookAPI.update(id: $0, correction: $1) },
        rate: { try await BookAPI.rate(id: $0, stars: $1) },
        setFavorite: { try await BookAPI.setFavorite(id: $0, favorite: $1) },
        awaitableFormats: { try await AwaitedAPI.formats(language: $0, format: $1) },
        vocabulary: { try await BookAPI.vocabulary() },
        subgenres: { try await BookAPI.subgenres() },
        detectShelf: { try await ShelfAPI.detect(jpeg: $0) },
        addDetected: { try await ShelfAPI.add($0) },
        remainingScans: { (try? await SubscriptionAPI.quota())?.totalRemaining },
        wish: { try await WishlistAPI.wish($0, origin: .scan) },
        sagaVolumes: { try await BookAPI.sagaVolumes(seriesId: $0, language: $1) },
        cataloguedSagaVolumes: { try await BookAPI.cataloguedSagaVolumes(seriesId: $0, language: $1, proposal: $2) }
    )
}

#if DEBUG
extension ScanClient {
    /// Recognises Dune whatever is sent, adds it, and accepts every write.
    static let preview = ScanClient(
        scan: { _ in .preview },
        lookUpLink: { _ in .preview },
        lookUpTitle: { _ in .preview },
        searchTitle: { _ in [] },
        add: { _ in .preview },
        update: { _, _ in .preview },
        rate: { _, stars in
            var book = Book.preview
            book.rating = stars
            return book
        },
        setFavorite: { _, favorite in
            var book = Book.preview
            book.favorite = favorite
            return book
        },
        awaitableFormats: { _, _ in [.audiobook] },
        vocabulary: { ([], []) },
        subgenres: { [] },
        detectShelf: { _ in ShelfImportFixtures.books },
        addDetected: { _ in .preview },
        remainingScans: { 94 }
    )
}

extension ScannedBook {
    static let preview = ScannedBook(
        recognized: true, title: "Dune", authors: ["Frank Herbert"], genre: .scienceFiction
    )
}
#endif
