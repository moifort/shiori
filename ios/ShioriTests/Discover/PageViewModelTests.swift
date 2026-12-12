import Foundation
import Testing
@testable import Shiori

@MainActor
struct SuggestionViewModelTests {
    @Test func anAdditionGoesOnTheShelfInTheAppsLanguage() async {
        let calls = Calls()
        var client = DiscoverClient.preview
        client.addSuggestion = { draft in
            calls.record("add \(draft.title) \(draft.status) \(draft.language.map(\.rawValue) ?? "none")")
            return "book"
        }
        let viewModel = SuggestionViewModel(suggestion: .preview, client: client)

        let accepted = await viewModel.choose(.preview, .alreadyRead(.book))

        #expect(accepted)
        #expect(calls.all == ["add Les Salauds Gentilshommes read none"])
    }

    @Test func anAdditionCarriesWhatItsPageDescribed() async {
        let sent = Calls()
        var client = DiscoverClient.preview
        client.describe = { _ in
            var release = Suggestion.preview.release
            release.isbn13 = "9782352947509"
            release.pageCount = 664
            release.genre = .fantasy
            release.synopsis = "Vaelin Al Sorna raconte."
            release.described = true
            return release
        }
        client.addSuggestion = { draft in
            sent.record(
                "\(draft.isbn13 ?? "-") \(draft.pageCount.map(String.init) ?? "-") "
                    + "\(draft.genre?.rawValue ?? "-") \(draft.synopsis ?? "-")"
            )
            return "book"
        }
        let viewModel = SuggestionViewModel(suggestion: .preview, client: client)
        await viewModel.describe()

        _ = await viewModel.choose(.preview, .add(.book))

        #expect(sent.all == ["9782352947509 664 fantasy Vaelin Al Sorna raconte."])
    }

    @Test func aRecordingTakesNoPrintedEditionsFacts() async {
        let sent = Calls()
        var client = DiscoverClient.preview
        client.describe = { _ in
            var release = Suggestion.preview.release
            release.isbn13 = "9782352947509"
            release.pageCount = 664
            release.genre = .fantasy
            release.synopsis = nil
            release.described = true
            return release
        }
        client.addSuggestion = { draft in
            sent.record(
                "\(draft.isbn13 ?? "-") \(draft.pageCount.map(String.init) ?? "-") "
                    + "\(draft.genre?.rawValue ?? "-") \(draft.synopsis ?? "-")"
            )
            return "book"
        }
        let viewModel = SuggestionViewModel(suggestion: .preview, client: client)
        await viewModel.describe()

        _ = await viewModel.choose(.preview, .add(.audiobook))

        #expect(sent.all == ["- - fantasy -"])
    }

    @Test func theCheckPressedAgainTakesTheBookOffTheShelf() async {
        let calls = Calls()
        var client = DiscoverClient.preview
        client.addSuggestion = { _ in "book" }
        client.deleteBook = { calls.record("delete \($0)") }
        let viewModel = SuggestionViewModel(suggestion: .preview, client: client)

        _ = await viewModel.choose(.preview, .alreadyRead(.book))
        _ = await viewModel.choose(.preview, .undoAlreadyRead)

        #expect(calls.all == ["delete book"])
    }

    @Test func turnedDownThenTakenBackIsToldToTheServer() async {
        let calls = Calls()
        var client = DiscoverClient.preview
        client.dismissSuggestion = { id, reason in calls.record("dismiss \(id) \(reason)") }
        client.reconsiderSuggestion = { calls.record("reconsider \($0)") }
        let viewModel = SuggestionViewModel(suggestion: .preview, client: client)

        _ = await viewModel.choose(.preview, .notInterested)
        _ = await viewModel.choose(.preview, .reconsider)

        let id = Suggestion.preview.id
        #expect(calls.all == ["dismiss \(id) notInterested", "reconsider \(id)"])
    }

    @Test func aRefusedChoiceIsSaidAndLeavesTheButtonsAsTheyWere() async {
        var client = DiscoverClient.preview
        client.dismissSuggestion = { _, _ in throw Boom() }
        let viewModel = SuggestionViewModel(suggestion: .preview, client: client)

        let accepted = await viewModel.choose(.preview, .notInterested)

        #expect(!accepted)
        #expect(viewModel.actionError != nil)
    }

    @Test func aRecordingIsHeldOnNoMedium() {
        var suggestion = Suggestion.preview
        suggestion = Suggestion(
            id: suggestion.id, format: .audiobook, title: suggestion.title,
            originalTitle: suggestion.originalTitle, originalLanguage: suggestion.originalLanguage,
            authors: suggestion.authors, reason: suggestion.reason, short: suggestion.short,
            references: suggestion.references, state: suggestion.state, watched: suggestion.watched,
            date: suggestion.date, coverURL: suggestion.coverURL, storeURL: suggestion.storeURL,
            awaitableFormats: suggestion.awaitableFormats, awaitedEditionId: suggestion.awaitedEditionId
        )
        let viewModel = SuggestionViewModel(suggestion: suggestion, client: .preview)

        let draft = viewModel.draft(status: .toRead)

        #expect(draft.format == .audiobook)
        #expect(draft.media.isEmpty)
    }

    @Test func aWaitIsAskedInTheFormatChosen() async {
        let calls = Calls()
        var client = DiscoverClient.preview
        client.awaitEdition = { draft, format, origin in
            calls.record("await \(draft.title) \(format.rawValue) \(origin.rawValue)")
            return .pending(format: format, of: draft)
        }
        let viewModel = SuggestionViewModel(suggestion: .preview, client: client)

        _ = await viewModel.choose(.preview, .await(.audiobook))

        #expect(calls.all == ["await \(Suggestion.preview.draft.title) audiobook discovery"])
    }

    @Test func theDescriptionFillsThePage() async {
        let viewModel = SuggestionViewModel(suggestion: .preview, client: .preview)

        await viewModel.describe()

        #expect(viewModel.shown.synopsis == Release.preview.synopsis)
        #expect(viewModel.isDescribing == false)
    }
}

@MainActor
struct ReleaseDescriberTests {
    @Test func aCachedAnswerNeverSaysTheAIIsAtWork() async {
        let seen = Calls()
        let describer = ReleaseDescriber(release: Suggestion.preview.release) { .preview }
        // Observed as the page would: the flag is sampled when the answer lands.
        await describer.describe()
        seen.record(describer.isDescribing ? "on" : "off")

        #expect(seen.all == ["off"])
        #expect(describer.release == .preview)
    }

    @Test func aSlowAnswerSaysTheAIIsAtWorkThenStops() async {
        // The answer waits for the test, so the grace runs out however slow the machine.
        let (answered, answer) = AsyncStream<Void>.makeStream()
        let describer = ReleaseDescriber(release: Suggestion.preview.release) {
            for await _ in answered { break }
            return .preview
        }
        async let done: Void = describer.describe()
        await eventually { describer.isDescribing }
        let midway = describer.isDescribing
        answer.yield()
        await done

        #expect(midway == true)
        #expect(describer.isDescribing == false)
        #expect(describer.release == .preview)
    }

    @Test func aReleaseTheListShowedDescribedIsNotAskedAgain() async {
        let calls = Calls()
        let describer = ReleaseDescriber(release: .preview) {
            calls.record("describe")
            return .preview
        }

        await describer.describe()

        #expect(calls.all.isEmpty)
        #expect(describer.release == .preview)
    }
}

@MainActor
struct AwaitedEditionViewModelTests {
    @Test func theDescriptionFillsThePage() async {
        let viewModel = AwaitedEditionViewModel(edition: .preview, client: .preview)

        await viewModel.describe()

        #expect(viewModel.shown.synopsis == Release.preview.synopsis)
    }

    @Test func thePageAsksTheServerByTheEditionNotByTheBook() async {
        let asked = Calls()
        var client = DiscoverClient.preview
        client.describe = { item in
            asked.record("\(item)")
            return .preview
        }
        let viewModel = AwaitedEditionViewModel(edition: .preview, client: client)

        await viewModel.describe()

        #expect(asked.all == ["\(ReleaseItem.awaitedEdition(id: AwaitedEdition.preview.id))"])
        #expect(viewModel.shown.title == Release.preview.title)
    }

    @Test func aSpentAllowanceLeavesThePagePlain() async {
        var client = DiscoverClient.preview
        client.describe = { _ in throw APIError.domain(code: "QUOTA_EXHAUSTED", messages: []) }
        let viewModel = AwaitedEditionViewModel(edition: .preview, client: client)

        await viewModel.describe()

        #expect(viewModel.shown.synopsis == AwaitedEdition.preview.cover.synopsis)
        #expect(viewModel.isDescribing == false)
    }
}

@MainActor
struct AwaitedEditionAdditionTests {
    @Test func theEditionGoesOnThePileAsShown() async {
        let calls = Calls()
        var client = DiscoverClient.preview
        client.addSuggestion = { draft in
            calls.record("\(draft.title) \(draft.format) \(draft.status)")
            return "book"
        }
        let viewModel = AwaitedEditionViewModel(edition: .preview, client: client)

        await viewModel.add()

        #expect(viewModel.added)
        #expect(calls.all == ["\(AwaitedEdition.preview.title) \(AwaitedEdition.preview.cover.format) toRead"])
    }

    @Test func aRefusalSaysWhyAndAddsNothing() async {
        var client = DiscoverClient.preview
        client.addSuggestion = { _ in throw APIError.domain(code: "BAD_USER_INPUT", messages: ["Refusé"]) }
        let viewModel = AwaitedEditionViewModel(edition: .preview, client: client)

        await viewModel.add()

        #expect(viewModel.added == false)
        #expect(viewModel.actionError != nil)
    }

    @Test func givingItUpFromThePageStopsTheWait() async {
        let calls = Calls()
        var client = DiscoverClient.preview
        client.stopAwaiting = { id in calls.record(id) }
        let viewModel = AwaitedEditionViewModel(edition: .preview, client: client)

        let stopped = await viewModel.stopAwaiting()

        #expect(stopped)
        #expect(calls.all == [AwaitedEdition.preview.id])
    }

    @Test func aFailedGiveUpSaysWhyAndKeepsThePage() async {
        var client = DiscoverClient.preview
        client.stopAwaiting = { _ in throw APIError.domain(code: "BAD_USER_INPUT", messages: ["Refusé"]) }
        let viewModel = AwaitedEditionViewModel(edition: .preview, client: client)

        let stopped = await viewModel.stopAwaiting()

        #expect(stopped == false)
        #expect(viewModel.actionError != nil)
    }
}

@MainActor
struct AwaitedEditionSagaTests {
    @Test func theCopysSagaHeadsTheEditionAndFillsTheRow() async {
        var client = DiscoverClient.preview
        client.book = { id in
            Book(
                id: id,
                title: "Les Mensonges de Locke Lamora",
                authors: ["Scott Lynch"],
                language: .fr,
                series: SeriesMembership(id: "sg", name: "Les Salauds Gentilshommes", volume: 1, kind: .main),
                status: .read
            )
        }
        client.sagaVolumes = { seriesId, language in
            [.missing(key: "\(seriesId)-2-\(language?.rawValue ?? "none")", number: 2, title: "Des horizons rouges", forthcoming: false)]
        }
        let viewModel = AwaitedEditionViewModel(edition: .preview, client: client)

        await viewModel.loadSaga()

        #expect(viewModel.shown.series?.name == "Les Salauds Gentilshommes")
        #expect(viewModel.shown.series?.volume == 1)
        #expect(viewModel.saga.volumes.map(\.id) == ["missing-sg-2-fr"])
    }

    @Test func aBookOnItsOwnHasNoRow() async {
        var client = DiscoverClient.preview
        client.book = { id in Book(id: id, title: "Seul", authors: [], status: .read) }
        let viewModel = AwaitedEditionViewModel(edition: .preview, client: client)

        await viewModel.loadSaga()

        #expect(viewModel.saga.name == nil)
        #expect(viewModel.saga.volumes.isEmpty)
    }

    @Test func awaitedFromAScanItsSagaComesFromTheEdition() async {
        var edition = AwaitedEdition.preview
        edition = AwaitedEdition(
            id: edition.id, format: .audiobook, release: edition.release, awaitedAt: nil, bookId: nil, ownerId: "me"
        )
        edition.release.series = SeriesMembership(
            id: "sun-eater--christopher-ruocchio--audio~fr", name: "The Sun Eater", volume: 4, kind: .main
        )
        var client = DiscoverClient.preview
        client.sagaVolumes = { seriesId, language in
            [.missing(key: "\(seriesId)-1-\(language?.rawValue ?? "none")", number: 1, title: "Empire of Silence", forthcoming: false)]
        }
        let viewModel = AwaitedEditionViewModel(edition: edition, client: client)

        await viewModel.loadSaga()

        #expect(viewModel.shown.series?.name == "The Sun Eater")
        #expect(viewModel.saga.volumes.map(\.id) == ["missing-sun-eater--christopher-ruocchio--audio~fr-1-fr", viewModel.shown.id])
        #expect(viewModel.saga.currentId == viewModel.shown.id)
    }
}

@MainActor
struct AnnouncedVolumeBellTests {
    @Test func theBellTurnsAtOnceAndTellsTheServer() async {
        let calls = Calls()
        var client = DiscoverClient.preview
        client.setSagaFollowed = { seriesId, followed in calls.record("\(seriesId) \(followed)") }
        let viewModel = AnnouncedVolumeViewModel(opened: .preview, client: client)

        await viewModel.toggleFollowed()

        #expect(viewModel.isFollowed == false)
        #expect(calls.all == ["dcc false"])
    }

    @Test func aRefusalTurnsTheBellBack() async {
        var client = DiscoverClient.preview
        client.setSagaFollowed = { _, _ in throw APIError.domain(code: "NOT_FOUND", messages: []) }
        let viewModel = AnnouncedVolumeViewModel(opened: .preview, client: client)

        await viewModel.toggleFollowed()

        #expect(viewModel.isFollowed == true)
    }

    @Test func theRowIsTheSagasInItsLanguage() async {
        var client = DiscoverClient.preview
        client.sagaVolumes = { seriesId, language in
            [.missing(key: "\(seriesId)-8-\(language?.rawValue ?? "none")", number: 8, title: "Le Livre du Carnage", forthcoming: true)]
        }
        let viewModel = AnnouncedVolumeViewModel(opened: .preview, client: client)

        await viewModel.loadSaga()

        #expect(viewModel.sagaVolumes.map(\.id) == ["missing-dcc-8-fr"])
    }

    /// The saga's strips read its catalogue, where the server writes the cover
    /// the page found: the lists left open are told, once, only then.
    @Test func aCoverFoundTellsTheSagasLists() async {
        let lacking = DiscoveryVolume(
            saga: .preview,
            volume: DiscoveredVolume(number: 3, title: "Mona Lisa disjoncte", date: nil, isbn13: nil, coverURL: nil)
        )
        let found = URL(string: "https://m.media-amazon.com/mona.jpg")!
        var client = DiscoverClient.preview
        client.describe = { _ in
            var release = lacking.volume.release
            release.coverURL = found
            release.described = true
            return release
        }
        let told = Calls()
        let observer = NotificationCenter.default.addObserver(
            forName: .shioriDataDidChange, object: nil, queue: nil
        ) { notice in
            if let change = notice.object as? DataChange, change == .series(id: "dcc") { told.record("dcc") }
        }
        defer { NotificationCenter.default.removeObserver(observer) }

        await AnnouncedVolumeViewModel(opened: lacking, client: client).describe()
        var drawn = DiscoverClient.preview
        drawn.describe = client.describe
        await AnnouncedVolumeViewModel(
            opened: DiscoveryVolume(
                saga: .preview,
                volume: DiscoveredVolume(number: 3, title: "Mona Lisa disjoncte", date: nil, isbn13: nil, coverURL: found)
            ),
            client: drawn
        ).describe()

        #expect(told.all == ["dcc"])
    }
}
