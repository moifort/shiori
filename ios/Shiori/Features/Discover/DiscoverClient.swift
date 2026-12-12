import Foundation

/// Everything the release, award and suggestion pages ask of the server, as closures:
/// `.live` goes through the domain's APIs, `.preview` answers from the
/// fixtures, and a test builds the one it needs inline.
struct DiscoverClient: Sendable {
    var discovery: @Sendable (ReleaseFormat) async throws -> DiscoveryPage
    var awaited: @Sendable (ReleaseFormat) async throws -> [AwaitedEdition]
    var stopAwaiting: @Sendable (_ editionId: String) async throws -> Void
    /// Awaits a book not in the library, and answers with the edition the
    /// server now watches.
    var awaitEdition: @Sendable (BookDraft, ReleaseFormat, Wish.Origin) async throws -> AwaitedEdition
    /// What a book not in the library offers to await, and what of it is
    /// awaited already. Asks nothing of the web. Nothing by default.
    var editionOffer: @Sendable (BookDraft) async throws -> EditionOffer = { _ in EditionOffer() }
    var dismissSuggestion: @Sendable (_ id: String, DismissalReason) async throws -> Void
    /// The release a list showed, described for its page by the server.
    var describe: @Sendable (ReleaseItem) async throws -> Release
    /// Onto the pile, through the one "look up, then add" use case.
    var addBook: @Sendable (BookDraft) async throws -> Void
    /// A suggestion put on the shelf from its page: the book's id.
    var addSuggestion: @Sendable (BookDraft) async throws -> String = { _ in "" }
    /// Onto the wishlist, with where it was seen and what labels it.
    /// Answers the wish's id, which "Envies" tapped again takes back.
    var wish: @Sendable (BookDraft, Wish.Origin, _ label: String?) async throws -> String = { _, _, _ in "" }
    /// A wish taken back, from "Envies" tapped again.
    var removeWish: @Sendable (_ wishId: String) async throws -> Void = { _ in }
    /// A book said read by mistake from its suggestion, off the shelf again.
    var deleteBook: @Sendable (_ id: String) async throws -> Void = { _ in }
    /// A dismissal taken back from the red thumb.
    var reconsiderSuggestion: @Sendable (_ id: String) async throws -> Void = { _ in }
    /// An award winner turned down, the novel in every format.
    var dismissWinner: @Sendable (_ key: String) async throws -> Void = { _ in }
    /// The same taken back from the red thumb.
    var reconsiderWinner: @Sendable (_ key: String) async throws -> Void = { _ in }
    /// A saga's recording through the reader's Audible account.
    var addAudibleVolume: @Sendable (_ seriesId: String, _ volume: Int) async throws -> String
    /// Whether nothing can reach the reader: the system said no, or every
    /// alert is off.
    var alertsSilenced: @Sendable () async -> Bool
    /// The volumes of a saga, held or lacking, for the row on a book to
    /// come's page. None by default: a preview that draws no saga leaves it.
    var sagaVolumes: @Sendable (_ seriesId: String, BookLanguage?) async throws -> [SeriesStripItem] = { _, _ in [] }
    /// The same row with the saga's catalogue built when nobody had: one
    /// grounded model call, paid once for every reader. None by default.
    var cataloguedSagaVolumes: @Sendable (_ seriesId: String, BookLanguage?, SeriesProposal?) async throws -> [SeriesStripItem] = { _, _, _ in [] }
    /// A saga's alerts on or off: the bell on its volume announced.
    var setSagaFollowed: @Sendable (_ seriesId: String, Bool) async throws -> Void = { _, _ in }
    /// The reader's own copy an edition is awaited of, for its saga.
    var book: @Sendable (_ bookId: String) async throws -> Book? = { _ in nil }
}

extension DiscoverClient {
    static let live = DiscoverClient(
        discovery: { try await DiscoverAPI.discovery(format: $0) },
        awaited: { try await AwaitedAPI.awaited(format: $0) },
        stopAwaiting: { try await AwaitedAPI.stop(id: $0) },
        awaitEdition: { try await AwaitedAPI.awaitScanned($0, format: $1, origin: $2) },
        editionOffer: { try await AwaitedAPI.offer(draft: $0) },
        dismissSuggestion: { try await SuggestionsAPI.dismiss(id: $0, reason: $1) },
        describe: { try await ReleaseAPI.describe($0) },
        addBook: { _ = try await BookAddition.add($0, source: .discover) },
        addSuggestion: { try await BookAddition.add($0, source: .discover).id },
        wish: { try await WishlistAPI.wish($0, origin: $1, label: $2).id },
        removeWish: { try await WishlistAPI.remove(id: $0) },
        deleteBook: { try await BookAPI.delete(id: $0) },
        reconsiderSuggestion: { try await SuggestionsAPI.reconsider(id: $0) },
        dismissWinner: { try await AwardsAPI.dismiss(key: $0) },
        reconsiderWinner: { try await AwardsAPI.reconsider(key: $0) },
        addAudibleVolume: { seriesId, volume in
            let book = try await SeriesAPI.addAudibleVolume(seriesId: seriesId, volume: volume)
            track(.bookAdded(source: .discover))
            return book.id
        },
        alertsSilenced: {
            // The system already blocks every alert: no need to ask the server.
            if await PushRegistrar.shared.authorizationStatus() == .denied {
                return true
            }
            let settings = try? await NotificationsAPI.settings()
            return settings?.enabled.isEmpty ?? false
        },
        sagaVolumes: { try await BookAPI.sagaVolumes(seriesId: $0, language: $1) },
        cataloguedSagaVolumes: { try await BookAPI.cataloguedSagaVolumes(seriesId: $0, language: $1, proposal: $2) },
        setSagaFollowed: { _ = try await SeriesAPI.setFollowed(seriesId: $0, followed: $1) },
        book: { try await BookAPI.book(id: $0) }
    )

    static let preview = DiscoverClient(
        discovery: { DiscoveryFeed.preview.page($0) },
        awaited: { DiscoveryFeed.preview.awaited[$0] ?? [] },
        stopAwaiting: { _ in },
        awaitEdition: { draft, format, _ in .pending(format: format, of: draft) },
        editionOffer: { draft in EditionOffer(formats: draft.format == .audiobook ? [] : [.audiobook]) },
        dismissSuggestion: { _, _ in },
        describe: { _ in .preview },
        addBook: { _ in },
        addAudibleVolume: { _, _ in "" },
        alertsSilenced: { false }
    )
}
