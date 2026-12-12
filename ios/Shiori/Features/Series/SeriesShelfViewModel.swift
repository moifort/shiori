import Foundation
import SwiftUI

/// Owns the series screen of the Library tab: every saga the reader follows,
/// loaded at once — a few dozen rows — and read three ways: the next volume
/// of each saga in progress, the volumes announced, and every saga under its
/// filter. The sagas set aside have a page of their own.
@MainActor
@Observable
final class SeriesShelfViewModel {
    init(client: SeriesClient, filter: SeriesShelfFilter = .all, caching: Bool = true) {
        self.client = client
        cache = caching ? SnapshotCache("series-shelf", version: 1) : nil
        self.filter = filter
        series = cache?.read() ?? []
        // `didSet` does not run in `init`, so build the derived lists from the snapshot explicitly.
        rebuildFromSeries()
    }

    private let client: SeriesClient
    private let cache: SnapshotCache<[FollowedSeries]>?

    private(set) var series: [FollowedSeries] = [] {
        didSet { rebuildFromSeries() }
    }
    private(set) var isLoading = false
    private(set) var errorMessage: String?
    var filter: SeriesShelfFilter = .all {
        didSet {
            guard oldValue != filter else { return }
            filtered = series.filter(filter.keeps)
        }
    }

    private var loaded = false
    /// The most sagas asked for: a page of the server's cap, then the next.
    private static let pageSize = 200
    private static let maxPages = 5

    /// The sagas being read, the next volume of each: what to pick up next.
    private(set) var upNext: [(series: FollowedSeries, volume: FollowedSeries.NextVolume)] = []

    /// The volumes announced, as the saga screen announces each, the nearest
    /// first; one announced for a date nobody found comes last. Only the
    /// nearest few: a reader following thirty sagas gets a rail, not a wall.
    var releases: [(series: FollowedSeries, volume: DiscoveredVolume)] {
        Array(
            followed
                .compactMap { saga in saga.announced.map { (saga, $0) } }
                .filter { $0.volume.date.map { ReleaseDateText.isUpcoming($0) } ?? true }
                .sorted { lastDay(of: $0.volume) < lastDay(of: $1.volume) }
                .prefix(Self.releaseLimit)
        )
    }

    static let releaseLimit = 5

    private func lastDay(of volume: DiscoveredVolume) -> String {
        volume.date.map(ReleaseDateText.lastDay) ?? "\u{FFFF}"
    }

    private(set) var filters: [SeriesShelfFilter] = [.all]

    private(set) var filtered: [FollowedSeries] = []

    private(set) var setAside: [FollowedSeries] = []

    private var followed: [FollowedSeries] = []

    private func rebuildFromSeries() {
        followed = series.filter { !$0.isSetAside }
        upNext = followed.upNext
        filters = SeriesShelfFilter.offered(for: series)
        filtered = series.filter(filter.keeps)
        setAside = series.filter(\.isSetAside)
    }

    func loadOnAppear() async {
        guard !loaded, !isLoading else { return }
        await load()
    }

    func load() async {
        isLoading = true
        errorMessage = nil
        do {
            var fetched: [FollowedSeries] = []
            var cursor: String?
            for _ in 0..<Self.maxPages {
                let page = try await client.page(Self.pageSize, cursor)
                fetched += page.items
                cursor = page.endCursor
                guard page.hasMore, cursor != nil else { break }
            }
            withAnimation(series.isEmpty ? nil : .smooth) { series = fetched }
            loaded = true
            if !filters.contains(filter) { filter = .all }
            if let cache { Task.detached { cache.write(fetched) } }
        } catch {
            isLoading = false
            guard !isCancellation(error) else { return }
            errorMessage = reportError(error)
            return
        }
        isLoading = false
    }

    /// Follows a saga set aside again: it goes back to "Séries à continuer" and the
    /// releases.
    func follow(_ saga: FollowedSeries) async {
        do {
            _ = try await client.setFollowed(saga.seriesId, true)
            await load()
        } catch {
            guard !isCancellation(error) else { return }
            errorMessage = reportError(error)
        }
    }
}
