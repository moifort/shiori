import Foundation
import SwiftUI

/// A friend's book: the book itself, whether Audible sells it, what may be
/// awaited of it in the app's language, and what the reader took of it.
@MainActor
@Observable
final class FriendBookViewModel {
    let friendId: String
    let bookId: String

    private(set) var entry: FriendBook? {
        // Whatever the server answers is the whole book.
        didSet { isPartial = false }
    }
    /// The page opened on the cover that was tapped, as the friend's shelf
    /// lists it, while the book itself is on its way: its hero stands, and
    /// nothing that depends on the rest is offered yet.
    private(set) var isPartial = false
    private(set) var isLoading = true
    private(set) var errorMessage: String?
    /// What the reader just did with it from the "+" in the corner.
    private(set) var added: CopiedStatus?
    /// Put on the reader's wishlist from the hero's menu.
    private(set) var wished = false
    /// The wish made here, which "Envies" tapped again takes back.
    private var wishId: String?
    /// Whether Audible sells the book, for a printed one: until it answers,
    /// and when it cannot, the reader may still take it heard.
    private(set) var audio: AudioAvailability?
    /// What the page offers to await in the app's language, and what the
    /// reader awaits already.
    private(set) var offer = EditionOffer()
    /// What the friends said of the story, the reader's own note among
    /// them, for the conversation at the foot of the page.
    private(set) var opinions = FriendOpinions()
    /// A write that failed, said in an alert.
    var addFailed: String?

    private let client: FriendsClient
    /// The awaits sent and not answered yet, by format: the page already shows
    /// them, so giving one up waits for the server's id.
    private var awaiting: [ReleaseFormat: Task<AwaitedEdition?, Never>] = [:]

    /// What the page showed last, one file per friend and book. Nil in
    /// tests, which must neither read nor leave a snapshot.
    private let cache: SnapshotCache<FriendBook>?

    /// - Parameter caching: off in tests, which must neither read nor leave a
    ///   snapshot on disk.
    ///   - seed: the friend's book as the list that opened the page holds it.
    init(friendId: String, bookId: String, seed: Book? = nil, client: FriendsClient, caching: Bool = true) {
        self.friendId = friendId
        self.bookId = bookId
        self.client = client
        cache = caching ? SnapshotCache("friend-book-\(friendId)-\(bookId)", version: 1) : nil
        if let snapshot = cache?.read() {
            entry = snapshot
        } else if let seed, seed.id == bookId, !seed.authors.isEmpty {
            entry = FriendBook(book: seed, inLibrary: false)
            isPartial = true
        }
    }

    /// Over the snapshot already on screen, the answer slides into place and a
    /// failure says nothing: the page stays as it was.
    func load() async {
        isLoading = true
        errorMessage = nil
        do {
            let fetched = try await client.book(friendId, bookId)
            withAnimation(entry == nil ? nil : .smooth) { entry = fetched }
            if let fetched, let cache { Task.detached { cache.write(fetched) } }
            if fetched == nil { cache?.forget() }
        } catch {
            if entry == nil || isPartial {
                entry = nil
                errorMessage = reportError(error)
            } else {
                _ = reportError(error)
            }
        }
        isLoading = false
    }

    func loadAudio() async {
        do {
            audio = try await client.audio(friendId, bookId)
        } catch {
            _ = reportError(error)
        }
    }

    /// After the book: the page draws without them, and a failure leaves
    /// the friend's own words, which the book carries.
    func loadOpinions() async {
        guard let fetched = try? await client.opinions(friendId, bookId) else { return }
        withAnimation(.smooth) { opinions = fetched }
    }

    func loadOffer() async {
        do {
            offer = try await client.offer(friendId, bookId) ?? EditionOffer()
        } catch {
            _ = reportError(error)
        }
    }

    /// Onto the reader's shelf, in the format they take it in. True once it is.
    func add(_ status: CopiedStatus, as format: BookFormat) async -> Bool {
        do {
            try await client.addBook(friendId, bookId, status, format)
            added = status
            return true
        } catch {
            addFailed = reportError(error)
            return false
        }
    }

    /// Puts the book on the reader's wishlist.
    /// "Envies": onto the wish list, or off it again on a second tap. Shown
    /// at once, back if the server refused.
    func wish(_ format: ReleaseFormat = .book) async {
        let wasWished = wished
        wished.toggle()
        do {
            if wasWished {
                if let wishId { try await client.removeWish(wishId) }
                wishId = nil
            } else {
                wishId = try await client.wish(friendId, bookId, format)
            }
        } catch {
            wished = wasWished
            guard !isCancellation(error) else { return }
            addFailed = reportError(error)
        }
    }

    /// Awaits the book's edition in the app's language. The page shows it
    /// awaited at once, with no loader: the server looks it up on the web
    /// behind, and its answer replaces the line when it comes.
    func awaitEdition(_ format: ReleaseFormat) {
        guard let book = entry?.book else { return }
        let pending = AwaitedEdition.pending(format: format, of: book)
        offer.awaited.append(pending)
        let (client, friendId, bookId) = (client, friendId, bookId)
        awaiting[format] = Task {
            defer { awaiting[format] = nil }
            do {
                let edition = try await client.awaitEdition(friendId, bookId, format)
                // Unless the reader gave it up meanwhile.
                if let index = offer.awaited.firstIndex(where: { $0.id == pending.id }) {
                    offer.awaited[index] = edition
                }
                return edition
            } catch {
                offer.awaited.removeAll { $0.id == pending.id }
                addFailed = reportError(error)
                return nil
            }
        }
    }

    func stopAwaiting(_ edition: AwaitedEdition) async {
        var edition = edition
        // Given up before the server answered: stopped once it has.
        if let pending = awaiting[edition.format] {
            offer.awaited.removeAll { $0.id == edition.id }
            guard let answered = await pending.value else { return }
            edition = answered
        }
        do {
            try await client.stopAwaiting(edition.id)
            offer.awaited.removeAll { $0.id == edition.id }
        } catch {
            addFailed = reportError(error)
        }
    }
}
