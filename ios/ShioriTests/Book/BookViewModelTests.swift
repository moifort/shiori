import Foundation
import Testing
@testable import Shiori

@MainActor
struct BookViewModelTests {
    @Test func loadShowsTheBook() async {
        let viewModel = BookViewModel(bookId: "preview", client: .preview, caching: false)

        await viewModel.load()

        #expect(viewModel.book?.id == Book.preview.id)
        #expect(viewModel.isLoading == false)
    }

    /// A library row as the server lists it: what a list hands the page.
    private var row: Book {
        var row = Book(id: "preview", title: "Le Nom du vent", authors: ["Patrick Rothfuss"], status: .reading)
        row.shelvedAt = Date(timeIntervalSince1970: 1_700_000_000)
        return row
    }

    @Test func opensOnTheRowThatWasTappedThenCompletes() async {
        let viewModel = BookViewModel(bookId: "preview", seed: row, client: .preview, caching: false)

        #expect(viewModel.book?.title == "Le Nom du vent")
        #expect(viewModel.isPartial)
        #expect(viewModel.completion == .loading)

        await viewModel.load()

        #expect(viewModel.book == Book.preview)
        #expect(viewModel.isPartial == false)
        #expect(viewModel.completion == nil)
    }

    @Test func opensOnAHomeCardWithoutGuessingTheHeart() async {
        // A dashboard card: the hero's worth, no shelving day, no favourite.
        let card = Book(id: "preview", title: "Le Nom du vent", authors: ["Patrick Rothfuss"], status: .reading)

        let viewModel = BookViewModel(bookId: "preview", card: card, client: .preview, caching: false)

        #expect(viewModel.book?.title == "Le Nom du vent")
        #expect(viewModel.isPartial)
        #expect(viewModel.awaitsFavorite)

        await viewModel.load()

        #expect(viewModel.book == Book.preview)
        #expect(viewModel.isPartial == false)
        #expect(viewModel.awaitsFavorite == false)
    }

    @Test func aCoverDrawnForAStripIsNoRowToOpenOn() {
        // A saga's volume as its strip draws it: no author, no shelving day.
        let cover = Book(id: "preview", title: "Tome 2", authors: [], status: .toRead)

        let viewModel = BookViewModel(bookId: "preview", seed: cover, client: .preview, caching: false)

        #expect(viewModel.book == nil)
        #expect(viewModel.isPartial == false)
    }

    @Test func aFailedLoadOverTheRowIsSaid() async {
        var client = BookClient.preview
        client.book = { _ in throw Boom() }
        let viewModel = BookViewModel(bookId: "preview", seed: row, client: client, caching: false)

        await viewModel.load()

        #expect(viewModel.isPartial)
        #expect(viewModel.errorMessage != nil)
    }

    @Test func aWriteOverTheRowBringsTheWholeRecord() async {
        let viewModel = BookViewModel(bookId: "preview", seed: row, client: .preview, caching: false)

        await viewModel.setStatus(.read)

        #expect(viewModel.isPartial == false)
    }

    @Test func aFailedRefreshOverTheBookSaysNothing() async {
        let fails = Flag()
        var client = BookClient.preview
        client.book = { _ in
            if fails.isOn { throw Boom() }
            return .preview
        }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)
        await viewModel.load()
        fails.isOn = true

        await viewModel.load()

        #expect(viewModel.book?.id == Book.preview.id)
        #expect(viewModel.errorMessage == nil)
    }

    @Test func pageRecordedThenTheBookGivenUp() async {
        let calls = Calls()
        var client = BookClient.preview
        client.recordPage = { _, page in
            calls.record("page \(page)")
            var book = Book.preview
            book.currentPage = page
            return book
        }
        client.setStatus = { _, status in
            calls.record("status \(status.rawValue)")
            var book = Book.preview
            book.currentPage = 226
            book.status = status
            return book
        }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)
        await viewModel.load()

        let saved = await viewModel.recordPage(226, then: .dropped)

        #expect(saved)
        #expect(calls.all == ["page 226", "status \(ReadingStatus.dropped.rawValue)"])
        #expect(viewModel.book?.currentPage == 226)
        #expect(viewModel.book?.status == .dropped)
    }

    @Test func failedPageLeavesTheStatusAlone() async {
        let calls = Calls()
        var client = BookClient.preview
        client.recordPage = { _, _ in throw Boom() }
        client.setStatus = { _, status in
            calls.record("status")
            return Book.preview
        }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)
        await viewModel.load()

        let saved = await viewModel.recordPage(226, then: .read)

        #expect(!saved)
        #expect(calls.all.isEmpty)
        #expect(viewModel.errorMessage != nil)
    }

    @Test func readingProgressIsReadOffThePages() {
        var book = Book.preview
        book.pageCount = 662
        book.currentPage = 214
        #expect(book.readingProgress == 32)
        book.currentPage = 661
        #expect(book.readingProgress == 99)
        book.pageCount = nil
        #expect(book.readingProgress == nil)
    }

    @Test func missingBookSaysSo() async {
        var client = BookClient.preview
        client.book = { _ in throw Boom() }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)

        await viewModel.load()

        #expect(viewModel.book == nil)
        #expect(viewModel.errorMessage != nil)
    }

    @Test func shelfBookIsDescribedOnFirstOpening() async {
        var client = BookClient.preview
        client.book = { _ in .previewFromShelf }
        client.describe = { _ in
            var book = Book.previewFromShelf
            book.synopsis = "Luffy prend la mer."
            book.awaitingDescription = false
            return book
        }
        let viewModel = BookViewModel(bookId: "2", client: client, caching: false)
        await viewModel.load()

        let changed = await viewModel.describeIfAwaiting()

        #expect(changed)
        #expect(viewModel.book?.synopsis == "Luffy prend la mer.")
        #expect(viewModel.isDescribing == false)
    }

    @Test func describedBookIsNotAskedAgain() async {
        var client = BookClient.preview
        client.describe = { _ in throw Boom() }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)
        await viewModel.load()

        #expect(await viewModel.describeIfAwaiting() == false)
        #expect(viewModel.errorMessage == nil)
    }

    @Test func failedDescriptionKeepsTheSpineSilently() async {
        var client = BookClient.preview
        client.book = { _ in .previewFromShelf }
        client.describe = { _ in throw Boom() }
        let viewModel = BookViewModel(bookId: "2", client: client, caching: false)
        await viewModel.load()

        #expect(await viewModel.describeIfAwaiting() == false)
        #expect(viewModel.book?.awaitingDescription == true)
        #expect(viewModel.errorMessage == nil)
    }

    @Test func writeAnsweredBeforeTheDescriptionKeepsIt() async {
        let described = {
            var book = Book.previewFromShelf
            book.synopsis = "Luffy prend la mer."
            book.awaitingDescription = false
            return book
        }()
        var client = BookClient.preview
        client.book = { _ in described }
        // The stars were written before the description landed on the server.
        client.rate = { _, stars in
            var book = Book.previewFromShelf
            book.rating = stars
            return book
        }
        let viewModel = BookViewModel(bookId: "2", client: client, caching: false)
        await viewModel.load()

        await viewModel.rate(4)

        #expect(viewModel.book?.synopsis == "Luffy prend la mer.")
    }

    @Test func mutationTakesTheServersRecord() async {
        let viewModel = BookViewModel(bookId: "preview", client: .preview, caching: false)
        await viewModel.load()

        await viewModel.rate(5)

        #expect(viewModel.book?.rating == 5)
        #expect(viewModel.isSaving == false)
    }

    @Test func refusedMutationKeepsTheBook() async {
        var client = BookClient.preview
        client.setFavorite = { _, _ in throw Boom() }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)
        await viewModel.load()
        let before = viewModel.book?.favorite

        await viewModel.setFavorite(!(before ?? false))

        #expect(viewModel.book?.favorite == before)
        #expect(viewModel.errorMessage != nil)
    }

    @Test func saveSendsTheRatingOnlyWhenItMoved() async {
        let ratings = Calls()
        var client = BookClient.preview
        client.save = { _, _, rating in
            ratings.record(rating.map { $0?.starsText ?? "nil" } ?? "unchanged")
            return .preview
        }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)
        await viewModel.load()
        let current = viewModel.book?.rating

        _ = await viewModel.save(BookCorrection(), rating: current)
        _ = await viewModel.save(BookCorrection(), rating: 1)

        #expect(ratings.all == ["unchanged", "1"])
    }

    @Test func saveMovesTheStatusBeforeTheCorrection() async {
        let calls = Calls()
        var client = BookClient.preview
        client.setStatus = { _, status in
            calls.record("status \(status.rawValue)")
            var book = Book.preview
            book.status = status
            return book
        }
        client.save = { _, _, _ in
            calls.record("save")
            return nil
        }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)
        await viewModel.load()

        let saved = await viewModel.save(BookCorrection(), rating: viewModel.book?.rating, status: .toRead)

        #expect(saved)
        #expect(calls.all == ["status \(ReadingStatus.toRead.rawValue)", "save"])
        #expect(viewModel.book?.status == .toRead)
    }

    @Test func saveLeavesAnUnmovedStatusAlone() async {
        let calls = Calls()
        var client = BookClient.preview
        client.setStatus = { _, status in
            calls.record("status")
            return .preview
        }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)
        await viewModel.load()

        _ = await viewModel.save(BookCorrection(), rating: viewModel.book?.rating, status: viewModel.book?.status)

        #expect(calls.all.isEmpty)
    }

    @Test func refusedSaveKeepsTheFormOpen() async {
        var client = BookClient.preview
        client.save = { _, _, _ in throw Boom() }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)
        await viewModel.load()

        let saved = await viewModel.save(BookCorrection(), rating: nil)

        #expect(saved == false)
        #expect(viewModel.errorMessage != nil)
    }

    @Test func coversAreSoughtAfreshEachTimeThePickerOpens() async {
        var client = BookClient.preview
        client.coverChoices = { _ in throw Boom() }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)

        await viewModel.loadCoverChoices()
        #expect(viewModel.coverChoices == nil)
        #expect(viewModel.coverChoicesFailed != nil)

        client.coverChoices = { _ in CoverChoice.previews }
        let retried = BookViewModel(bookId: "preview", client: client, caching: false)
        await retried.loadCoverChoices()
        #expect(retried.coverChoices == CoverChoice.previews)
        #expect(retried.coverChoicesFailed == nil)
    }

    @Test func thePhotoIsChosenWithoutAnAddress() async {
        let sent = Sent()
        var client = BookClient.preview
        client.chooseCover = { _, url in
            await sent.record(url)
            return .preview
        }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)
        await viewModel.load()
        let photo = CoverChoice(source: .photo, url: URL(string: "https://fake.store/photo.jpg")!, isCurrent: false)
        let amazon = CoverChoice.previews[2]

        #expect(await viewModel.chooseCover(photo))
        #expect(await viewModel.chooseCover(amazon))

        #expect(await sent.urls == [nil, amazon.url])
    }

    @Test func aRefusedCoverKeepsThePickerOpen() async {
        var client = BookClient.preview
        client.chooseCover = { _, _ in throw Boom() }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)
        await viewModel.load()

        let chosen = await viewModel.chooseCover(CoverChoice.previews[1])

        #expect(chosen == false)
        #expect(viewModel.errorMessage != nil)
        #expect(viewModel.isSaving == false)
    }

    @Test func awaitedEditionShowsAtOnceAndCanBeGivenUp() async {
        let viewModel = BookViewModel(bookId: "preview", client: .preview, caching: false)
        await viewModel.load()

        viewModel.awaitEdition(.audiobook)
        #expect(viewModel.offer.awaited.map(\.format) == [.audiobook])

        await viewModel.stopAwaiting(viewModel.offer.awaited[0])
        #expect(viewModel.offer.awaited.isEmpty)
    }

    @Test func refusedAwaitIsTakenBackAndSaid() async {
        var client = BookClient.preview
        client.awaitEdition = { _, _ in throw Boom() }
        let viewModel = BookViewModel(bookId: "preview", client: client, caching: false)
        await viewModel.load()

        viewModel.awaitEdition(.book)
        // Giving it up waits for the answer, which is a refusal.
        await viewModel.stopAwaiting(viewModel.offer.awaited[0])

        #expect(viewModel.offer.awaited.isEmpty)
        #expect(viewModel.awaitFailed != nil)
    }
}

/// The addresses a cover was chosen with, in order.
private actor Sent {
    private(set) var urls: [URL?] = []
    func record(_ url: URL?) { urls.append(url) }
}
