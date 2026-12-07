import Foundation

/// Everything the app does to one book. Each call returns the whole record, so
/// a screen never has to guess what the server changed alongside what it asked
/// for — rating a book also marks it read, and the answer says so.
/// The subgenres and saga names the reader already used, offered as they type.
typealias BookVocabulary = (subgenres: [String], sagas: [String])

enum BookAPI {
    static func book(id: String) async throws -> Book? {
        #if DEBUG
        if Showcase.isOn {
            return Showcase.book(id: id)
        }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.BookQuery(id: id)
        )
        return data.book?.fragments.bookDetail.asBook
    }

    /// What the reader's friends said of the story this book tells, and the
    /// day the reader's own note was written: read apart from the book, after
    /// it, so the page draws first.
    static func friendOpinions(bookId: String) async throws -> FriendOpinions {
        #if DEBUG
        if Showcase.isOn {
            return .preview
        }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.BookFriendOpinionsQuery(id: bookId)
        )
        return FriendOpinions(
            opinions: data.friendOpinions.compactMap { row in
                opinion(
                    userId: row.userId, firstName: row.firstName, hero: row.avatarHero?.rawValue,
                    color: row.avatarColor?.rawValue, bookId: row.bookId, rating: row.rating,
                    favorite: row.favorite, note: row.note, saidAt: row.saidAt
                )
            },
            noteDate: data.book?.notedAt.flatMap(GraphQLHelpers.parseISO8601)
        )
    }

    /// The same conversation under a friend's book: every friend who keeps
    /// the story, that friend among them, and the reader's own note on it when
    /// they keep it too.
    static func friendBookOpinions(friendId: String, bookId: String) async throws -> FriendOpinions {
        #if DEBUG
        if Showcase.isOn {
            return .friendBookPreview
        }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.FriendBookOpinionsQuery(friendId: friendId, id: bookId)
        )
        let result = data.friendBookOpinions
        return FriendOpinions(
            opinions: result.opinions.compactMap { row in
                opinion(
                    userId: row.userId, firstName: row.firstName, hero: row.avatarHero?.rawValue,
                    color: row.avatarColor?.rawValue, bookId: row.bookId, rating: row.rating,
                    favorite: row.favorite, note: row.note, saidAt: row.saidAt
                )
            },
            noteDate: result.notedAt.flatMap(GraphQLHelpers.parseISO8601),
            note: result.note.flatMap { $0.isEmpty ? nil : $0 }
        )
    }

    /// One friend's opinion as both conversations read it. Nil without a
    /// day it was said on.
    private static func opinion(
        userId: String, firstName: String?, hero: String?, color: String?, bookId: String,
        rating: Double?, favorite: Bool, note: String?, saidAt: String
    ) -> FriendOpinion? {
        guard let saidAt = GraphQLHelpers.parseISO8601(saidAt) else { return nil }
        return FriendOpinion(
            friendId: userId,
            friendName: firstName ?? String(localized: "Un ami"),
            avatarHero: hero.flatMap { AvatarHero(graphQLName: $0) },
            avatarColor: color.flatMap { AvatarColor(rawValue: $0.lowercased()) },
            bookId: bookId,
            rating: rating,
            favorite: favorite,
            note: note.flatMap { $0.isEmpty ? nil : $0 },
            saidAt: saidAt
        )
    }

    /// The volumes of a saga in the order it runs, for the row under a book's
    /// facts: the reader's own, and the ones they lack when the saga's
    /// catalogue already exists. Never builds one: that is a model call. The id
    /// names the edition; `language` only dates the volumes on screen.
    static func sagaVolumes(seriesId: String, language: BookLanguage?) async throws -> [SeriesStripItem] {
        #if DEBUG
        if Showcase.isOn {
            let screen = Showcase.seriesScreen(id: seriesId)
            return SeriesStripItem.sagaRow(
                owned: screen.owned,
                spine: screen.series?.spine ?? [],
                currentYear: Calendar.current.component(.year, from: .now),
                language: language
            )
        }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.BookSagaVolumesQuery(seriesId: seriesId)
        )
        return row(
            owned: data.mySeriesVolumes.map { $0.fragments.bookSummary.asBook },
            series: data.series.map { ($0.awaitingCatalogue, $0.fragments.catalogueSpine) },
            language: language
        )
    }

    /// The same row with the saga's catalogue built when nobody had built it:
    /// asked once the stored read listed nothing the reader lacks. A stored
    /// catalogue answers at once; otherwise this is the one grounded model
    /// call, paid once for every reader of the edition, named after the
    /// reader's own volume or, for a saga they hold nothing of, `proposal`.
    static func cataloguedSagaVolumes(
        seriesId: String,
        language: BookLanguage?,
        proposal: SeriesProposal?
    ) async throws -> [SeriesStripItem] {
        #if DEBUG
        if Showcase.isOn {
            return try await sagaVolumes(seriesId: seriesId, language: language)
        }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.BookSagaCatalogueQuery(
                seriesId: seriesId,
                proposed: proposal.map {
                    .some(ShioriGraphQL.ProposedSagaInput(author: $0.author, name: $0.name))
                } ?? .none
            ),
            requestTimeout: SeriesAPI.firstOpeningTimeout
        )
        return row(
            owned: data.mySeriesVolumes.map { $0.fragments.bookSummary.asBook },
            series: data.series.map { ($0.awaitingCatalogue, $0.fragments.catalogueSpine) },
            language: language
        )
    }

    /// A saga nobody catalogued answers with the reader's own volumes as its
    /// spine: nothing to add to them.
    private static func row(
        owned: [Book],
        series: (awaiting: Bool, spine: ShioriGraphQL.CatalogueSpine)?,
        language: BookLanguage?
    ) -> [SeriesStripItem] {
        let catalogue = series.flatMap { $0.awaiting ? nil : $0.spine }
        return SeriesStripItem.sagaRow(
            owned: owned,
            spine: catalogue?.spine.map(\.fragments.volumeEntry.asVolume) ?? [],
            currentYear: Calendar.current.component(.year, from: .now),
            language: language,
            catalogedAt: catalogue.flatMap { GraphQLHelpers.parseISO8601($0.catalogedAt) }
        )
    }

    static func add(_ draft: BookDraft) async throws -> Book {
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            mutation: ShioriGraphQL.AddBookMutation(input: draft.asInput)
        )
        return data.addBook.fragments.bookDetail.asBook
    }

    static func setStatus(id: String, status: ReadingStatus) async throws -> Book {
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            concerning: .book(id: id),
            mutation: ShioriGraphQL.SetReadingStatusMutation(id: id, status: LibraryAPI.graphQLStatus(status))
        )
        return data.setReadingStatus.fragments.bookDetail.asBook
    }

    static func recordPage(id: String, page: Int) async throws -> Book {
        #if DEBUG
        // The showcase keeps no server: the page moves on the book it shows.
        if Showcase.isOn, var book = Showcase.book(id: id) {
            book.currentPage = page
            if book.status == .toRead { book.status = .reading }
            return book
        }
        #endif
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            concerning: .book(id: id),
            mutation: ShioriGraphQL.RecordReadingPageMutation(id: id, page: page)
        )
        return data.recordReadingPage.fragments.bookDetail.asBook
    }

    /// Sends only what the reader changed: an untouched field is left out, and a
    /// field they emptied is sent as null, which the server clears.
    static func update(id: String, correction: BookCorrection) async throws -> Book {
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            concerning: .book(id: id),
            mutation: ShioriGraphQL.UpdateBookMutation(id: id, input: correction.asInput)
        )
        return data.updateBook.fragments.bookDetail.asBook
    }

    /// The covers the reader may pick for the book, the one drawn now first:
    /// what the record holds and what Amazon and Open Library have for it.
    /// Free — no AI, no scan spent.
    static func coverChoices(id: String) async throws -> [CoverChoice] {
        #if DEBUG
        if Showcase.isOn {
            return Showcase.coverChoices(id: id)
        }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.BookCoverChoicesQuery(id: id)
        )
        return data.bookCoverChoices.compactMap(\.asDomain)
    }

    /// Draws the book with the cover picked: the image at `url`, or the photo
    /// taken at the scan when `url` is nil.
    static func chooseCover(id: String, url: URL?) async throws -> Book {
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            concerning: .book(id: id),
            mutation: ShioriGraphQL.ChooseBookCoverMutation(
                id: id,
                url: GraphQLHelpers.graphQLNullable(url?.absoluteString)
            )
        )
        return data.chooseBookCover.fragments.bookDetail.asBook
    }

    /// Describes a book added from a shelf photo, on its first opening: the
    /// lookup a refresh runs, free. A book already described comes back as it
    /// is. Throws `APIError.domain(code: "SCAN_FAILED")` when the lookup failed
    /// and the book still awaits its description.
    static func describe(id: String) async throws -> Book {
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            concerning: .book(id: id),
            mutation: ShioriGraphQL.DescribeBookMutation(id: id)
        )
        return data.describeBook.fragments.bookDetail.asBook
    }

    /// Saves the edit sheet in one request: the correction when there is one,
    /// then the stars when they changed — `rating` nil takes them back. Answers
    /// with the book as the last write left it, or nil when there was nothing
    /// to send.
    static func save(id: String, correction: BookCorrection, rating: Double??) async throws -> Book? {
        let correct = !correction.isEmpty
        let rate = rating.flatMap { $0 }
        let unrate = rating.map { $0 == nil } ?? false
        guard correct || rate != nil || unrate else { return nil }
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            concerning: .book(id: id),
            mutation: ShioriGraphQL.SaveBookMutation(
                id: id,
                input: correction.asInput,
                correct: correct,
                rating: rate.map { .some($0) } ?? .none,
                rate: rate != nil,
                unrate: unrate
            )
        )
        if let rate { track(.bookRated(stars: rate)) }
        // The last write run is the book as it now stands.
        let saved = data.removeBookRating?.fragments.bookDetail
            ?? data.rateBook?.fragments.bookDetail
            ?? data.updateBook?.fragments.bookDetail
        return saved?.asBook
    }

    static func rate(id: String, stars: Double) async throws -> Book {
        #if DEBUG
        // The showcase keeps no server: the stars land on the book it shows.
        if Showcase.isOn, var book = Showcase.book(id: id) {
            book.rating = stars
            if book.status != .read { book.status = .read }
            return book
        }
        #endif
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            concerning: .book(id: id),
            mutation: ShioriGraphQL.RateBookMutation(id: id, rating: stars)
        )
        track(.bookRated(stars: stars))
        return data.rateBook.fragments.bookDetail.asBook
    }

    static func setHidden(id: String, hidden: Bool) async throws -> Book {
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            concerning: .book(id: id),
            mutation: ShioriGraphQL.SetBookHiddenMutation(id: id, hidden: hidden)
        )
        return data.setBookHidden.fragments.bookDetail.asBook
    }

    /// Toggle the heart without touching the star rating: the two say different
    /// things and a reader may hold either without the other.
    static func setFavorite(id: String, favorite: Bool) async throws -> Book {
        #if DEBUG
        if Showcase.isOn, var book = Showcase.book(id: id) {
            book.favorite = favorite
            return book
        }
        #endif
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            concerning: .book(id: id),
            mutation: ShioriGraphQL.SetBookFavoriteMutation(id: id, favorite: favorite)
        )
        return data.setBookFavorite.fragments.bookDetail.asBook
    }

    /// Records who recommended the book, replacing what was there. Nil forgets
    /// it; so does a recommendation whose two halves are empty.
    static func setRecommendation(id: String, recommendation: BookRecommendation?) async throws -> Book {
        let input = recommendation.map {
            ShioriGraphQL.RecommendationInput(
                comment: GraphQLHelpers.graphQLNullable($0.comment),
                recommenderName: GraphQLHelpers.graphQLNullable($0.recommenderName)
            )
        }
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            concerning: .book(id: id),
            mutation: ShioriGraphQL.SetBookRecommendationMutation(
                id: id,
                recommendation: input.map { .some($0) } ?? .null
            )
        )
        return data.setBookRecommendation.fragments.bookDetail.asBook
    }

    /// Writes the reader's own comment on the book, replacing what was there.
    /// Nil deletes it: the server never stores an empty one.
    static func setNote(id: String, note: String?) async throws -> Book {
        #if DEBUG
        if Showcase.isOn, var book = Showcase.book(id: id) {
            book.note = note
            return book
        }
        #endif
        let data = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            concerning: .book(id: id),
            mutation: ShioriGraphQL.SetBookNoteMutation(id: id, note: note.map { .some($0) } ?? .null)
        )
        return data.setBookNote.fragments.bookDetail.asBook
    }

    /// Every subgenre the reader has used, most used first. What the subgenre
    /// field proposes: a vocabulary drawn from their own shelf.
    /// The edit form's proposals, both lists in one request: the subgenres the
    /// reader has used and the sagas they hold, each saga named once.
    static func vocabulary() async throws -> BookVocabulary {
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.EditVocabularyQuery()
        )
        return (data.vocabulary.subgenres, data.vocabulary.sagas)
    }

    static func subgenres() async throws -> [String] {
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.SubgenresQuery()
        )
        return data.subgenres
    }

    static func delete(id: String) async throws {
        _ = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            concerning: .book(id: id),
            mutation: ShioriGraphQL.DeleteBookMutation(id: id)
        )
    }
}

/// A book about to be created, from a scan the reader reviewed, from a form they
/// typed, or from a volume they picked out of a series catalogue.
struct BookDraft {
    var title: String
    var authors: [String] = []
    var format: BookFormat = .book
    /// Where the reader holds it. A book they already keep on the other medium
    /// joins that record rather than doubling it.
    var media: [BookMedium] = [.print]
    var publisher: String?
    var firstPublishedIn: Int?
    var synopsis: String?
    var genre: BookGenre?
    var subgenres: [String] = []
    var pageCount: Int?
    var isbn13: String?
    /// The language of the edition: read off the cover by a scan, or the
    /// edition of the saga a volume is added to. Nil when nothing said, and
    /// the book then shelves apart from any edition that did.
    var language: BookLanguage?
    /// Only ever filled from a scan, like the series: it was found for the scanned
    /// ISBN, and the server is what vouches it exists.
    var coverURL: URL?
    /// Only ever filled from a scan: membership is keyed to the shared catalogue,
    /// and a hand-typed saga would be one no catalogue knows.
    var series: SeriesMembership?
    var status: ReadingStatus = .toRead
    /// The reading dates the reader set on the scan review. Only those the
    /// status carries are sent — a start from reading on, a finish once read —
    /// and the server stamps now for any left unset.
    var startedAt: Date?
    var finishedAt: Date?
    var hidden = false
    /// The stars and the heart given on the scan review, to a book read, 0
    /// for no rating. Not part of the new book's input: they are given once
    /// the book exists, as the book page gives them.
    var rating = 0.0
    var favorite = false
    /// The screen the book is added from, recorded once on the new record.
    var origin: BookOrigin?

    var asInput: ShioriGraphQL.NewBookInput {
        ShioriGraphQL.NewBookInput(
            authors: GraphQLHelpers.graphQLNullable(authors.isEmpty ? nil : authors),
            coverUrl: GraphQLHelpers.graphQLNullable(coverURL?.absoluteString),
            finishedAt: GraphQLHelpers.graphQLNullable(
                status == .read ? finishedAt.map(GraphQLHelpers.iso8601) : nil
            ),
            firstPublishedIn: GraphQLHelpers.graphQLNullable(firstPublishedIn),
            format: .some(LibraryAPI.graphQLFormat(format)),
            genre: GraphQLHelpers.graphQLNullable(genre.map(LibraryAPI.graphQLGenre)),
            hidden: .some(hidden),
            isbn13: GraphQLHelpers.graphQLNullable(isbn13),
            language: GraphQLHelpers.graphQLNullable(language.map(LibraryAPI.graphQLLanguage)),
            media: format == .audiobook ? .none : .some(LibraryAPI.graphQLMedia(media)),
            origin: GraphQLHelpers.graphQLNullable(origin?.asInput),
            pageCount: GraphQLHelpers.graphQLNullable(pageCount),
            publisher: GraphQLHelpers.graphQLNullable(publisher),
            series: GraphQLHelpers.graphQLNullable(
                series.map { membership in
                    ShioriGraphQL.SeriesMembershipInput(
                        id: membership.id,
                        kind: .case(LibraryAPI.graphQLVolumeKind(membership.kind)),
                        name: membership.name,
                        volume: GraphQLHelpers.graphQLNullable(membership.volume)
                    )
                }
            ),
            startedAt: GraphQLHelpers.graphQLNullable(
                status == .toRead ? nil : startedAt.map(GraphQLHelpers.iso8601)
            ),
            status: .some(LibraryAPI.graphQLStatus(status)),
            subgenres: GraphQLHelpers.graphQLNullable(subgenres.isEmpty ? nil : subgenres),
            synopsis: GraphQLHelpers.graphQLNullable(synopsis),
            title: title
        )
    }
}

/// A saga named by hand in the edit form: a name, and a volume number when the
/// volume has one — or, for an annex, its own number among the annexes.
struct SeriesPlacement: Equatable, Sendable {
    var name: String
    var volume: Int?
    var annex = false
    var annexNumber: Int?
}

/// What the reader changed on a book in the edit form. A nil property was not
/// touched and is not sent; `.clear` empties a field the reader deleted.
struct BookCorrection: Equatable, Sendable {
    enum Change<Value: Equatable & Sendable>: Equatable, Sendable {
        case set(Value)
        case clear
    }

    var title: String?
    var authors: [String]?
    var format: BookFormat?
    var media: [BookMedium]?
    var publisher: Change<String>?
    var firstPublishedIn: Change<Int>?
    var editionYear: Change<Int>?
    var synopsis: Change<String>?
    var genre: Change<BookGenre>?
    var subgenres: [String]?
    var pageCount: Change<Int>?
    var durationMinutes: Change<Int>?
    var narrators: [String]?
    var isbn13: Change<String>?
    var language: Change<BookLanguage>?
    /// The saga as the reader names it. The server works out which saga that
    /// is, so the book joins the one its siblings already sit in.
    var series: Change<SeriesPlacement>?
    /// The reading dates, corrected by hand. Never cleared: they follow from
    /// the status, and moving the book along the pile is what clears them.
    var addedAt: Date?
    var startedAt: Date?
    var finishedAt: Date?

    var isEmpty: Bool { self == BookCorrection() }

    var asInput: ShioriGraphQL.BookEditInput {
        ShioriGraphQL.BookEditInput(
            addedAt: Self.nullable(addedAt.map(GraphQLHelpers.iso8601)),
            authors: Self.nullable(authors),
            durationMinutes: Self.nullable(durationMinutes),
            editionYear: Self.nullable(editionYear),
            finishedAt: Self.nullable(finishedAt.map(GraphQLHelpers.iso8601)),
            firstPublishedIn: Self.nullable(firstPublishedIn),
            format: format.map { .some(LibraryAPI.graphQLFormat($0)) } ?? .none,
            genre: Self.nullableGenre(genre),
            isbn13: Self.nullable(isbn13),
            language: Self.nullableLanguage(language),
            media: media.map { .some(LibraryAPI.graphQLMedia($0)) } ?? .none,
            narrators: Self.nullable(narrators),
            pageCount: Self.nullable(pageCount),
            publisher: Self.nullable(publisher),
            series: Self.nullableSeries(series),
            startedAt: Self.nullable(startedAt.map(GraphQLHelpers.iso8601)),
            subgenres: Self.nullable(subgenres),
            synopsis: Self.nullable(synopsis),
            title: Self.nullable(title)
        )
    }

    private static func nullableSeries(
        _ change: Change<SeriesPlacement>?
    ) -> GraphQLNullable<ShioriGraphQL.SeriesPlacementInput> {
        switch change {
        case nil: .none
        case let .set(placement):
            .some(ShioriGraphQL.SeriesPlacementInput(
                annex: .some(placement.annex),
                annexNumber: GraphQLHelpers.graphQLNullable(placement.annex ? placement.annexNumber : nil),
                name: placement.name,
                volume: GraphQLHelpers.graphQLNullable(placement.annex ? nil : placement.volume)
            ))
        case .clear: .null
        }
    }

    private static func nullable<Value>(_ value: Value?) -> GraphQLNullable<Value> {
        value.map { .some($0) } ?? .none
    }

    private static func nullableGenre(_ change: Change<BookGenre>?) -> GraphQLNullable<GraphQLEnum<ShioriGraphQL.Genre>> {
        switch change {
        case nil: .none
        case let .set(genre): .some(LibraryAPI.graphQLGenre(genre))
        case .clear: .null
        }
    }

    private static func nullableLanguage(
        _ change: Change<BookLanguage>?
    ) -> GraphQLNullable<GraphQLEnum<ShioriGraphQL.BookLanguage>> {
        switch change {
        case nil: .none
        case let .set(language): .some(LibraryAPI.graphQLLanguage(language))
        case .clear: .null
        }
    }

    private static func nullable<Value>(_ change: Change<Value>?) -> GraphQLNullable<Value> {
        switch change {
        case nil: .none
        case let .set(value): .some(value)
        case .clear: .null
        }
    }
}
