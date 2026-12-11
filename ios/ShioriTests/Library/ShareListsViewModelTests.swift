import Foundation
import Testing
@testable import Shiori

private struct Unreachable: Error {}

@MainActor
struct ShareListsViewModelTests {
    private func client(
        books: [Book] = [],
        wishlist: Wishlist = Wishlist(),
        failing: Bool = false,
        reads: ShareReads = ShareReads()
    ) -> ShareListsClient {
        ShareListsClient(
            shelf: { _, _, _ in
                await reads.add()
                if failing { throw Unreachable() }
                return LibraryPageResult(books: books, hasMore: false)
            },
            lovedSeries: { _ in [] },
            wishlist: {
                await reads.add()
                if failing { throw Unreachable() }
                return wishlist
            }
        )
    }

    @Test func nothingIsReadUntilAListIsPicked() async {
        let reads = ShareReads()
        _ = ShareListsViewModel(client: client(reads: reads))
        #expect(await reads.count == 0)
    }

    @Test func aListWithBooksGoesToTheShareSheet() async {
        let loved = Book(id: "dune", title: "Dune", authors: ["Frank Herbert"], status: .read)
        let model = ShareListsViewModel(client: client(books: [loved]))
        await model.share(.loved)
        #expect(model.shared?.text.contains("Dune") == true)
        #expect(model.notice == nil)
        #expect(model.reading == nil)
    }

    @Test func anEmptyListSaysSoInsteadOfSharing() async {
        let model = ShareListsViewModel(client: client())
        await model.share(.wishlist)
        #expect(model.notice == .empty(.wishlist))
        #expect(model.shared == nil)
    }

    @Test func aListThatCannotBeReadSaysSo() async {
        let model = ShareListsViewModel(client: client(failing: true))
        await model.share(.readLastYear)
        #expect(model.notice == .failed)
        #expect(model.shared == nil)
        #expect(model.reading == nil)
    }

    @Test func aListPickedAgainIsReadAgain() async {
        let reads = ShareReads()
        let model = ShareListsViewModel(client: client(reads: reads))
        await model.share(.wishlist)
        await model.share(.wishlist)
        #expect(await reads.count == 2)
    }
}

private actor ShareReads {
    private(set) var count = 0
    func add() { count += 1 }
}
