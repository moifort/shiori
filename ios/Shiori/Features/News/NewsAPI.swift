import Foundation

enum NewsAPI {
    /// One page of what the friends did, newest first.
    static func feed(after: String?, limit: Int) async throws -> CursorPage<FeedEvent> {
        #if DEBUG
        if Showcase.isOn { return CursorPage(items: [], hasMore: false, endCursor: nil) }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.NewsFeedQuery(limit: Int32(limit), after: GraphQLHelpers.graphQLNullable(after))
        )
        return page(from: data.newsFeed.fragments.newsFeedPage)
    }

    /// The tab's opening in one request: the friends' first page and every
    /// section beside it, so the server reads the library once for all.
    static func opening(limit: Int) async throws -> NewsOpening {
        #if DEBUG
        if Showcase.isOn {
            return Showcase.newsOpening
        }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.NewsOpeningQuery(limit: Int32(limit))
        )
        return NewsOpening(
            feed: page(from: data.newsFeed.fragments.newsFeedPage),
            upcoming: data.upcomingReleases.compactMap { release(from: $0.fragments.upcomingReleaseFields) },
            yearReleases: data.yearReleases.compactMap { release(from: $0.fragments.upcomingReleaseFields) },
            narratorNews: data.narratorNews.map { news(from: $0.fragments.narratorNewsFields) },
            awards: data.awardSections.map { AwardSection(fields: $0.fragments.awardSectionFields) },
            discoveries: MonthlyDiscoveries(fields: data.monthlyDiscoveries.fragments.monthlyDiscoveriesFields)
                .suggestions,
            wishlistReleases: data.wishlistReleases.compactMap { release(from: $0.fragments.upcomingReleaseFields) }
        )
    }

    private static func page(from page: ShioriGraphQL.NewsFeedPage) -> CursorPage<FeedEvent> {
        let events = page.events.compactMap { row -> FeedEvent? in
            guard let kind = row.kind.value.flatMap({ FeedEventKind(rawValue: $0.rawValue.lowercased()) }),
                let at = GraphQLHelpers.parseISO8601(row.at)
            else { return nil }
            return FeedEvent(
                id: row.id,
                kind: kind,
                at: at,
                friendId: row.friendId,
                friendName: row.friendFirstName ?? "",
                avatarHero: row.friendAvatarHero.flatMap { AvatarHero(graphQLName: $0.rawValue) },
                avatarColor: row.friendAvatarColor.flatMap { AvatarColor(rawValue: $0.rawValue.lowercased()) },
                bookId: row.bookId,
                title: row.title,
                authors: row.authors,
                format: row.format.asDomain,
                language: row.language?.asDomain,
                coverURL: row.coverUrl.flatMap(URL.init(string:)),
                rating: row.rating,
                alsoStartedBy: row.alsoStartedBy,
                inLibrary: row.inLibrary,
                putForward: row.putForward,
                wishableFormats: row.wishableFormats.compactMap { format -> ReleaseFormat? in
                    switch format.value {
                    case .book: return .book
                    case .audiobook: return .audiobook
                    case nil: return nil
                    }
                }
            )
        }
        return CursorPage(items: events, hasMore: page.nextCursor != nil, endCursor: page.nextCursor)
    }

    /// The recordings the narrators the reader follows lent their voice to lately.
    static func narratorNews() async throws -> [NarratorNews] {
        #if DEBUG
        if Showcase.isOn { return [] }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.NarratorNewsQuery()
        )
        return data.narratorNews.map { news(from: $0.fragments.narratorNewsFields) }
    }

    private static func news(from row: ShioriGraphQL.NarratorNewsFields) -> NarratorNews {
        NarratorNews(
            id: row.id,
            narratorKey: row.narratorKey,
            narrator: row.narrator,
            title: row.title,
            authors: row.authors,
            date: row.date,
            coverURL: row.coverUrl.flatMap(URL.init(string:)),
            format: .audiobook,
            language: row.language?.asDomain
        )
    }

    /// Everything announced across the reader's follows.
    static func upcoming() async throws -> [UpcomingRelease] {
        #if DEBUG
        if Showcase.isOn { return [] }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.UpcomingReleasesQuery()
        )
        return data.upcomingReleases.compactMap { release(from: $0.fragments.upcomingReleaseFields) }
    }

    /// What came out since the start of the year, for the year's counts.
    static func yearReleases() async throws -> [UpcomingRelease] {
        #if DEBUG
        if Showcase.isOn { return [] }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.YearReleasesQuery()
        )
        return data.yearReleases.compactMap { release(from: $0.fragments.upcomingReleaseFields) }
    }

    /// What the wish list rail shows: to come, out lately, then out already
    /// when asked for lately.
    static func wishlistReleases() async throws -> [UpcomingRelease] {
        #if DEBUG
        if Showcase.isOn { return [] }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.WishlistReleasesQuery()
        )
        return data.wishlistReleases.compactMap { release(from: $0.fragments.upcomingReleaseFields) }
    }

    static func release(from row: ShioriGraphQL.UpcomingReleaseFields) -> UpcomingRelease? {
        guard let source = row.source.value.flatMap({ ReleaseSource(rawValue: $0.rawValue.lowercased()) })
        else { return nil }
        return UpcomingRelease(
            id: row.id,
            source: source,
            format: row.format.asDomain,
            title: row.title,
            authors: row.authors,
            date: row.date,
            coverURL: row.coverUrl.flatMap(URL.init(string:)),
            seriesName: row.series?.name,
            volume: row.series?.volume,
            author: row.author.map {
                .init(
                    key: $0.key,
                    name: $0.name,
                    favorite: $0.favorite,
                    portraitURL: $0.portraitUrl.flatMap(URL.init(string:))
                )
            },
            sagaRating: row.sagaRating,
            sagaFavorite: row.sagaFavorite,
            narrator: row.narrator,
            language: row.language?.asDomain,
            favoriteAuthor: row.favoriteAuthor
        )
    }
}
