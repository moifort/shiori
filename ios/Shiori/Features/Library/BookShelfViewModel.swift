import Foundation
import SwiftUI

/// Owns "Livres", the one page every shelf of books opens on — the whole
/// library, the books read, the pile, the favourites, the books given up on —
/// loaded by pages, narrowed by its menu (one status, the favourites) and its
/// format pills. It opens on the snapshot of its last visit, refreshed
/// silently underneath.
@MainActor
@Observable
final class BookShelfViewModel {
    init(
        client: LibraryClient,
        view: ShelvesView = ShelvesView(),
        status: ReadingStatus? = nil,
        favorite: Bool = false,
        formats: [BookFormat] = [],
        caching: Bool = true
    ) {
        self.client = client
        self.caching = caching
        query = ShelfQuery(view: view, status: status, favorite: favorite)
        self.formats = formats
        if let snapshot = Self.cache(for: query, caching: caching)?.read() { show(snapshot) }
    }

    private let client: LibraryClient
    /// Off in tests, which must neither read nor leave a snapshot.
    private let caching: Bool

    private(set) var query: ShelfQuery
    private(set) var books: [Book] = []
    private(set) var isLoading = false
    private(set) var errorMessage: String?
    private(set) var hasMore = false
    private(set) var isLoadingMore = false
    private(set) var loadMoreFailed = false
    /// The formats the library holds, kept from the first page: the pills. A
    /// page opened under a format already chosen is handed the opener's,
    /// since its pages hold that format alone.
    private(set) var formats: [BookFormat] = []

    private var loaded = false
    private var generation = 0
    private var reloadTask: Task<Void, Never>?

    private let pageSize = 140
    private let prefetchThreshold = 42

    /// The format pills, shown only when there are two to choose from.
    var shownFormats: [BookFormat] { formats.count > 1 ? formats : [] }

    /// The page's title: "Coups de cœur" while the favourites are kept,
    /// "Livres" otherwise.
    var title: String { (query.favorite ? BookShelf.loved : .all).title }

    /// What the page showed last, for each view and menu choice: its first
    /// page and its pills.
    struct Snapshot: Codable, Sendable {
        var books: [Book]
        var formats: [BookFormat]
    }

    private static func cache(for query: ShelfQuery, caching: Bool) -> SnapshotCache<Snapshot>? {
        guard caching else { return nil }
        let status = query.status?.rawValue ?? "any"
        let favorite = query.favorite ? "loved" : "all"
        return SnapshotCache("book-shelf-\(favorite)-\(query.view.cacheKey)-\(status)", version: 2)
    }

    /// Draws a snapshot. Its pills stay those already offered, the opener's
    /// or the page's unpicked view's, so choosing one never takes the others
    /// away. The page past it waits for the refresh: `hasMore` stays off.
    private func show(_ snapshot: Snapshot) {
        books = snapshot.books
        if formats.isEmpty { formats = snapshot.formats }
    }

    /// The books under the month each was shelved in; the favourites under
    /// their year.
    var sections: [ListSection<Book>] {
        query.favorite
            ? ListSection.byYear(books, on: \.shelvedAt)
            : ListSection.byMonth(books, on: \.shelvedAt)
    }

    func select(status: ReadingStatus?) {
        guard query.status != status else { return }
        query.status = status
        scheduleReload()
    }

    func select(favorite: Bool) {
        guard query.favorite != favorite else { return }
        query.favorite = favorite
        scheduleReload()
    }

    func select(format: BookFormat?) {
        guard query.view.format != format else { return }
        query.view.format = format
        scheduleReload()
    }

    /// The pill's last rows show at once when it has a snapshot; otherwise
    /// the books already shown stay until the new ones land. Either way the
    /// answer takes their place as the home's cards do: those that leave
    /// shrink away, the others slide into their new places.
    private func scheduleReload() {
        reloadTask?.cancel()
        generation += 1
        hasMore = false
        loaded = false
        if let snapshot = Self.cache(for: query, caching: caching)?.read() {
            withAnimation(books.isEmpty ? nil : .smooth) { show(snapshot) }
        }
        reloadTask = Task { await load() }
    }

    func loadOnAppear() async {
        guard !loaded, !isLoading else { return }
        await load()
    }

    /// Loads the first page, or as many rows as are shown when
    /// `keepingDepth`: an edit made far down must not cut the grid back.
    func load(keepingDepth: Bool = false) async {
        generation += 1
        let requested = generation
        let wanted = keepingDepth ? max(books.count, pageSize) : pageSize
        let asked = query
        isLoading = true
        errorMessage = nil
        loadMoreFailed = false
        do {
            var fetched: [Book] = []
            var more = true
            while more, fetched.count < wanted {
                let page = try await client.shelf(query, min(wanted - fetched.count, 200), fetched.last?.id)
                guard requested == generation else { return }
                fetched += page.books
                more = page.hasMore && !page.books.isEmpty
            }
            withAnimation(books.isEmpty ? nil : .smooth) {
                books = fetched
                hasMore = more
            }
            if formats.isEmpty, query.view.format == nil {
                formats = BookFormat.allCases.filter { format in fetched.contains { $0.format == format } }
            }
            loaded = true
            CoverImages.prefetch(fetched.compactMap(\.coverURL))
            if let cache = Self.cache(for: asked, caching: caching) {
                let snapshot = Snapshot(books: Array(fetched.prefix(pageSize)), formats: formats)
                Task.detached { cache.write(snapshot) }
            }
        } catch {
            guard requested == generation else { return }
            isLoading = false
            guard !isCancellation(error) else { return }
            errorMessage = reportError(error)
            return
        }
        isLoading = false
    }

    /// "Coups de cœur" as a message, every page of it, not only the ones
    /// scrolled to, with the sagas hearted. Nil when the server failed, which
    /// the page then says.
    func shareMessage() async -> String? {
        do {
            let client = client, view = query.view
            async let sagas = client.lovedSeries(view)
            var all: [Book] = []
            var more = true
            while more {
                let page = try await client.shelf(query, 200, all.last?.id)
                all += page.books
                more = page.hasMore && !page.books.isEmpty
            }
            return LovedShareMessage.text(books: all, series: try await sagas)
        } catch {
            guard !isCancellation(error) else { return nil }
            errorMessage = reportError(error)
            return nil
        }
    }

    func loadMore() async {
        guard hasMore, !isLoadingMore, let last = books.last else { return }
        let requested = generation
        isLoadingMore = true
        loadMoreFailed = false
        do {
            let page = try await client.shelf(query, pageSize, last.id)
            guard requested == generation else { return }
            let added = page.books
            books += added
            hasMore = page.hasMore
            for format in BookFormat.allCases where !formats.contains(format) && added.contains(where: { $0.format == format }) && query.view.format == nil {
                formats.append(format)
            }
            CoverImages.prefetch(added.compactMap(\.coverURL))
        } catch is CancellationError {
            return
        } catch {
            guard requested == generation else { return }
            loadMoreFailed = true
            errorMessage = reportError(error)
        }
        isLoadingMore = false
    }

    func prefetchIfNeeded(for bookId: String) {
        guard hasMore, !isLoadingMore,
              let index = books.firstIndex(where: { $0.id == bookId }),
              books.count - index <= prefetchThreshold else { return }
        Task { await loadMore() }
    }

    /// Puts back a book its page just changed, or drops it from a shelf it no
    /// longer belongs to.
    func apply(_ book: Book) {
        guard let index = books.firstIndex(where: { $0.id == book.id }) else { return }
        var updated = book
        updated.shelvedAt = updated.shelvedAt ?? books[index].shelvedAt
        let belongs = (query.status == nil || updated.status == query.status)
            && (!query.favorite || updated.favorite)
        if belongs { books[index] = updated } else { books.remove(at: index) }
    }

    func remove(id: String) {
        books.removeAll { $0.id == id }
    }
}
