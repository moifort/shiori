import Foundation
import Testing
@testable import Shiori

private func book(
    _ id: String,
    genre: BookGenre? = nil,
    added: Date? = nil,
    status: ReadingStatus = .toRead
) -> Book {
    var book = Book(id: id, title: id, authors: ["Frank Herbert"], status: status)
    book.genre = genre
    book.shelvedAt = added
    return book
}

private let december = Date(timeIntervalSince1970: 1_796_000_000)
private let october = Date(timeIntervalSince1970: 1_791_000_000)

private func pick(_ book: Book, award: AwardMention? = nil) -> PilePick { PilePick(book: book, award: award) }

struct PileShelfTests {
    private let dune = book("dune", genre: .scienceFiction, added: october)
    private let silo = book("silo", genre: .scienceFiction, added: december, status: .reading)
    private let piranesi = book("piranesi", genre: .fantasy, added: december)

    private var pile: Pile {
        Pile(sections: [
            PileSection(kind: .toFinish, picks: [pick(silo)]),
            PileSection(kind: .recentlyAdded, picks: [pick(piranesi), pick(dune)]),
            PileSection(kind: .awarded, picks: [pick(dune, award: AwardMention(award: .hugo, year: 1966))]),
            PileSection(kind: .newAuthors, picks: [pick(piranesi)]),
        ])
    }

    @Test func listsEveryBookOnceWithEverySectionHoldingIt() {
        let entries = pile.shelfEntries
        #expect(entries.map(\.id) == ["silo", "piranesi", "dune"])
        #expect(entries.first { $0.id == "dune" }?.kinds == [.recentlyAdded, .awarded])
        #expect(entries.first { $0.id == "dune" }?.award?.award == .hugo)
    }

    @Test func narrowsToAReasonAndAGenre() {
        let entries = pile.shelfEntries
        #expect(entries.narrowed(kind: .awarded, genre: nil).map(\.id) == ["dune"])
        #expect(entries.narrowed(kind: nil, genre: .fantasy).map(\.id) == ["piranesi"])
        #expect(entries.narrowed(kind: .newAuthors, genre: .scienceFiction).isEmpty)
    }

    @Test func offersOnlyTheReasonsHeldAndNeverRecentlyAdded() {
        #expect(pile.shelfEntries.reasons == [.toFinish, .awarded, .newAuthors])
        #expect(pile.shelfEntries.genres == BookGenre.alphabetical.filter { [.fantasy, .scienceFiction].contains($0) })
    }

    @Test func cutsTheBooksByTheMonthTheyWereAdded() {
        let months = pile.shelfEntries.months()
        #expect(months.count == 2)
        #expect(months[0].entries.map(\.id) == ["silo", "piranesi"])
        #expect(months[1].entries.map(\.id) == ["dune"])
    }

    @Test func aCoverSaysWhereTheBookCameFrom() {
        var lent = book("lent", added: december)
        lent.origin = BookOrigin(.friend, friendName: "Léa")
        var heard = book("heard", added: december)
        heard.origin = BookOrigin(.audible)
        #expect(PileShelfEntry(book: lent, kinds: [.recommended]).originCaption == "Chez Léa")
        #expect(PileShelfEntry(book: heard, kinds: [.toFinish]).originCaption == "Audible")
        #expect(PileShelfEntry(book: dune, kinds: [.awarded]).originCaption.isEmpty)
    }

    @Test func theMenuCallsLaSuiteSeriesToContinue() {
        #expect(PileSectionKind.nextVolume.shelfTitle == "Séries à continuer")
        #expect(PileSectionKind.awarded.shelfTitle == PileSectionKind.awarded.title)
    }

    @Test func theLibraryOffersThePileRowOnlyWithABookToReadOrOpen() {
        #expect(!LibraryShelves().offersPile)
        #expect(LibraryShelves(toRead: [dune]).offersPile)
        #expect(LibraryShelves(recent: [silo]).offersPile)
        #expect(!LibraryShelves(recent: [book("lu", status: .read)]).offersPile)
    }
}
