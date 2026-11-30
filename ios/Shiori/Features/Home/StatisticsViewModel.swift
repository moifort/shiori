import Foundation
import SwiftUI

/// The statistics page's own reads — the years read and the genres read —
/// each opened on what it showed last. Made once by the home, the first time
/// the page opens, so a second opening reads nothing from disk.
@MainActor
@Observable
final class StatisticsViewModel {
    /// - Parameter caching: off in tests, which must neither read nor leave
    ///   a snapshot on disk.
    init(client: HomeClient, caching: Bool = true) {
        self.client = client
        if caching {
            yearsCache = SnapshotCache("statistics-years", version: 1)
            genresCache = SnapshotCache("genre-insights", version: 1)
        } else {
            (yearsCache, genresCache) = (nil, nil)
        }
        years = yearsCache?.read()
        genres = genresCache?.read()
    }

    private let client: HomeClient
    private let yearsCache: SnapshotCache<[ReadingYear]>?
    private let genresCache: SnapshotCache<GenreInsights>?

    /// The years read, a cover per book. Nil until known: no snapshot and no
    /// answer yet. A failure over nothing leaves them empty, the page keeping
    /// its figures.
    private(set) var years: [ReadingYear]?
    /// The genres read. Nil until known.
    private(set) var genres: GenreInsights?
    /// Why the genres could not be read, over a page that has none to show.
    private(set) var genresError: String?

    func loadYears() async {
        do {
            let fetched = try await client.readingYears()
            // Over years already on screen the new covers slide in; a first
            // fill over the loader is not animated.
            withAnimation(years == nil ? nil : .smooth) { years = fetched }
            // The years the page opens on, up to « Voir plus »: the wall and
            // the first rows. Never every cover ever read.
            let shown = Array(fetched.prefix(ReadingYearsGrid.shownCount(of: fetched, pages: 1)))
            CoverImages.prefetch(shown.flatMap { $0.books.compactMap(\.coverURL) })
            if let yearsCache { Task.detached { yearsCache.write(shown) } }
        } catch {
            guard !isCancellation(error) else { return }
            // Over years on screen a failure says nothing; it is still reported.
            _ = reportError(error)
            if years == nil { years = [] }
        }
    }

    func loadGenres() async {
        do {
            let fetched = try await client.genreInsights()
            withAnimation(genres == nil ? nil : .smooth) {
                genres = fetched
                genresError = nil
            }
            if let genresCache { Task.detached { genresCache.write(fetched) } }
        } catch {
            guard !isCancellation(error) else { return }
            let message = reportError(error)
            if genres == nil { genresError = message }
        }
    }
}
