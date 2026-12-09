import Foundation

/// Everything the Home tab asks of the server, as closures: `.live` goes
/// through the APIs, `.preview` answers from the fixtures, and a test builds
/// the one it needs inline.
struct HomeClient: Sendable {
    var dashboard: @Sendable () async throws -> Dashboard
    /// The month's discoveries, read as they stand.
    var discoveries: @Sendable () async throws -> MonthlyDiscoveries
    /// The month's discoveries, made when the month has none yet: the home
    /// asks once the shelf has books and the month's are missing, and asks
    /// again while they are being made.
    var lookUpDiscoveries: @Sendable () async throws -> MonthlyDiscoveries
    var discovery: @Sendable (ReleaseFormat) async throws -> DiscoveryPage
    var awaited: @Sendable (ReleaseFormat) async throws -> [AwaitedEdition]
    var dismissSuggestion: @Sendable (_ id: String, DismissalReason) async throws -> Void
    var stopAwaiting: @Sendable (_ editionId: String) async throws -> Void
    /// A dismissal taken back from the carousel's red thumb.
    var reconsiderSuggestion: @Sendable (_ id: String) async throws -> Void = { _ in }
    var genreInsights: @Sendable () async throws -> GenreInsights
    /// The years read, a cover per book: the statistics page's shelves.
    var readingYears: @Sendable () async throws -> [ReadingYear] = { [] }
    /// The dashboard and the month's discoveries in one request, so the
    /// server reads the library once for both. Nil, or a field in error, and
    /// each is asked alone through `dashboard` and `discoveries`.
    var opening: (@Sendable () async throws -> HomeOpening)? = nil
    /// Both formats' rows and editions awaited in one request, for the same
    /// reason. Nil, or a field in error, and they are asked one by one.
    var releaseSources: (@Sendable () async throws -> HomeReleaseSources)? = nil
    /// A discovery put on the shelf from the carousel: the book's id.
    var addBook: @Sendable (BookDraft) async throws -> String = { _ in "" }
    /// A discovery put on the wishlist from the carousel.
    /// Answers the wish's id, which "Envies" on the discovery's page takes back.
    var wish: @Sendable (BookDraft) async throws -> String = { _ in "" }
    var removeWish: @Sendable (_ wishId: String) async throws -> Void = { _ in }
    /// A book said read by mistake from the carousel, off the shelf again.
    var deleteBook: @Sendable (_ id: String) async throws -> Void = { _ in }
    /// A discovery's edition awaited from the carousel.
    /// A discovery awaited from the home's strip.
    var awaitEdition: @Sendable (BookDraft, ReleaseFormat) async throws -> String = { _, _ in "" }
    /// The book read now, finished from its card.
    var finish: @Sendable (_ bookId: String) async throws -> Void = { _ in }
    /// The books friends recommended that lead the hero. None by default.
    var recommendations: @Sendable () async throws -> [ReceivedRecommendation] = { [] }
    /// A book just finished, recommended to the friends picked under its stars.
    var recommend: @Sendable (_ bookId: String, _ friendIds: [String]) async throws -> [String] = { _, ids in ids }
    /// A recommendation's book onto the pile or among the books read, from
    /// the hero's "+ Ajouter"; answers the reader's new book's id.
    var addRecommended: @Sendable (_ friendId: String, _ bookId: String, CopiedStatus, BookFormat) async throws -> String = { _, _, _, _ in "" }
    /// A recommendation's book wished for from the hero; answers the wish's id.
    var wishRecommended: @Sendable (_ friendId: String, _ bookId: String, _ format: ReleaseFormat) async throws -> String = { _, _, _ in "" }
    /// A recommendation's edition in the app's language awaited from the
    /// hero; answers the awaited edition's id.
    var awaitRecommended: @Sendable (_ friendId: String, _ bookId: String, ReleaseFormat) async throws -> String = { _, _, _ in "" }
    /// A recommendation turned down from the hero's eye, or taken back.
    var dismissRecommendation: @Sendable (_ id: String, _ dismissed: Bool) async throws -> Void = { _, _ in }
    /// The book read now, its page recorded from its card, then moved on when
    /// the reader marked it read or gave it up in the same sheet.
    var recordPage: @Sendable (_ bookId: String, _ page: Int?, ReadingStatus?) async throws -> Void = { _, _, _ in }
    /// The book read now, rated from its card: which marks it read.
    var rate: @Sendable (_ bookId: String, _ stars: Double) async throws -> Void = { _, _ in }
    /// A hero prompt turned down from its closed eye, or taken back.
    var dismissPrompt: @Sendable (HomePrompt, _ dismissed: Bool) async throws -> Void = { _, _ in }
}

extension HomeClient {
    static let live = HomeClient(
        dashboard: { try await HomeAPI.dashboard() },
        discoveries: { try await SuggestionsAPI.monthly(format: .book, lookUp: false) },
        lookUpDiscoveries: { try await SuggestionsAPI.monthly(format: .book, lookUp: true) },
        discovery: { try await DiscoverAPI.discovery(format: $0) },
        awaited: { try await AwaitedAPI.awaited(format: $0) },
        dismissSuggestion: { try await SuggestionsAPI.dismiss(id: $0, reason: $1) },
        stopAwaiting: { try await AwaitedAPI.stop(id: $0) },
        reconsiderSuggestion: { try await SuggestionsAPI.reconsider(id: $0) },
        genreInsights: { try await HomeAPI.genreInsights() },
        readingYears: { try await HomeAPI.readingYears() },
        opening: { try await HomeAPI.opening() },
        releaseSources: { try await HomeAPI.releaseSources() },
        addBook: { try await BookAddition.add($0, source: .discover).id },
        wish: { try await WishlistAPI.wish($0, origin: .discovery).id },
        removeWish: { try await WishlistAPI.remove(id: $0) },
        deleteBook: { try await BookAPI.delete(id: $0) },
        awaitEdition: { try await AwaitedAPI.awaitScanned($0, format: $1, origin: .discovery).id },
        finish: { _ = try await BookAPI.setStatus(id: $0, status: .read) },
        recommendations: { try await RecommendationAPI.received() },
        recommend: { try await RecommendationAPI.recommend(bookId: $0, friendIds: $1) },
        addRecommended: { friendId, bookId, status, format in
            try await FriendsAPI.addBook(friendId: friendId, bookId: bookId, status: status, format: format)
        },
        wishRecommended: { try await WishlistAPI.wish(friendId: $0, bookId: $1, format: $2).id },
        awaitRecommended: { friendId, bookId, format in
            try await AwaitedAPI.awaitEdition(friendId: friendId, bookId: bookId, format: format).id
        },
        dismissRecommendation: { try await RecommendationAPI.dismiss(id: $0, dismissed: $1) },
        recordPage: { id, page, status in
            if let page { _ = try await BookAPI.recordPage(id: id, page: page) }
            if let status { _ = try await BookAPI.setStatus(id: id, status: status) }
        },
        rate: { _ = try await BookAPI.rate(id: $0, stars: $1) },
        dismissPrompt: { try await HomeAPI.dismiss($0, dismissed: $1) }
    )
}

extension HomeClient {
    /// Answers from the fixtures: the dashboard, one saga with a volume
    /// announced, and the month's discoveries.
    static let preview = HomeClient(
        dashboard: { .preview },
        discoveries: { .preview },
        lookUpDiscoveries: { .preview },
        discovery: { format in
            DiscoveryPage(rows: format == .book ? [.preview] : [], authors: [], unwatched: 0, followed: 1)
        },
        awaited: { _ in [] },
        dismissSuggestion: { _, _ in },
        stopAwaiting: { _ in },
        genreInsights: { .preview },
        readingYears: { ReadingYear.preview }
    )
}
