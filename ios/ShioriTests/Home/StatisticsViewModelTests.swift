import Foundation
import Testing
@testable import Shiori

@MainActor
struct StatisticsViewModelTests {

    @Test func loadShowsTheYearsAndTheGenres() async {
        let model = StatisticsViewModel(client: .preview, caching: false)
        #expect(model.years == nil)
        #expect(model.genres == nil)

        await model.loadYears()
        await model.loadGenres()

        #expect(model.years == ReadingYear.preview)
        #expect(model.genres != nil)
        #expect(model.genresError == nil)
    }

    @Test func failedYearsOverNothingLeaveThemEmpty() async {
        var client = HomeClient.preview
        client.readingYears = { throw Boom() }
        let model = StatisticsViewModel(client: client, caching: false)

        await model.loadYears()

        #expect(model.years == [])
    }

    @Test func failedRefreshKeepsTheYearsShown() async {
        let calls = Calls()
        var client = HomeClient.preview
        client.readingYears = {
            if calls.next() > 1 { throw Boom() }
            return ReadingYear.preview
        }
        let model = StatisticsViewModel(client: client, caching: false)
        await model.loadYears()

        await model.loadYears()

        #expect(model.years == ReadingYear.preview)
    }

    private final class Calls: @unchecked Sendable {
        private let lock = NSLock()
        private var count = 0
        func next() -> Int { lock.withLock { count += 1; return count } }
    }

    @Test func failedGenresOverNothingAreSaid() async {
        var client = HomeClient.preview
        client.genreInsights = { throw Boom() }
        let model = StatisticsViewModel(client: client, caching: false)

        await model.loadGenres()

        #expect(model.genres == nil)
        #expect(model.genresError != nil)
    }
}
