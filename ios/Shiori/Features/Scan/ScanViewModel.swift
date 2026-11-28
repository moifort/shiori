import Foundation
import SwiftUI

/// Drives one pass through the camera: capture, scan, review, save.
///
/// A spent allowance is not an error. It is the one outcome that has its own
/// screen — the paywall — so it is matched on the server's `QUOTA_EXHAUSTED`
/// code rather than surfaced as a message the reader can only dismiss.
@MainActor
@Observable
final class ScanViewModel {
    enum Step: Equatable {
        case camera
        case analyzing
        case review
        case noResult
        /// The analysis itself did not come back — a timeout, a dropped
        /// connection, a model error — as opposed to answering that no book was
        /// there. The photo is kept, so the reader can run it again.
        case failed
    }

    private(set) var step: Step = .camera
    /// The shot being analysed, kept so a failed analysis can be run again on
    /// it, and so the waiting screen can show the reader their own cover under
    /// the scan rather than a generic loader.
    private(set) var capturedCover: Data?
    private(set) var draft: BookDraft?
    /// The record the reader already keeps of the book under review, if any.
    private(set) var ownedCopy: Book?
    /// Why the step is `.failed`, in the reader's words.
    private(set) var failure: String?
    /// The title being looked up, kept so a failed lookup can be run again.
    private(set) var typedTitle: String?
    /// The shared page being looked up, kept for the same reason.
    private(set) var sharedLink: String?
    var error: String?
    var paywallShown = false
    private(set) var isSaving = false
    /// The editions in the app's language the book under review may be
    /// awaited in, as the server says for its language and format.
    private(set) var awaitable: [ReleaseFormat] = []
    /// The scanned book's saga, every volume of it, as its page will list them.
    private(set) var sagaVolumes: [SeriesStripItem] = []
    /// Whether the saga's catalogue is being built, the first time anyone
    /// opens it: "Ajouter la série" waits on it, a few seconds.
    private(set) var isCataloguingSaga = false

    private let client: ScanClient
    /// How a book saved here reached the library: a scan, a typed title, a share.
    private let origin: BookOrigin.Kind

    init(origin: BookOrigin.Kind = .scan, client: ScanClient) {
        self.origin = origin
        self.client = client
    }

    func capture(_ jpeg: Data) async {
        capturedCover = jpeg
        step = .analyzing
        track(.scanStarted)
        do {
            let scanned = try await client.scan(jpeg)
            guard scanned.recognized, let title = scanned.title, !title.isEmpty else {
                track(.scanNoResult)
                step = .noResult
                return
            }
            track(.scanSucceeded)
            draft = scanned.asDraft
            ownedCopy = scanned.ownedCopy
            step = .review
        } catch let error as APIError where error.opensSubscription {
            track(.scanBlockedByQuota)
            step = .camera
            paywallShown = true
        } catch {
            track(.scanFailed)
            failure = reportError(error)
            step = .failed
        }
    }

    /// Looks a book up from a page the reader shared from Safari or a bookshop.
    func lookUp(link: String) async {
        capturedCover = nil
        typedTitle = nil
        sharedLink = link
        step = .analyzing
        track(.scanStarted)
        do {
            let scanned = try await client.lookUpLink(link)
            guard scanned.recognized, let found = scanned.title, !found.isEmpty else {
                track(.scanNoResult)
                step = .noResult
                return
            }
            track(.scanSucceeded)
            draft = scanned.asDraft
            ownedCopy = scanned.ownedCopy
            step = .review
        } catch let error as APIError where error.opensSubscription {
            track(.scanBlockedByQuota)
            step = .camera
            paywallShown = true
        } catch {
            track(.scanFailed)
            failure = reportError(error)
            step = .failed
        }
    }

    /// Looks a book up from a title typed as remembered: the same proposal as
    /// a scan, with no cover to sweep on the waiting screen.
    func lookUp(title: String) async {
        capturedCover = nil
        typedTitle = title
        step = .analyzing
        track(.scanStarted)
        do {
            let scanned = try await client.lookUpTitle(title)
            guard scanned.recognized, let found = scanned.title, !found.isEmpty else {
                track(.scanNoResult)
                step = .noResult
                return
            }
            track(.scanSucceeded)
            draft = scanned.asDraft
            ownedCopy = scanned.ownedCopy
            step = .review
        } catch let error as APIError where error.opensSubscription {
            track(.scanBlockedByQuota)
            step = .camera
            paywallShown = true
        } catch {
            track(.scanFailed)
            failure = reportError(error)
            step = .failed
        }
    }

    /// Runs the analysis again on the shot that failed. It spends nothing extra:
    /// a failed scan is not counted, and one that completed server-side after the
    /// app stopped waiting is answered from the cache.
    func retry() async {
        failure = nil
        if let jpeg = capturedCover {
            await capture(jpeg)
        } else if let typedTitle {
            await lookUp(title: typedTitle)
        } else if let sharedLink {
            await lookUp(link: sharedLink)
        } else {
            step = .camera
        }
    }

    /// Saves what the reader approved. The review screen is the safety net
    /// against a misread cover, so nothing reaches the library before this.
    /// Adds the book, then awaits the editions asked for. A saga the reader
    /// renamed on the review is not the one the scan keyed, so the book is
    /// added without it and then filed by name, as the edit form files one:
    /// the server joins the saga the reader holds by that name, or keys a new
    /// one.
    func save(_ draft: BookDraft, series placement: SeriesPlacement? = nil) async -> Book? {
        isSaving = true
        defer { isSaving = false }
        do {
            var added = draft
            added.origin = BookOrigin(origin)
            if placement != nil { added.series = nil }
            var book = try await client.add(added)
            track(.bookAdded(source: .scan))
            if let placement {
                var correction = BookCorrection()
                correction.series = .set(placement)
                do {
                    book = try await client.update(book.id, correction)
                } catch {
                    // The book is in: only its saga is missing, which its
                    // sheet can file afterwards.
                    _ = reportError(error)
                }
            }
            if draft.rating > 0 || draft.favorite {
                do {
                    // The stars first: the heart then keeps them.
                    if draft.rating > 0 {
                        book = try await client.rate(book.id, draft.rating)
                    }
                    if draft.favorite {
                        book = try await client.setFavorite(book.id, true)
                    }
                } catch {
                    // The book is in: only its stars or its heart are missing,
                    // which its page gives in one tap.
                    _ = reportError(error)
                }
            }
            return book
        } catch {
            self.error = reportError(error)
            return nil
        }
    }

    /// Adds the scanned volume, then every volume of its saga the reader
    /// lacks that is out already, on the pile beside it: the catalogue's
    /// title and cover, filed at their numbers, nothing looked up. A volume
    /// that fails is said and the others go on: the saga's page adds it later.
    func saveSeries(_ draft: BookDraft) async -> Book? {
        let volumes = sagaVolumes.volumesToComplete(besides: draft.series?.volume)
        guard let book = await save(draft) else { return nil }
        isSaving = true
        defer { isSaving = false }
        var added = draft
        added.origin = BookOrigin(origin)
        for volume in volumes {
            guard let sibling = added.sibling(volume) else { break }
            do {
                _ = try await client.add(sibling)
                track(.bookAdded(source: .scan))
            } catch {
                self.error = reportError(error)
            }
        }
        return book
    }

    /// Puts the book on the wishlist rather than the shelf. Says whether the
    /// server took it: the review stays open otherwise, its error said.
    func wish(_ draft: BookDraft) async -> Bool {
        isSaving = true
        defer { isSaving = false }
        do {
            try await client.wish(draft)
            return true
        } catch {
            self.error = reportError(error)
            return false
        }
    }

    /// Asked again whenever the language or the format is corrected: a book
    /// switched to the app's language is left only its recording to await. A
    /// failure leaves the offer out — the book's page makes it once added.
    func loadAwaitable(language: BookLanguage?, format: BookFormat) async {
        guard let language else {
            awaitable = []
            return
        }
        do {
            awaitable = try await client.awaitableFormats(language, format)
        } catch {
            _ = reportError(error)
        }
    }

    /// The saga's volumes in the edition reviewed: the same row a book's page
    /// draws. The stored catalogue at once; when none lists a volume the
    /// reader lacks, the catalogue built next — a saga nobody opened yet has
    /// none, and its row would be the scanned book alone, with nothing for
    /// "Ajouter la série" to add. One grounded call, paid once for every
    /// reader of the edition, named after the saga as the cover gave it.
    func loadSagaVolumes(language: BookLanguage?) async {
        guard let series = draft?.series, !series.id.isEmpty else {
            sagaVolumes = []
            return
        }
        do {
            let stored = try await client.sagaVolumes(series.id, language)
            withAnimation(.snappy) { sagaVolumes = stored }
            guard !stored.listsLackingVolume else { return }
            let proposal = draft?.authors.first.map { SeriesProposal(name: series.name, author: $0) }
            withAnimation(.snappy) { isCataloguingSaga = true }
            defer { withAnimation(.snappy) { isCataloguingSaga = false } }
            let built = try await client.cataloguedSagaVolumes(series.id, language, proposal)
            // The reader may have renamed the saga or retaken the photo since.
            guard built.listsLackingVolume, draft?.series?.id == series.id else { return }
            withAnimation(.snappy) { sagaVolumes = built }
        } catch {
            _ = reportError(error)
        }
    }

    /// The proposals under the review's sheets: a convenience, nil on failure.
    func vocabulary() async -> BookVocabulary? {
        try? await client.vocabulary()
    }

    func subgenres() async -> [String] {
        (try? await client.subgenres()) ?? []
    }

    func retake() {
        capturedCover = nil
        typedTitle = nil
        sharedLink = nil
        failure = nil
        draft = nil
        ownedCopy = nil
        sagaVolumes = []
        step = .camera
    }
}
