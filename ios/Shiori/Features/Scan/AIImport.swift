import SwiftUI

/// The books ticked on a shelf photo, brought in and prepared after the sheet
/// has closed. Each one is added at once from what its spine printed — it
/// lands in the library with its title and a cover or a stand-in — then the AI
/// writes its page: summary, genre, the right cover. The pill over the tab bar
/// counts the books prepared, « Import IA · 8/20 », and dissolves at the end.
///
/// Owned by the app rather than a screen, so closing the sheet or changing
/// tabs never stops it. A book the AI cannot describe yet (no free search
/// left this month and nothing in the free catalogues) is counted all the
/// same: its page says « Fiche IA à venir » and is described on a later
/// opening. A new shelf while one is running joins the same count.
@MainActor
@Observable
final class AIImport {
    static let shared = AIImport()

    #if DEBUG
    /// A showcase capture of the import half done: `-showcase-ai-import 8/20`.
    private init() {
        guard Showcase.isOn,
              let parts = UserDefaults.standard.string(forKey: "showcase-ai-import")?
                  .split(separator: "/").compactMap({ Int($0) }),
              parts.count == 2
        else { return }
        prepared = parts[0]
        total = parts[1]
    }
    #else
    private init() {}
    #endif

    /// Books handed in since the pill appeared.
    private(set) var total = 0
    /// Books added and described, or given up on.
    private(set) var prepared = 0

    var isRunning: Bool { total > 0 && prepared < total }

    /// What the pill reads.
    var label: String { String(localized: "Import IA · \(prepared)/\(total)") }

    /// Three at a time: each add waits on a cover search, each description on
    /// a web search; one after the other a shelf would take minutes.
    private static let parallel = 3
    private var queue: [DetectedBook] = []
    private var workers = 0

    typealias Add = @Sendable (DetectedBook) async throws -> Book
    typealias Describe = @Sendable (_ id: String) async throws -> Book

    func start(
        _ books: [DetectedBook],
        add: @escaping Add,
        describe: @escaping Describe = { try await BookAPI.describe(id: $0) }
    ) {
        guard !books.isEmpty else { return }
        if !isRunning { total = 0; prepared = 0 }
        total += books.count
        queue += books
        while workers < Self.parallel, !queue.isEmpty {
            workers += 1
            Task { await work(add: add, describe: describe) }
        }
    }

    private func work(add: Add, describe: Describe) async {
        while !queue.isEmpty {
            let book = queue.removeFirst()
            await prepare(book, add: add, describe: describe)
            withAnimation(.snappy) { prepared += 1 }
        }
        workers -= 1
    }

    /// Added, then described. A book that could not be added is tried once
    /// more; one that could not be described keeps its flag for its page to
    /// ask again.
    private func prepare(_ book: DetectedBook, add: Add, describe: Describe) async {
        let added: Book
        do {
            added = try await add(book)
        } catch {
            guard let again = try? await add(book) else {
                _ = reportError(error)
                return
            }
            added = again
        }
        track(.bookAdded(source: .shelf))
        guard added.awaitingDescription else { return }
        do {
            _ = try await describe(added.id)
        } catch {
            _ = reportError(error)
        }
    }
}
