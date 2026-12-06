import SwiftUI

/// Drives one shelf photo: capture, detection, then the checklist, whose ticked
/// books go to the AI import (`AIImport`), which adds and prepares them after
/// the sheet has closed. A book not yet saved when the app is killed is simply
/// not there; importing the photo again shows the saved ones as already owned.
@MainActor
@Observable
final class ShelfImportViewModel {
    enum Step: Equatable {
        case camera
        case detecting
        case checklist
        case noResult
        case failed
    }

    /// The photo is sent at this size: a spine's title is a few pixels tall,
    /// where a cover's reads fine at 1000.
    nonisolated static let photoDimension: CGFloat = 2000

    private(set) var step: Step = .camera
    /// The very image the server saw, so the boxes crop what it read.
    private(set) var photo: UIImage?
    private(set) var jpeg: Data?
    private(set) var books: [DetectedBook] = []
    private(set) var ticked: Set<Int> = []
    private(set) var failure: String?
    var paywallShown = false
    @ObservationIgnored private var crops: [Int: UIImage] = [:]
    private let client: ScanClient

    init(client: ScanClient) {
        self.client = client
    }

    var tickedCount: Int { ticked.count }

    func detect(_ jpeg: Data) async {
        self.jpeg = jpeg
        photo = UIImage(data: jpeg)
        crops = [:]
        failure = nil
        step = .detecting
        do {
            books = try await client.detectShelf(jpeg)
            track(.shelfDetected(books: books.count))
            ticked = Set(books.filter { !$0.owned && $0.isNamed }.map(\.id))
            crops = await Self.cut(books, from: photo)
            step = books.isEmpty ? .noResult : .checklist
        } catch let error as APIError where error.opensSubscription {
            step = .camera
            paywallShown = true
        } catch {
            failure = reportError(error)
            step = .failed
        }
    }

    /// Runs the detection again on the photo that failed. It spends nothing:
    /// detection is free, only the books kept are counted.
    func retry() async {
        guard let jpeg else { return retake() }
        await detect(jpeg)
    }

    func retake() {
        jpeg = nil
        photo = nil
        books = []
        ticked = []
        crops = [:]
        failure = nil
        step = .camera
    }

    /// An unreadable book cannot be ticked until the reader names it.
    func toggle(_ id: Int) {
        guard books.first(where: { $0.id == id })?.isNamed == true else { return }
        if ticked.contains(id) { ticked.remove(id) } else { ticked.insert(id) }
    }

    /// The reader's reading of the spine replaces the model's, and ticks it.
    func correct(_ id: Int, title: String, authors: [String]) {
        guard let index = books.firstIndex(where: { $0.id == id }) else { return }
        let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        books[index].title = trimmed
        books[index].authors = authors
        ticked.insert(id)
    }

    /// The book cut out of the reader's photo, cut once and kept.
    func crop(of book: DetectedBook) -> UIImage? {
        if let cached = crops[book.id] { return cached }
        let cropped = photo?.crop(to: book.box)
        crops[book.id] = cropped
        return cropped
    }

    /// Every spine cut away from the main thread, before the checklist shows:
    /// thirty cuts in a row's body froze the list for seconds.
    private nonisolated static func cut(_ books: [DetectedBook], from photo: UIImage?) async -> [Int: UIImage] {
        guard let photo else { return [:] }
        return await Task.detached(priority: .userInitiated) {
            books.reduce(into: [:]) { crops, book in crops[book.id] = photo.crop(to: book.box) }
        }.value
    }

    /// The ticked books, handed to the AI import: they land in the library
    /// while the sheet closes.
    func addTicked() {
        let chosen = books.filter { ticked.contains($0.id) }
        AIImport.shared.start(chosen, add: client.addDetected)
    }
}
