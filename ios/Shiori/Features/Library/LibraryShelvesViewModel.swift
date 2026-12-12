import Foundation
import SwiftUI

/// Owns the Library tab's entry screen and its one load. It opens on the snapshot of
/// its last visit, so the rails are there on the first frame and refreshed
/// silently underneath.
@MainActor
@Observable
final class LibraryShelvesViewModel {
    /// - Parameter caching: off in tests, which must neither read nor leave a snapshot.
    init(client: LibraryClient, caching: Bool = true) {
        self.client = client
        self.caching = caching
        let view = ShelvesView()
        self.view = view
        shownView = view
        let shelves = Self.cache(for: view, caching: caching)?.read() ?? LibraryShelves()
        self.shelves = shelves
        formats = shelves.formats
    }

    private let client: LibraryClient
    private let caching: Bool

    private(set) var shelves: LibraryShelves
    /// The format pill chosen.
    private(set) var view: ShelvesView
    /// The view the rails drawn are those of: it follows the pill once that
    /// pill's rails are there, from its snapshot or from the server.
    private(set) var shownView: ShelvesView
    /// A pill is chosen whose rails have not arrived: those drawn are still
    /// the pill's before.
    var isSwitching: Bool { shownView != view }
    private(set) var isLoading = false
    private(set) var errorMessage: String?
    /// The pills offered, kept from the view without a pill: choosing one must
    /// not take the others away.
    private(set) var formats: [BookFormat] = []

    /// The server has answered once: coming back to the tab asks nothing.
    private var loaded = false
    private var generation = 0

    private func cache(for view: ShelvesView) -> SnapshotCache<LibraryShelves>? {
        Self.cache(for: view, caching: caching)
    }

    private static func cache(for view: ShelvesView, caching: Bool) -> SnapshotCache<LibraryShelves>? {
        guard caching else { return nil }
        return SnapshotCache("library-shelves-\(view.cacheKey)", version: 1)
    }

    /// A format pill; nil is "Tout".
    func select(format: BookFormat?) async {
        guard view.format != format else { return }
        view.format = format
        await switchView()
    }

    private func switchView() async {
        if let snapshot = cache(for: view)?.read() {
            withAnimation(.smooth) {
                shelves = snapshot
                shownView = view
            }
        }
        await load()
    }

    func loadOnAppear() async {
        guard !loaded, !isLoading else { return }
        await load()
    }

    /// Loads the view. A failure over rails already on screen says nothing:
    /// they stay as they were, and a pull tries again.
    func load() async {
        generation += 1
        let requested = generation
        let asked = view
        isLoading = true
        errorMessage = nil
        do {
            let fetched = try await client.shelves(asked)
            guard requested == generation else { return }
            withAnimation(shelves.isEmpty ? nil : .smooth) {
                shelves = fetched
                shownView = asked
                if asked.format == nil { formats = fetched.formats }
                // A pill chosen on a launch whose first answer was narrowed
                // still offers what the server says the library holds.
                if formats.isEmpty { formats = fetched.formats }
            }
            loaded = true
            CoverImages.prefetch(
                (fetched.recent + fetched.toRead + fetched.readRecently + fetched.favorites)
                    .compactMap(\.coverURL)
            )
            if let cache = cache(for: asked) {
                Task.detached { cache.write(fetched) }
            }
        } catch {
            guard requested == generation else { return }
            isLoading = false
            guard !isCancellation(error) else { return }
            if isSwitching {
                // Nothing came for the pill: it goes back to the rails drawn,
                // which are whole, rather than leave them dimmed under it.
                _ = reportError(error)
                withAnimation(.smooth) { view = shownView }
                return
            }
            errorMessage = reportError(error)
            return
        }
        isLoading = false
    }
}
