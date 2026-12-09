import Foundation

/// A book a friend finished and recommended to the reader, as the home screen
/// leads with it: only the catalogue facts of their copy, who sent it and
/// when. The server says which still lead: not taken up, not turned down,
/// sent within thirty days.
struct ReceivedRecommendation: Identifiable, Hashable, Codable, Sendable {
    let id: String
    let sentAt: Date
    let friendId: String
    let friendName: String
    var avatarHero: AvatarHero?
    var avatarColor: AvatarColor?
    /// The friend's copy, which the book page opens.
    let bookId: String
    let title: String
    let authors: [String]
    let format: BookFormat
    var language: BookLanguage?
    var seriesName: String?
    var volume: Int?
    let coverURL: URL?
    var inLibrary = false
    var wished = false
    /// The formats its edition in the app's language may be awaited in, as
    /// the page of the friend's book offers them: the server's rule.
    var awaitableFormats: [ReleaseFormat] = []
    /// The formats it may be wished for in: its recording only once that
    /// recording exists, out or announced — the server's rule.
    var wishableFormats: [ReleaseFormat] = [.book]

    var avatar: AccountAvatar {
        if let avatarHero { return .hero(avatarHero) }
        if let avatarColor { return .tinted(avatarColor) }
        return .initials
    }

    /// Drawn as the Books tab draws a book, the headphones on a recording.
    var cover: Book {
        Book(
            id: "recommended-\(id)", title: title, authors: authors, format: format,
            coverURL: coverURL, status: .toRead
        )
    }
}

/// What the reader asks of the server about recommendations: send one, see
/// whom a book went to, and the ones received.
enum RecommendationAPI {
    /// Recommends one of the reader's books to some friends; answers the
    /// friends it went to now — one who had it already is skipped.
    @discardableResult
    static func recommend(bookId: String, friendIds: [String]) async throws -> [String] {
        #if DEBUG
        if Showcase.isOn { return friendIds }
        #endif
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            mutation: ShioriGraphQL.RecommendBookMutation(bookId: bookId, friendIds: friendIds),
            changesLibrary: false
        )
        return data.recommendBook
    }

    /// The friends a book of the reader's went to already.
    static func recommendedTo(bookId: String) async throws -> [String] {
        #if DEBUG
        if Showcase.isOn { return [] }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.BookRecommendedToQuery(bookId: bookId)
        )
        return data.bookRecommendedTo
    }

    /// The books friends recommended that the home screen leads with, the
    /// latest first.
    static func received() async throws -> [ReceivedRecommendation] {
        #if DEBUG
        if Showcase.isOn { return Showcase.isLibraryEmpty ? [] : Showcase.recommendations }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.ReceivedRecommendationsQuery()
        )
        return data.receivedRecommendations.compactMap {
            ReceivedRecommendation(fields: $0.fragments.receivedRecommendationFields)
        }
    }

    /// Turned down from the home screen's eye, or taken back.
    static func dismiss(id: String, dismissed: Bool = true) async throws {
        _ = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            mutation: ShioriGraphQL.DismissRecommendationMutation(id: id, dismissed: dismissed),
            changesLibrary: false
        )
    }
}

extension ReceivedRecommendation {
    init?(fields row: ShioriGraphQL.ReceivedRecommendationFields) {
        guard let sentAt = GraphQLHelpers.parseISO8601(row.sentAt) else { return nil }
        self.init(
            id: row.id,
            sentAt: sentAt,
            friendId: row.friendId,
            friendName: row.friendFirstName ?? String(localized: "Un ami"),
            avatarHero: row.friendAvatarHero.flatMap { AvatarHero(graphQLName: $0.rawValue) },
            avatarColor: row.friendAvatarColor.flatMap { AvatarColor(rawValue: $0.rawValue.lowercased()) },
            bookId: row.bookId,
            title: row.title,
            authors: row.authors,
            format: row.format.asDomain,
            language: row.language?.asDomain,
            seriesName: row.seriesName,
            volume: row.volume,
            coverURL: row.coverUrl.flatMap(URL.init(string:)),
            inLibrary: row.inLibrary,
            wished: row.wished,
            awaitableFormats: row.awaitableFormats.compactMap { format -> ReleaseFormat? in
                switch format.value {
                case .book: return .book
                case .audiobook: return .audiobook
                case nil: return nil
                }
            },
            wishableFormats: row.wishableFormats.compactMap { format -> ReleaseFormat? in
                switch format.value {
                case .book: return .book
                case .audiobook: return .audiobook
                case nil: return nil
                }
            }
        )
    }

    /// Sophie's advice on Projet Dernière Chance, for previews.
    static let preview = ReceivedRecommendation(
        id: "reader~sophie~projet",
        sentAt: .now.addingTimeInterval(-2 * 3600),
        friendId: "sophie",
        friendName: "Sophie",
        avatarHero: .alice,
        bookId: "projet",
        title: "Projet Dernière Chance",
        authors: ["Andy Weir"],
        format: .book,
        coverURL: URL(string: "https://covers.openlibrary.org/b/isbn/9780593135204-L.jpg"),
        awaitableFormats: [.audiobook]
    )
}

