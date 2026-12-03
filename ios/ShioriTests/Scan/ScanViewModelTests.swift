import Foundation
import Testing
import UIKit
@testable import Shiori

@MainActor
struct ScanViewModelTests {
    @Test func recognisedCoverGoesToReview() async {
        let viewModel = ScanViewModel(client: .preview)

        await viewModel.capture(Data([1]))

        #expect(viewModel.step == .review)
        #expect(viewModel.draft?.title == "Dune")
    }

    @Test func guessedEditionKeepsThePhotographedCover() async throws {
        var client = ScanClient.preview
        client.scan = { _ in
            var scanned = ScannedBook.preview
            scanned.editionGuessed = true
            scanned.coverBox = CGRect(x: 0.25, y: 0.1, width: 0.5, height: 0.8)
            return scanned
        }
        let viewModel = ScanViewModel(client: client)

        await viewModel.capture(Self.photo)

        let cropped = try #require(viewModel.draft?.coverPhoto.flatMap(UIImage.init(data:)))
        #expect(cropped.size.width == 100)
        #expect(cropped.size.height == 320)
        #expect(viewModel.draft?.coverPhotoFile != nil)
    }

    @Test func editionTheLookupNamedKeepsNoPhoto() async {
        var client = ScanClient.preview
        client.scan = { _ in
            var scanned = ScannedBook.preview
            scanned.coverBox = CGRect(x: 0.25, y: 0.1, width: 0.5, height: 0.8)
            return scanned
        }
        let viewModel = ScanViewModel(client: client)

        await viewModel.capture(Self.photo)

        #expect(viewModel.draft?.coverPhoto == nil)
    }

    /// A 200 × 400 photo, as the scan sends one.
    private static let photo: Data = UIGraphicsImageRenderer(
        size: CGSize(width: 200, height: 400), format: .pixelExact
    ).image { context in
        UIColor.red.setFill()
        context.fill(CGRect(x: 0, y: 0, width: 200, height: 400))
    }.jpegData(compressionQuality: 0.9)!

    @Test func unreadCoverSaysNoResult() async {
        var client = ScanClient.preview
        client.scan = { _ in ScannedBook(recognized: false) }
        let viewModel = ScanViewModel(client: client)

        await viewModel.capture(Data([1]))

        #expect(viewModel.step == .noResult)
    }

    @Test func spentAllowanceOpensThePaywall() async {
        var client = ScanClient.preview
        client.scan = { _ in throw APIError.domain(code: "QUOTA_EXHAUSTED", messages: []) }
        let viewModel = ScanViewModel(client: client)

        await viewModel.capture(Data([1]))

        #expect(viewModel.paywallShown)
        #expect(viewModel.step == .camera)
    }

    @Test func failedAnalysisKeepsTheShotForARetry() async {
        let fails = Flag()
        fails.isOn = true
        var client = ScanClient.preview
        client.scan = { _ in
            if fails.isOn { throw Boom() }
            return .preview
        }
        let viewModel = ScanViewModel(client: client)
        await viewModel.capture(Data([1]))
        #expect(viewModel.step == .failed)

        fails.isOn = false
        await viewModel.retry()

        #expect(viewModel.step == .review)
    }

    @Test func saveFilesARenamedSagaThenRatesThenHearts() async {
        let calls = Calls()
        var client = ScanClient.preview
        client.add = { draft in
            calls.record("add series=\(draft.series?.name ?? "none")")
            return .preview
        }
        client.update = { _, _ in
            calls.record("file")
            return .preview
        }
        client.rate = { _, stars in
            calls.record("rate \(stars.starsText)")
            return .preview
        }
        client.setFavorite = { _, _ in
            calls.record("heart")
            return .preview
        }
        let viewModel = ScanViewModel(client: client)
        var draft = ScannedBook.preview.asDraft
        draft.series = SeriesMembership(id: "dune", name: "Dune", volume: 1, kind: .main)
        draft.rating = 5
        draft.favorite = true

        let book = await viewModel.save(draft, series: SeriesPlacement(name: "Le cycle de Dune", volume: 1))

        #expect(book != nil)
        #expect(calls.all == ["add series=none", "file", "rate 5", "heart"])
    }

    @Test func refusedAddSaysSo() async {
        var client = ScanClient.preview
        client.add = { _ in throw Boom() }
        let viewModel = ScanViewModel(client: client)

        let book = await viewModel.save(ScannedBook.preview.asDraft)

        #expect(book == nil)
        #expect(viewModel.error != nil)
    }

    @Test func seriesAddsTheVolumesOutThatAreLacking() async throws {
        let calls = Calls()
        var client = ScanClient.preview
        client.add = { draft in
            calls.record("add \(draft.title) #\(draft.series?.volume ?? 0) \(draft.language?.rawValue ?? "-")")
            return .preview
        }
        client.sagaVolumes = { _, _ in
            [
                .missing(key: "1", number: 1, title: "Tome 1", forthcoming: false),
                .missing(key: "3", number: 3, title: "Tome 3", forthcoming: false),
                .missing(key: "2", number: 2, title: "Tome 2", forthcoming: false),
                .missing(key: "4", number: 4, title: "Tome 4", forthcoming: true),
            ]
        }
        client.scan = { _ in
            ScannedBook(
                recognized: true, title: "Tome 2", authors: ["A"],
                series: SeriesMembership(id: "s", name: "Saga", volume: 2, kind: .main)
            )
        }
        let viewModel = ScanViewModel(client: client)
        await viewModel.capture(Data([1]))
        await viewModel.loadSagaVolumes(language: .fr)
        var draft = try #require(viewModel.draft)
        draft.language = .fr

        let book = await viewModel.saveSeries(draft)

        #expect(book != nil)
        #expect(calls.all == ["add Tome 2 #2 fr", "add Tome 1 #1 fr", "add Tome 3 #3 fr"])
    }

    @Test func anotherEditionAddsEveryVolumeOutInIt() async throws {
        let calls = Calls()
        var client = ScanClient.preview
        client.add = { draft in
            calls.record("add \(draft.title) #\(draft.series?.volume ?? 0) \(draft.language?.rawValue ?? "-") \(draft.format.rawValue) \(draft.series?.id ?? "-")")
            return .preview
        }
        client.sagaVolumes = { id, _ in
            calls.record("read \(id)")
            return []
        }
        client.cataloguedSagaVolumes = { id, language, proposal in
            calls.record("build \(id) \(language?.rawValue ?? "-") \(proposal?.name ?? "-")")
            return [
                .missing(key: "1", number: 1, title: "L'Empire du silence", forthcoming: false),
                .missing(key: "2", number: 2, title: "La Marche des hurleurs", forthcoming: false),
                .missing(key: "3", number: 3, title: "Tome 3", forthcoming: true),
            ]
        }
        client.scan = { _ in
            ScannedBook(
                recognized: true, title: "Kingdoms of Death", authors: ["Christopher Ruocchio"],
                series: SeriesMembership(id: "sun-eater--christopher-ruocchio~en", name: "The Sun Eater", volume: 4, kind: .main)
            )
        }
        let viewModel = ScanViewModel(client: client)
        await viewModel.capture(Data([1]))
        var draft = try #require(viewModel.draft)
        draft.language = .en

        let saved = await viewModel.saveSeries(draft, in: SeriesEdition(language: .fr, format: .audiobook))

        let id = "sun-eater--christopher-ruocchio--audio~fr"
        #expect(saved == .series(id))
        #expect(calls.all == [
            "read \(id)",
            "build \(id) fr The Sun Eater",
            "add L'Empire du silence #1 fr audiobook \(id)",
            "add La Marche des hurleurs #2 fr audiobook \(id)",
        ])
    }

    @Test func anEditionWithNothingOutIsSaid() async throws {
        var client = ScanClient.preview
        client.add = { _ in Issue.record("nothing to add"); return .preview }
        client.scan = { _ in
            ScannedBook(
                recognized: true, title: "Tome 1", authors: ["A"],
                series: SeriesMembership(id: "s~en", name: "Saga", volume: 1, kind: .main)
            )
        }
        let viewModel = ScanViewModel(client: client)
        await viewModel.capture(Data([1]))
        var draft = try #require(viewModel.draft)
        draft.language = .en

        let saved = await viewModel.saveSeries(draft, in: SeriesEdition(language: .fr, format: .book))

        #expect(saved == nil)
        #expect(viewModel.error != nil)
    }

    @Test func theEditionsOfferedFollowTheScan() {
        var english = BookDraft(title: "T")
        english.language = .en
        #expect(SeriesEdition.offered(for: english, appLanguage: .fr) == [
            SeriesEdition(language: .en, format: .book),
            SeriesEdition(language: .fr, format: .book),
            SeriesEdition(language: .fr, format: .audiobook),
        ])
        var french = BookDraft(title: "T")
        french.language = .fr
        #expect(SeriesEdition.offered(for: french, appLanguage: .fr) == [
            SeriesEdition(language: .fr, format: .book),
            SeriesEdition(language: .fr, format: .audiobook),
        ])
        #expect(SeriesEdition(language: .fr, format: .book).seriesId(from: "saga--a--audio~en") == "saga--a~fr")
        #expect(SeriesEdition(language: nil, format: .audiobook).seriesId(from: "saga--a") == "saga--a--audio")
        #expect("firefall--peter-watts--audio~fr".heardSaga)
        #expect(!"firefall--peter-watts~fr".heardSaga)
        #expect(SeriesEdition(language: .fr, format: .book).seriesId(from: "firefall--peter-watts--audio~fr") == "firefall--peter-watts~fr")
    }

    @Test func aSagaNobodyCataloguedIsCataloguedForTheReview() async throws {
        let calls = Calls()
        var client = ScanClient.preview
        // Nobody opened the saga yet: the stored read knows no volume.
        client.sagaVolumes = { _, _ in [] }
        client.cataloguedSagaVolumes = { id, language, proposal in
            calls.record("build \(id) \(language?.rawValue ?? "-") \(proposal?.name ?? "-") / \(proposal?.author ?? "-")")
            return [
                .missing(key: "1", number: 1, title: "Empire of Silence", forthcoming: false),
                .missing(key: "4", number: 4, title: "Kingdoms of Death", forthcoming: false),
            ]
        }
        client.scan = { _ in
            ScannedBook(
                recognized: true, title: "Kingdoms of Death", authors: ["Christopher Ruocchio"],
                series: SeriesMembership(id: "sun-eater~en", name: "The Sun Eater", volume: 4, kind: .main)
            )
        }
        let viewModel = ScanViewModel(client: client)
        await viewModel.capture(Data([1]))
        await viewModel.loadSagaVolumes(language: .en)

        #expect(calls.all == ["build sun-eater~en en The Sun Eater / Christopher Ruocchio"])
        #expect(viewModel.sagaVolumes.volumesToComplete(besides: 4).map(\.number) == [1])
    }

    @Test func theReviewSaysTheCatalogueIsBeingBuilt() async throws {
        final class Watched: @unchecked Sendable { var viewModel: ScanViewModel? }
        let watched = Watched()
        let calls = Calls()
        var client = ScanClient.preview
        client.sagaVolumes = { _, _ in [] }
        client.cataloguedSagaVolumes = { _, _, _ in
            let building = await MainActor.run { watched.viewModel?.isCataloguingSaga ?? false }
            calls.record("building \(building)")
            return [.missing(key: "1", number: 1, title: "Tome 1", forthcoming: false)]
        }
        client.scan = { _ in
            ScannedBook(
                recognized: true, title: "Tome 2", authors: ["A"],
                series: SeriesMembership(id: "s", name: "Saga", volume: 2, kind: .main)
            )
        }
        let viewModel = ScanViewModel(client: client)
        watched.viewModel = viewModel
        await viewModel.capture(Data([1]))
        await viewModel.loadSagaVolumes(language: nil)

        #expect(calls.all == ["building true"])
        #expect(!viewModel.isCataloguingSaga)
    }

    @Test func aCatalogueAlreadyStoredIsNotAskedAgain() async throws {
        let calls = Calls()
        var client = ScanClient.preview
        client.sagaVolumes = { _, _ in [.missing(key: "1", number: 1, title: "Tome 1", forthcoming: false)] }
        client.cataloguedSagaVolumes = { _, _, _ in
            calls.record("build")
            return []
        }
        client.scan = { _ in
            ScannedBook(
                recognized: true, title: "Tome 2", authors: ["A"],
                series: SeriesMembership(id: "s", name: "Saga", volume: 2, kind: .main)
            )
        }
        let viewModel = ScanViewModel(client: client)
        await viewModel.capture(Data([1]))
        await viewModel.loadSagaVolumes(language: nil)

        #expect(calls.all.isEmpty)
        #expect(viewModel.sagaVolumes.count == 1)
    }

    @Test func aSagaAlreadyInTheLibraryIsNotCompletedFromTheScan() {
        let row: [SeriesStripItem] = [
            .owned(Book(id: "t1", title: "Tome 1", authors: [], series: SeriesMembership(id: "s", name: "Saga", volume: 1, kind: .main), status: .read)),
            .missing(key: "2", number: 2, title: "Tome 2", forthcoming: false),
        ]

        #expect(row.volumesToComplete(besides: 3).isEmpty)
    }

    @Test func aFailedVolumeIsSaidAndTheOthersGoOn() async throws {
        let calls = Calls()
        var client = ScanClient.preview
        client.add = { draft in
            calls.record(draft.title)
            if draft.title == "Tome 2" { throw Boom() }
            return .preview
        }
        client.sagaVolumes = { _, _ in
            [
                .missing(key: "2", number: 2, title: "Tome 2", forthcoming: false),
                .missing(key: "3", number: 3, title: "Tome 3", forthcoming: false),
            ]
        }
        client.scan = { _ in
            ScannedBook(
                recognized: true, title: "Tome 1", authors: ["A"],
                series: SeriesMembership(id: "s", name: "Saga", volume: 1, kind: .main)
            )
        }
        let viewModel = ScanViewModel(client: client)
        await viewModel.capture(Data([1]))
        await viewModel.loadSagaVolumes(language: nil)
        let draft = try #require(viewModel.draft)

        let book = await viewModel.saveSeries(draft)

        #expect(book != nil)
        #expect(calls.all == ["Tome 1", "Tome 2", "Tome 3"])
        #expect(viewModel.error != nil)
    }

    @Test func nothingToAwaitWithoutALanguage() async {
        let viewModel = ScanViewModel(client: .preview)

        await viewModel.loadAwaitable(language: nil, format: .book)
        #expect(viewModel.awaitable.isEmpty)

        await viewModel.loadAwaitable(language: .en, format: .book)
        #expect(viewModel.awaitable == [.audiobook])
    }
}

@MainActor
struct ShelfImportViewModelTests {
    @Test func detectionTicksWhatCanBeAdded() async {
        let viewModel = ShelfImportViewModel(client: .preview)

        await viewModel.detect(Data([1]))

        #expect(viewModel.step == .checklist)
        // Fondation is owned and the fourth spine unread: both left unticked.
        #expect(viewModel.ticked == [0, 1, 4])
        #expect(viewModel.remainingScans == 94)
    }

    @Test func nothingFoundSaysNoResult() async {
        var client = ScanClient.preview
        client.detectShelf = { _ in [] }
        let viewModel = ShelfImportViewModel(client: client)

        await viewModel.detect(Data([1]))

        #expect(viewModel.step == .noResult)
    }

    @Test func premiumOnlyOpensThePaywall() async {
        var client = ScanClient.preview
        client.detectShelf = { _ in throw APIError.domain(code: "PREMIUM_REQUIRED", messages: []) }
        let viewModel = ShelfImportViewModel(client: client)

        await viewModel.detect(Data([1]))

        #expect(viewModel.paywallShown)
    }

    @Test func moreTickedThanScansLeftIsSaid() async {
        var client = ScanClient.preview
        client.remainingScans = { 2 }
        let viewModel = ShelfImportViewModel(client: client)

        await viewModel.detect(Data([1]))

        #expect(viewModel.exceedsAllowance)
    }
}
