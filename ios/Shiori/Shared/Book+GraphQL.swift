import Foundation

/// Mapping from the generated GraphQL types to the domain model.
///
/// Every conversion lives here rather than in the API enums, so a schema change
/// lands in one file. Unknown enum cases are mapped to the safest neighbour
/// rather than crashing: the schema is not versioned, so a client can legitimately
/// meet a value added after it shipped.
extension ShioriGraphQL.ReadingStatus {
    var asDomain: ReadingStatus {
        switch self {
        case .toRead: .toRead
        case .reading: .reading
        case .read: .read
        case .dropped: .dropped
        }
    }
}

extension ShioriGraphQL.BookFormat {
    var asDomain: BookFormat {
        switch self {
        // Deprecated and never returned: a book on a screen is a book.
        case .book, .ebook: .book
        case .audiobook: .audiobook
        case .bandeDessinee: .bandeDessinee
        case .comic: .comic
        case .manga: .manga
        }
    }
}

extension ShioriGraphQL.BookMedium {
    var asDomain: BookMedium {
        switch self {
        case .print: .print
        case .digital: .digital
        }
    }
}

extension Array where Element == GraphQLEnum<ShioriGraphQL.BookMedium> {
    /// A medium added after this build shipped is left out rather than guessed.
    var asDomain: [BookMedium] {
        compactMap { medium in
            if case let .case(value) = medium { return value.asDomain }
            return nil
        }
    }
}

extension ShioriGraphQL.Genre {
    var asDomain: BookGenre {
        switch self {
        case .fantasy: .fantasy
        case .scienceFiction: .scienceFiction
        case .horror: .horror
        case .crime: .crime
        case .thriller: .thriller
        case .romance: .romance
        case .historicalFiction: .historicalFiction
        case .adventure: .adventure
        case .literaryFiction: .literaryFiction
        case .humor: .humor
        case .poetry: .poetry
        case .drama: .drama
        case .biography: .biography
        case .history: .history
        case .essay: .essay
        case .science: .science
        case .selfHelp: .selfHelp
        case .business: .business
        case .art: .art
        case .cooking: .cooking
        case .travel: .travel
        case .other: .other
        }
    }
}

extension ShioriGraphQL.BookLanguage {
    /// The same code in lower case. Both lists are the server's `BOOK_LANGUAGES`,
    /// generated into this build together, so every case has its domain twin
    /// (`BookLanguageTests` holds it).
    var asDomain: BookLanguage {
        guard let language = BookLanguage(rawValue: rawValue.lowercased()) else {
            preconditionFailure("BookLanguage has no case for \(rawValue)")
        }
        return language
    }
}

extension ShioriGraphQL.VolumeKind {
    var asDomain: VolumeKind {
        switch self {
        case .main: .main
        case .prequel: .prequel
        case .spinOff: .spinOff
        case .novella: .novella
        case .companion: .companion
        }
    }
}

extension ShioriGraphQL.SeriesState {
    var asDomain: SeriesState {
        switch self {
        case .notStarted: .notStarted
        case .inProgress: .inProgress
        case .complete: .complete
        case .unfollowed: .unfollowed
        }
    }
}

extension GraphQLEnum where T == ShioriGraphQL.ReadingStatus {
    /// An unrecognized status reads as "to read": it is the only state that is
    /// true of every book, so it cannot assert something false about this one.
    var asDomain: ReadingStatus {
        if case let .case(value) = self { return value.asDomain }
        return .toRead
    }
}

extension GraphQLEnum where T == ShioriGraphQL.BookFormat {
    /// An unrecognized format reads as a plain book, the format of nearly every
    /// title and the one that draws no label on a row.
    var asDomain: BookFormat {
        if case let .case(value) = self { return value.asDomain }
        return .book
    }
}

extension GraphQLEnum where T == ShioriGraphQL.Genre {
    /// An unrecognized genre reads as "other": it is the one value that claims
    /// nothing about the book.
    var asDomain: BookGenre {
        if case let .case(value) = self { return value.asDomain }
        return .other
    }
}

extension GraphQLEnum where T == ShioriGraphQL.BookLanguage {
    /// An unrecognized language reads as none at all. It is a language this
    /// client cannot name or draw a flag for, and guessing would shelve the book
    /// under a language nobody established.
    var asDomain: BookLanguage? {
        if case let .case(value) = self { return value.asDomain }
        return nil
    }
}

extension GraphQLEnum where T == ShioriGraphQL.VolumeKind {
    /// An unrecognized kind lands in the related works rather than the spine:
    /// showing an unknown volume as part of the main story would misnumber it.
    var asDomain: VolumeKind {
        if case let .case(value) = self { return value.asDomain }
        return .companion
    }
}

extension GraphQLEnum where T == ShioriGraphQL.SeriesState {
    var asDomain: SeriesState {
        if case let .case(value) = self { return value.asDomain }
        return .inProgress
    }
}

extension ShioriGraphQL.BookSummary {
    var asBook: Book {
        Book(
            id: id,
            title: title,
            authors: authors,
            authorKeys: authorKeys,
            format: format.asDomain,
            media: media.asDomain,
            genre: genre?.asDomain,
            subgenres: subgenres,
            pageProgress: readingProgress.map { Int($0) },
            listeningProgress: listeningProgress.map { Int($0) },
            language: language?.asDomain,
            series: series?.asMembership,
            coverURL: coverUrl.flatMap(URL.init(string:)),
            status: status.asDomain,
            rating: rating,
            seriesRating: seriesRating,
            favorite: favorite,
            shelvedAt: GraphQLHelpers.parseISO8601(shelvedAt),
            statusChangedAt: GraphQLHelpers.parseISO8601(statusChangedAt)
        )
    }
}

extension ShioriGraphQL.BookDetail {
    var asBook: Book {
        Book(
            id: id,
            title: title,
            authors: authors,
            authorKeys: authorKeys,
            format: format.asDomain,
            media: media.asDomain,
            publisher: publisher,
            firstPublishedIn: firstPublishedIn,
            editionYear: editionYear,
            synopsis: synopsis,
            genre: genre?.asDomain,
            subgenres: subgenres,
            pageCount: pageCount,
            currentPage: currentPage,
            durationMinutes: durationMinutes,
            narrators: narrators,
            narratorKeys: narratorKeys,
            listeningProgress: listeningProgress.map { Int($0) },
            audibleURL: audibleUrl.flatMap(URL.init(string:)),
            audibleAsin: audibleAsin,
            amazonURL: URL(string: amazonUrl),
            isbn13: isbn13,
            language: language?.asDomain,
            series: series?.asMembership,
            forthcoming: forthcoming,
            coverURL: coverUrl.flatMap(URL.init(string:)),
            status: status.asDomain,
            rating: rating,
            seriesRating: seriesRating,
            favorite: favorite,
            note: note,
            recommendation: recommendation.map {
                BookRecommendation(recommenderName: $0.recommenderName, comment: $0.comment)
            },
            origin: origin.flatMap { origin in
                origin.kind.value.map { BookOrigin($0.asDomain, friendName: origin.friendName) }
            },
            hidden: hidden,
            awaitingDescription: awaitingDescription,
            addedAt: GraphQLHelpers.parseISO8601(addedAt),
            startedAt: startedAt.flatMap(GraphQLHelpers.parseISO8601),
            finishedAt: finishedAt.flatMap(GraphQLHelpers.parseISO8601)
        )
    }
}

extension ShioriGraphQL.BookSummary.Series {
    var asMembership: SeriesMembership {
        SeriesMembership(id: id, name: name, volume: volume, kind: kind.asDomain, annexNumber: annexNumber)
    }
}

extension ShioriGraphQL.BookDetail.Series {
    var asMembership: SeriesMembership {
        SeriesMembership(id: id, name: name, volume: volume, kind: kind.asDomain, annexNumber: annexNumber)
    }
}

extension ShioriGraphQL.VolumeEntry {
    var asVolume: Volume {
        Volume(
            number: number,
            title: title,
            publishedIn: publishedIn,
            kind: kind.asDomain,
            releases: releases.compactMap { release in
                guard let language = release.language.value?.asDomain else { return nil }
                return VolumeRelease(
                    language: language,
                    date: release.date,
                    title: release.title,
                    coverURL: release.coverUrl.flatMap(URL.init(string:))
                )
            },
            editions: editions.compactMap { edition in
                guard let language = edition.language.value?.asDomain else { return nil }
                return VolumeEdition(
                    language: language,
                    date: edition.date,
                    title: edition.title,
                    coverURL: edition.coverUrl.flatMap(URL.init(string:))
                )
            }
        )
    }
}

extension ShioriGraphQL.SeriesOpinionFields {
    var asOpinion: SeriesOpinion {
        SeriesOpinion(
            seriesId: seriesId,
            rating: rating,
            favorite: favorite,
            volumeCount: volumeCount,
            followed: followed,
            unfollowedLanguages: unfollowedLanguages.compactMap(\.asDomain)
        )
    }
}

extension ShioriGraphQL.BookCoverChoicesQuery.Data.BookCoverChoice {
    /// A source added after this build shipped, or an address that is no URL,
    /// is a cover left out rather than guessed.
    var asDomain: CoverChoice? { CoverChoice(source: source, url: url, current: current) }
}

extension CoverChoice {
    /// A source added after this build shipped, or an address that is no URL,
    /// is a cover left out rather than guessed.
    init?(source: GraphQLEnum<ShioriGraphQL.CoverSource>, url: String, current: Bool) {
        guard case let .case(source) = source, let url = URL(string: url) else { return nil }
        let domainSource: Source = switch source {
        case .kindle: .kindle
        case .photo: .photo
        case .amazon: .amazon
        case .openLibrary: .openLibrary
        case .otherEdition: .otherEdition
        case .web: .web
        }
        self.init(source: domainSource, url: url, isCurrent: current)
    }
}

extension ShioriGraphQL.BookOriginKind {
    var asDomain: BookOrigin.Kind {
        switch self {
        case .scan: .scan
        case .shelf: .shelf
        case .search: .search
        case .manual: .manual
        case .share: .share
        case .discover: .discover
        case .series: .series
        case .author: .author
        case .friend: .friend
        case .awaited: .awaited
        case .kindle: .kindle
        case .audible: .audible
        case .goodreads: .goodreads
        }
    }
}

extension BookOrigin {
    var asInput: ShioriGraphQL.BookOriginInput {
        ShioriGraphQL.BookOriginInput(
            friendName: GraphQLHelpers.graphQLNullable(kind == .friend ? friendName : nil),
            kind: .case(graphQLKind)
        )
    }

    private var graphQLKind: ShioriGraphQL.BookOriginKind {
        switch kind {
        case .scan: .scan
        case .shelf: .shelf
        case .search: .search
        case .manual: .manual
        case .share: .share
        case .discover: .discover
        case .series: .series
        case .author: .author
        case .friend: .friend
        case .awaited: .awaited
        case .kindle: .kindle
        case .audible: .audible
        case .goodreads: .goodreads
        }
    }
}
