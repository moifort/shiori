import Apollo
import ApolloAPI
import Foundation
import SwiftUI

extension Notification.Name {
    /// An edition was awaited or no longer is: Découvrir's strip and a book's
    /// page redraw. Apart from the library's own notice, which would reload
    /// every list for a change none of them shows.
    static let shioriAwaitedEditionsDidChange = Notification.Name("ShioriAwaitedEditionsDidChange")
}

/// Where an edition the reader awaits stands.
enum AwaitedState: String, Codable, Sendable, Hashable {
    /// The web has found nothing of it yet.
    case unannounced
    /// Found, but not out: announced for a date, or for none yet.
    case announced
    /// Out: a printed edition past its date, a recording once Audible
    /// confirmed it.
    case available
}

/// A book the reader waits to see come out in the language of their app, in
/// one format: translated into print, or recorded. The server searches the web
/// for it once a week and pushes an alert the day it is out; it stops being
/// awaited on its own once the library holds it — the Audible sync bringing it
/// in, or the reader adding it.
struct AwaitedEdition: Identifiable, Hashable, Codable, Sendable {
    let id: String
    let format: ReleaseFormat
    /// The edition as every list and its page draw it.
    var release: Release
    /// When the reader started awaiting it.
    let awaitedAt: Date?
    /// The book it was awaited from, on its owner's shelf. Nil for one awaited
    /// from a scan's review without being added.
    let bookId: String?
    /// The reader's own id for their copy, a friend's for theirs.
    let ownerId: String
    /// The first name of the friend it was awaited at: who recommended it.
    /// Nil for one awaited from the reader's own shelf or a scan.
    var recommendedBy: String? = nil
    /// The last time something new was seen of it: found announced or dated,
    /// or out on its day. Read by Android until its port; iOS files it by
    /// `awaitedAt` and `availableSince`.
    var seenAt: Date? = nil
    /// Once out, when it became one the reader could have — the latest of the
    /// day it was awaited, its release and the alert that told them — as the
    /// server decides it: what "Récemment disponibles" orders it by.
    var availableSince: Date? = nil
    /// Where it was awaited from, as a wish names it: a friend's shelf,
    /// Découvrir, an award, an author, a scan. Nil for one awaited from the
    /// reader's own shelf, or from no shelf before the server kept it.
    var origin: Wish.Origin? = nil
    /// Whether the reader hearted one of its authors, as the server says:
    /// the edition is then a favourite author's news too.
    var favoriteAuthor: Bool? = nil

    var state: AwaitedState { release.state }
    /// Its title in the language awaited once found, else the original's.
    var title: String { release.title }
    var originalTitle: String { release.originalTitle }
    var originalLanguage: BookLanguage? { release.originalLanguage }
    var authors: [String] { release.authors }
    /// `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. Nil until found, and for an edition
    /// announced with no date.
    var date: String? { release.date }
    var coverURL: URL? { release.coverURL }
    /// Where to get it: the recording on Audible, the printed edition on
    /// Amazon. Nil until a store confirmed it.
    var storeURL: URL? { release.storeURL }

    /// Under a cover, in a strip: out, when it comes, or that nothing is
    /// announced.
    var caption: String {
        switch state {
        case .available: String(localized: "Disponible")
        case .announced: date.map(ReleaseDateText.short) ?? String(localized: "Annoncé")
        case .unannounced: String(localized: "Pas annoncé")
        }
    }

    /// Under a title, in a row: where it stands, in a sentence.
    var stateLine: String {
        switch state {
        case .available:
            date.map { String(localized: "Sorti \(ReleaseDateText.phrase($0))") }
                ?? String(localized: "Disponible")
        case .announced:
            date.map(ReleaseDateText.coming) ?? String(localized: "Annoncé, sans date")
        case .unannounced:
            String(localized: "Pas encore annoncé")
        }
    }

    /// Green once out, orange while announced — as Découvrir draws what is
    /// coming — and the secondary grey while nothing is.
    var stateTint: Color? {
        switch state {
        case .available: .green
        case .announced: .orange
        case .unannounced: nil
        }
    }

    /// Drawn as the Books tab draws a book, the headphones on a recording's
    /// cover: on its tile and on its page alike.
    var cover: Book { release.book(id: "awaited-\(id)") }
}

extension AwaitedEdition {
    /// An edition known only by what a page or a fixture says of it: nothing
    /// described yet.
    init(
        id: String,
        format: ReleaseFormat,
        state: AwaitedState,
        title: String,
        originalTitle: String,
        originalLanguage: BookLanguage?,
        authors: [String],
        date: String?,
        coverURL: URL?,
        storeURL: URL?,
        awaitedAt: Date?,
        bookId: String?,
        ownerId: String
    ) {
        self.init(
            id: id,
            format: format,
            release: Release(
                key: id,
                title: title,
                originalTitle: originalTitle,
                authors: authors,
                releaseFormat: format,
                originalLanguage: originalLanguage,
                state: state,
                date: date,
                coverURL: coverURL,
                storeURL: storeURL
            ),
            awaitedAt: awaitedAt,
            bookId: bookId,
            ownerId: ownerId
        )
    }
}

/// What a book's page offers to await: its edition in the app's language, in
/// each format it may be awaited in, and the ones already awaited.
struct EditionOffer: Sendable, Equatable {
    var formats: [ReleaseFormat] = []
    var awaited: [AwaitedEdition] = []

    /// The formats not awaited yet: what the page's actions offer.
    var awaitable: [ReleaseFormat] {
        formats.filter { format in !awaited.contains { $0.format == format } }
    }
}

extension AwaitedEdition {
    /// What a page shows the moment the reader asks to await an edition, while
    /// the server looks it up on the web behind their back: nothing announced
    /// yet. The server's answer replaces it.
    static func pending(format: ReleaseFormat, of book: Book) -> AwaitedEdition {
        AwaitedEdition(
            id: "pending-\(book.id)-\(format.rawValue)",
            format: format,
            state: .unannounced,
            title: book.title,
            originalTitle: book.title,
            originalLanguage: nil,
            authors: book.authors,
            date: nil,
            coverURL: nil,
            storeURL: nil,
            awaitedAt: .now,
            bookId: book.id,
            ownerId: ""
        )
    }

    /// The tile Découvrir draws the moment a scan's review asks to await a
    /// book it left out of the library: the scanned cover, nothing announced
    /// yet, until the server's answer takes its place.
    static func pending(format: ReleaseFormat, of draft: BookDraft) -> AwaitedEdition {
        AwaitedEdition(
            id: "pending-\(UUID().uuidString)",
            format: format,
            state: .unannounced,
            title: draft.title,
            originalTitle: draft.title,
            originalLanguage: draft.language,
            authors: draft.authors,
            date: nil,
            coverURL: draft.coverURL,
            storeURL: nil,
            awaitedAt: .now,
            bookId: nil,
            ownerId: ""
        )
    }
}

extension AwaitedEdition {
    /// Whether it can be put on the pile: once found, out or announced. An
    /// edition nobody announced yet is no book to add.
    var isAddable: Bool { state != .unannounced }

    /// What adding it to the pile sends: the page as shown, described or not,
    /// filed in the saga of the reader's copy. No language: the edition is
    /// awaited in the app's, which the server takes when none is said.
    func draft(from shown: Book) -> BookDraft {
        var draft = BookDraft(title: shown.title, authors: shown.authors)
        draft.format = format == .audiobook ? .audiobook : shown.format
        draft.genre = shown.genre
        draft.subgenres = shown.subgenres
        draft.synopsis = shown.synopsis
        draft.publisher = shown.publisher
        draft.firstPublishedIn = shown.firstPublishedIn
        draft.pageCount = shown.pageCount
        draft.isbn13 = shown.isbn13
        draft.series = shown.series
        draft.coverURL = shown.coverURL
        draft.status = .toRead
        draft.origin = BookOrigin(.awaited)
        return draft
    }

    /// The day it comes, while it is still to come: the calendar leaf in the
    /// corner of its page.
    var announcedDate: String? {
        guard state == .announced, let date, ReleaseDateText.isUpcoming(date) else { return nil }
        return date
    }

    /// Where it stands, under the author on its page — unless the calendar
    /// leaf in the corner says it already.
    var pageState: BookState? {
        announcedDate == nil ? BookState(text: stateLine, tint: stateTint ?? .gray) : nil
    }
}

extension ReleaseFormat {
    /// The action that awaits a book's edition in this format, in a menu
    /// with no format sections — a book the reader holds. In a "+ Ajouter"
    /// section it reads "Ajouter aux envies".
    var awaitLabel: String {
        switch self {
        case .book: String(localized: "Guetter la traduction")
        case .audiobook: String(localized: "Guetter la sortie audio")
        }
    }

    /// Giving that await up, in the same menu.
    var stopAwaitLabel: String {
        switch self {
        case .book: String(localized: "Ne plus guetter la traduction")
        case .audiobook: String(localized: "Ne plus guetter la sortie audio")
        }
    }

    /// The format an edition is awaited in, over its title on a book's page.
    var awaitedTitle: String {
        switch self {
        case .book: String(localized: "Bientôt en FR")
        case .audiobook: String(localized: "Bientôt en audio")
        }
    }

    /// The store an edition out in this format is sold in, on its tag.
    var storeName: String {
        switch self {
        case .book: "Amazon"
        case .audiobook: "Audible"
        }
    }

    /// The colour of that store's tag: Audible's orange, the neutral grey for
    /// Amazon.
    var storeTint: Color? {
        switch self {
        case .book: nil
        case .audiobook: .audible
        }
    }
}

enum AwaitedAPI {
    /// Awaiting looks the edition up on the web at once when nobody did: a
    /// grounded call, given what a saga's first look is given.
    private static let awaitTimeout: TimeInterval = 60

    static func awaited(format: ReleaseFormat) async throws -> [AwaitedEdition] {
        #if DEBUG
        if Showcase.isOn {
            return []
        }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.AwaitedEditionsQuery(format: .case(format.graphQL))
        )
        return data.awaitedEditions.map { AwaitedEdition(fields: $0.fragments.awaitedEditionFields) }
    }

    /// What the page of one of the reader's own books offers. Nil for a book
    /// that is no longer theirs.
    static func offer(bookId: String) async throws -> EditionOffer? {
        #if DEBUG
        if Showcase.isOn {
            return nil
        }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.BookEditionOfferQuery(bookId: bookId)
        )
        return data.bookEditionOffer.map { EditionOffer(fields: $0.fragments.editionOfferFields) }
    }

    /// The formats a book not added yet — the one a scan proposes — may be
    /// awaited in once added.
    static func formats(language: BookLanguage, format: BookFormat) async throws -> [ReleaseFormat] {
        #if DEBUG
        if Showcase.isOn {
            return []
        }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.DraftEditionFormatsQuery(
                language: LibraryAPI.graphQLLanguage(language),
                format: LibraryAPI.graphQLFormat(format)
            )
        )
        return data.draftEditionFormats.compactMap { format -> ReleaseFormat? in
            switch format.value {
            case .book: return .book
            case .audiobook: return .audiobook
            case nil: return nil
            }
        }
    }

    /// What a book not added yet may be wished for in: the book, and its
    /// recording once the release watch found it.
    static func wishableFormats(title: String, author: String, language: BookLanguage, format: BookFormat) async throws -> [ReleaseFormat] {
        #if DEBUG
        if Showcase.isOn {
            return [.book]
        }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.DraftWishableFormatsQuery(
                title: title,
                author: author,
                language: LibraryAPI.graphQLLanguage(language),
                format: LibraryAPI.graphQLFormat(format)
            )
        )
        return data.draftWishableFormats.compactMap { format -> ReleaseFormat? in
            switch format.value {
            case .book: return .book
            case .audiobook: return .audiobook
            case nil: return nil
            }
        }
    }

    /// What the page of a friend's book offers. Nil for a book that is not
    /// shared with the reader.
    static func offer(friendId: String, bookId: String) async throws -> EditionOffer? {
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.FriendBookEditionOfferQuery(userId: friendId, bookId: bookId)
        )
        return data.friendBookEditionOffer.map { EditionOffer(fields: $0.fragments.editionOfferFields) }
    }

    static func awaitEdition(bookId: String, format: ReleaseFormat) async throws -> AwaitedEdition {
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            mutation: ShioriGraphQL.AwaitBookEditionMutation(
                bookId: bookId,
                format: .case(format.graphQL)
            ),
            requestTimeout: awaitTimeout,
            changesLibrary: false
        )
        await announce()
        return AwaitedEdition(fields: data.awaitBookEdition.fragments.awaitedEditionFields)
    }

    static func awaitEdition(
        friendId: String,
        bookId: String,
        format: ReleaseFormat
    ) async throws -> AwaitedEdition {
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            mutation: ShioriGraphQL.AwaitFriendBookEditionMutation(
                userId: friendId,
                bookId: bookId,
                format: .case(format.graphQL)
            ),
            requestTimeout: awaitTimeout,
            changesLibrary: false
        )
        await announce()
        return AwaitedEdition(fields: data.awaitFriendBookEdition.fragments.awaitedEditionFields)
    }

    /// Awaits a book a scan proposed, from its review, without adding it to
    /// the library.
    static func awaitScanned(
        _ draft: BookDraft,
        format: ReleaseFormat,
        origin: Wish.Origin
    ) async throws -> AwaitedEdition {
        #if DEBUG
        // The showcase reaches no server: the edition is awaited, nothing
        // announced yet.
        if Showcase.isOn {
            return .pending(format: format, of: draft)
        }
        #endif
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            mutation: ShioriGraphQL.AwaitScannedEditionMutation(
                book: scannedInput(draft),
                format: .case(format.graphQL),
                origin: .some(.case(origin.graphQL))
            ),
            requestTimeout: awaitTimeout,
            changesLibrary: false
        )
        await announce()
        return AwaitedEdition(fields: data.awaitScannedEdition.fragments.awaitedEditionFields)
    }

    /// What the page of a book nobody here holds — a volume a saga lacks, a
    /// wish — offers to await, and what of it is awaited already. Asks
    /// nothing of the web: awaiting does.
    static func offer(draft: BookDraft) async throws -> EditionOffer {
        #if DEBUG
        // The showcase's books are printed: their recording, as the
        // server's rule offers it.
        if Showcase.isOn {
            return EditionOffer(formats: draft.format == .audiobook ? [] : [.audiobook])
        }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.DraftEditionOfferQuery(book: scannedInput(draft))
        )
        return EditionOffer(fields: data.draftEditionOffer.fragments.editionOfferFields)
    }

    /// A book on no shelf as the server takes it to await.
    private static func scannedInput(_ draft: BookDraft) -> ShioriGraphQL.ScannedBookInput {
        ShioriGraphQL.ScannedBookInput(
            authors: GraphQLHelpers.graphQLNullable(draft.authors.isEmpty ? nil : draft.authors),
            coverUrl: GraphQLHelpers.graphQLNullable(draft.coverURL?.absoluteString),
            format: LibraryAPI.graphQLFormat(draft.format),
            genre: GraphQLHelpers.graphQLNullable(draft.genre.map(LibraryAPI.graphQLGenre)),
            language: GraphQLHelpers.graphQLNullable(draft.language.map(LibraryAPI.graphQLLanguage)),
            series: GraphQLHelpers.graphQLNullable(
                draft.series.map { membership in
                    ShioriGraphQL.SeriesPlacementInput(
                        name: membership.name,
                        volume: GraphQLHelpers.graphQLNullable(membership.volume)
                    )
                }
            ),
            title: draft.title
        )
    }

    static func stop(id: String) async throws {
        _ = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            mutation: ShioriGraphQL.StopAwaitingEditionMutation(id: id),
            changesLibrary: false
        )
        await announce(stopped: id)
    }

    /// `stopped` names the edition no longer awaited, sent as the notice's
    /// object: a list holding it drops it at once, before its reload answers.
    private static func announce(stopped: String? = nil) async {
        await MainActor.run {
            NotificationCenter.default.post(name: .shioriAwaitedEditionsDidChange, object: stopped)
        }
    }
}

extension AwaitedEdition {
    init(fields: ShioriGraphQL.AwaitedEditionFields) {
        self.init(
            id: fields.id,
            format: fields.format.value == .audiobook ? .audiobook : .book,
            release: Release(fields: fields.release.fragments.releaseFields),
            awaitedAt: GraphQLHelpers.parseISO8601(fields.awaitedAt),
            bookId: fields.sourceBookId,
            ownerId: fields.ownerId,
            recommendedBy: fields.recommendedBy,
            seenAt: fields.seenAt.flatMap(GraphQLHelpers.parseISO8601),
            availableSince: fields.availableSince.flatMap(GraphQLHelpers.parseISO8601),
            origin: fields.origin.flatMap { origin -> Wish.Origin? in
                switch origin.value {
                case .friend: .friend
                case .discovery: .discovery
                case .award: .award
                case .author: .author
                case .scan: .scan
                case .goodreads: .goodreads
                case nil: nil
                }
            },
            favoriteAuthor: fields.favoriteAuthor
        )
    }
}

private extension EditionOffer {
    init(fields: ShioriGraphQL.EditionOfferFields) {
        self.init(
            formats: fields.formats.compactMap { format -> ReleaseFormat? in
                switch format.value {
                case .book: return .book
                case .audiobook: return .audiobook
                case nil: return nil
                }
            },
            awaited: fields.awaited.map { AwaitedEdition(fields: $0.fragments.awaitedEditionFields) }
        )
    }
}
