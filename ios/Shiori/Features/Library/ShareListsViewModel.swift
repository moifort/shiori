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

/// What "Partager" tells the reader instead of opening the share sheet.
enum ShareListNotice: Identifiable, Equatable {
    /// The list holds nothing to send.
    case empty(ShareList)
    /// The list could not be read.
    case failed

    var id: String {
        switch self {
        case let .empty(list): "empty-\(list.rawValue)"
        case .failed: "failed"
        }
    }
}

/// A message on its way to the system's share sheet.
struct SharedText: Identifiable, Equatable {
    let id = UUID()
    let text: String
}

/// The "Partager" menu's lists, read only when the reader picks one — nothing
/// is read when the page opens, and nothing is kept: a list picked again is
/// read again, so it says what the library holds now. What each costs the
/// server: "Idées cadeaux" the wish list, as its page; "Coups de cœur" one
/// scan of the library and the saga opinions, as its page; "Lus ces 12 derniers mois"
/// the books read, newest first, a page of 200 at a time, stopped at the
/// first one older than a year.
@MainActor
@Observable
final class ShareListsViewModel {
    init(client: ShareListsClient, now: @escaping @Sendable () -> Date = { .now }) {
        self.client = client
        self.now = now
    }

    private let client: ShareListsClient
    private let now: @Sendable () -> Date

    /// The list being read, while the button turns.
    private(set) var reading: ShareList?
    /// Said in an alert when the list cannot be sent.
    var notice: ShareListNotice?
    /// The message handed to the system's share sheet.
    var shared: SharedText?

    /// Reads the list, then hands its message on, or says it is empty. A
    /// second pick while one is read is ignored.
    func share(_ list: ShareList) async {
        guard reading == nil else { return }
        reading = list
        defer { reading = nil }
        do {
            let message = try await message(of: list)
            if message.isEmpty {
                notice = .empty(list)
            } else {
                shared = SharedText(text: message.text)
            }
        } catch {
            guard !isCancellation(error) else { return }
            _ = reportError(error)
            notice = .failed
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
