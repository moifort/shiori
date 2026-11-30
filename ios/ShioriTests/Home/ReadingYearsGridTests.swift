import Foundation
import Testing
@testable import Shiori

/// The years the statistics show before « Voir plus »: whole years, while
/// they hold about eighty covers, one at least.
struct ReadingYearsGridTests {
    private func years(_ counts: [Int]) -> [ReadingYear] {
        counts.enumerated().map { index, count in
            let year = 2026 - index
            let books = (0..<count).map { Book(id: "\(year)-\($0)", title: "Livre", authors: [], status: .read) }
            return ReadingYear(year: year, count: count, books: books)
        }
    }

    @Test func yearsJoinWhileTheyHoldEightyCovers() {
        #expect(ReadingYearsGrid.shownCount(of: years([40, 20, 25]), pages: 1) == 2)
        #expect(ReadingYearsGrid.shownCount(of: years([15, 15, 15, 15, 15]), pages: 1) == 5)
        #expect(ReadingYearsGrid.shownCount(of: years([56, 21, 4, 1, 1]), pages: 1) == 2)
    }

    @Test func aYearPastTheMeasureStillShowsAlone() {
        #expect(ReadingYearsGrid.shownCount(of: years([63, 63, 10]), pages: 1) == 1)
        #expect(ReadingYearsGrid.shownCount(of: years([63, 63, 10]), pages: 2) == 3)
    }

    @Test func voirPlusAddsTheNextPage() {
        #expect(ReadingYearsGrid.shownCount(of: years([56, 21, 4, 1, 1]), pages: 2) == 5)
        #expect(ReadingYearsGrid.shownCount(of: years([50, 50, 50, 50]), pages: 2) == 2)
        #expect(ReadingYearsGrid.shownCount(of: [], pages: 1) == 0)
    }
}
