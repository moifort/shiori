import Foundation
import Testing
@testable import Shiori

struct CommentThreadTests {
    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Europe/Paris")!
        return calendar
    }

    private func day(_ month: Int, _ day: Int) -> Date {
        calendar.date(from: DateComponents(year: 2026, month: month, day: day, hour: 12))!
    }

    private func friend(
        _ id: String, rating: Double? = nil, favorite: Bool = false, note: String? = nil, on date: Date
    ) -> FriendOpinion {
        FriendOpinion(
            friendId: id, friendName: id.capitalized, bookId: "\(id)-1",
            rating: rating, favorite: favorite, note: note, saidAt: date
        )
    }

    @Test func aFriendsNoteComesBeforeTheirVerdictAndSignsOnlyTheLastLine() {
        let guillaume = friend("guillaume", rating: 4, note: "Le meilleur.", on: day(10, 12))

        let lines = CommentThread.lines(opinions: [guillaume], note: nil, noteDate: nil, calendar: calendar)

        #expect(lines.count == 3)
        guard case .month = lines[0],
              case let .friend(_, note, noteNamed, noteSigned, noteIsVerdict) = lines[1],
              case let .friend(_, verdict, verdictNamed, verdictSigned, verdictIsVerdict) = lines[2]
        else { Issue.record("unexpected lines \(lines)"); return }
        #expect(note == "Le meilleur.")
        #expect(noteNamed && !noteSigned && !noteIsVerdict)
        #expect(verdict == CommentThread.verdict(of: guillaume))
        #expect(!verdictNamed && verdictSigned && verdictIsVerdict)
    }

    @Test func theReadersNoteTakesItsPlaceAndAMonthIsWrittenOnce() {
        let october = friend("guillaume", rating: 4, on: day(10, 12))
        let early = friend("camille", favorite: true, on: day(12, 2))
        let later = friend("sophie", rating: 3, on: day(12, 4))

        let lines = CommentThread.lines(
            opinions: [later, october, early], note: "À moi.", noteDate: day(12, 3), calendar: calendar
        )

        let months = lines.filter { if case .month = $0 { true } else { false } }
        #expect(months.count == 2)
        #expect(lines.map(\.id) == [
            lines[0].id, "guillaume-verdict", lines[2].id, "camille-verdict", "mine", "sophie-verdict",
        ])
    }

    @Test func anUndatedNoteClosesTheConversation() {
        let lines = CommentThread.lines(
            opinions: [friend("camille", rating: 5, on: day(12, 2))], note: "À moi.", noteDate: nil,
            calendar: calendar
        )

        #expect(lines.last == .mine("À moi."))
    }

    @Test func aHeartReadsAsLovedWithoutAScore() {
        #expect(CommentThread.verdict(of: friend("c", rating: 5, favorite: true, on: .now)) == String(localized: "J'ai adoré ❤️"))
        #expect(CommentThread.verdict(of: friend("c", on: .now)) == nil)
    }
}
