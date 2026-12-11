import Foundation
import Testing
@testable import Shiori

struct FavoriteAuthorReleasesTests {
    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC") ?? .gmt
        return calendar
    }

    /// Tuesday 10 November 2026, noon UTC.
    private let now = Date(timeIntervalSince1970: 1_794_312_000)

    private func release(
        _ id: String,
        by author: String,
        on date: String?,
        source: ReleaseSource = .saga,
        hearted: Bool = true
    ) -> UpcomingRelease {
        UpcomingRelease(
            id: id, source: source, format: .book, title: id, authors: [author], date: date, coverURL: nil,
            seriesName: nil, volume: nil, author: nil, sagaRating: nil, sagaFavorite: false,
            favoriteAuthor: hearted
        )
    }

    private func ids(_ releases: [UpcomingRelease]) -> [String] {
        FavoriteAuthorReleases.of(releases, today: now, calendar: calendar).map(\.id)
    }

    @Test func keepsWhatTheServerSaysIsAHeartedAuthorsInItsOrder() {
        let releases = [
            release("light-bringer", by: "Pierce Brown", on: "2026-12-18"),
            release("expanse", by: "James S. A. Corey", on: "2027-01-15", hearted: false),
            release("piranesi-2", by: "Susanna Clarke", on: "2027-03", source: .author),
            release("wait", by: "Adrian Tchaikovsky", on: nil, source: .awaited),
            release("weir", by: "Andy Weir", on: nil, source: .author, hearted: false),
        ]
        #expect(ids(releases) == ["light-bringer", "piranesi-2", "wait"])
    }

    @Test func dropsWhatIsAlreadyOutButKeepsThisMonthAndTheUndated() {
        let releases = [
            release("out", by: "Pierce Brown", on: "2026-11-04"),
            release("today", by: "Pierce Brown", on: "2026-11-10"),
            release("this-month", by: "Pierce Brown", on: "2026-11"),
            release("last-year", by: "Pierce Brown", on: "2025"),
            release("undated", by: "Pierce Brown", on: nil),
        ]
        #expect(ids(releases) == ["today", "this-month", "undated"])
    }

    @Test func leavesTheNarratorsRecordingsAndDuplicatesOut() {
        let releases = [
            release("voice", by: "Pierce Brown", on: "2026-12-01", source: .narrator),
            release("twice", by: "Pierce Brown", on: "2026-12-02"),
            release("twice", by: "Pierce Brown", on: "2026-12-02"),
        ]
        #expect(ids(releases) == ["twice"])
    }

    @Test func showsNothingWithoutAHeartedAuthor() {
        #expect(ids([release("a", by: "Pierce Brown", on: "2027", hearted: false)]).isEmpty)
    }

    @Test func aSnapshotOpensOnWhatIsStillAhead() {
        let cached = [
            release("gone-by", by: "Pierce Brown", on: "2026-11-04"),
            release("ahead", by: "Pierce Brown", on: "2026-12"),
            release("undated", by: "Pierce Brown", on: nil),
        ]
        let kept = FavoriteAuthorReleases.stillAhead(cached, today: now, calendar: calendar)
        #expect(kept.map(\.id) == ["ahead", "undated"])
    }
}
