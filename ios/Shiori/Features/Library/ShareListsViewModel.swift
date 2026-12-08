import Foundation
import SwiftUI

/// Where the lists a reader shares are read from: the library's pages and
/// the wish list, the same queries their own pages ask.
struct ShareListsClient: Sendable {
    var shelf: @Sendable (ShelfQuery, _ limit: Int, _ after: String?) async throws -> LibraryPageResult
    var lovedSeries: @Sendable (ShelvesView) async throws -> [FollowedSeries]
    var wishlist: @Sendable () async throws -> Wishlist
}

extension ShareListsClient {
    init(library: LibraryClient, wishlist: WishlistClient) {
        self.init(shelf: library.shelf, lovedSeries: library.lovedSeries, wishlist: wishlist.wishlist)
    }

    static let live = ShareListsClient(library: .live, wishlist: .live)
}

/// Where one list of "Partager" stands: being read, its message ready, or
/// failed and offered again.
enum ShareListState: Equatable {
    case loading
    case ready(ShareMessage)
    case failed
}

/// The three lists of "Partager", each read whole when the sheet first opens
/// — not the page "Livres" has scrolled to — and kept while the page lives,
/// so the sheet opened again reads nothing. What each costs the server:
/// "Coups de cœur" one scan of the library and the saga opinions, as its page;
/// "Lus en 12 mois" the books read, newest first, a page of 200 at a time,
/// stopped at the first one older than a year; "Liste d'envies" the wish
/// list, as its page.
@MainActor
@Observable
final class ShareListsViewModel {
    typealias State = ShareListState

    init(client: ShareListsClient, now: @escaping @Sendable () -> Date = { .now }) {
        self.client = client
        self.now = now
    }

    private let client: ShareListsClient
    private let now: @Sendable () -> Date
    private(set) var states: [ShareList: State] = [:]

    func state(of list: ShareList) -> State { states[list] ?? .loading }

    /// Reads the lists not read yet, or failed, all three at once.
    func load() async {
        await withTaskGroup(of: Void.self) { group in
            for list in ShareList.allCases {
                if case .ready = states[list] { continue }
                states[list] = .loading
                group.addTask { await self.read(list) }
            }
        }
    }

    private func read(_ list: ShareList) async {
        do {
            states[list] = .ready(try await message(of: list))
        } catch {
            guard !isCancellation(error) else { return }
            _ = reportError(error)
            states[list] = .failed
        }
    }

    private func message(of list: ShareList) async throws -> ShareMessage {
        let client = client
        switch list {
        case .loved:
            async let sagas = client.lovedSeries(ShelvesView())
            let books = try await pages(of: ShelfQuery(favorite: true))
            return ShareMessage.loved(books: books, series: try await sagas)
        case .readLastYear:
            let since = Calendar.current.date(byAdding: .year, value: -1, to: now()) ?? now()
            let books = try await pages(of: ShelfQuery(status: .read), until: since)
            return ShareMessage.readLastYear(books: books, since: since)
        case .wishlist:
            return ShareMessage.wishlist(try await client.wishlist())
        }
    }

    /// Every page of a shelf, newest first, or only down to `until`.
    private func pages(of query: ShelfQuery, until: Date? = nil) async throws -> [Book] {
        var all: [Book] = []
        var more = true
        while more {
            let page = try await client.shelf(query, 200, all.last?.id)
            all += page.books
            more = page.hasMore && !page.books.isEmpty
            if let until, let last = page.books.last?.shelvedAt, last < until { more = false }
        }
        return all
    }
}
