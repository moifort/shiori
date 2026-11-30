import Foundation
import SwiftUI

/// The release notes, served by the backend in the reader's language: opened
/// on the notes shown last, one snapshot per language, refreshed silently.
@MainActor
@Observable
final class ChangelogViewModel {
    private(set) var entries: [ChangelogEntry] = []
    private(set) var isLoading = true
    private(set) var errorMessage: String?

    private let client: SettingsClient
    private let cache: SnapshotCache<[ChangelogEntry]>?

    /// - Parameter caching: off in tests and previews.
    init(client: SettingsClient, caching: Bool = true) {
        self.client = client
        let language = Locale.current.language.languageCode?.identifier ?? "en"
        cache = caching ? SnapshotCache("changelog-\(language)", version: 1) : nil
        entries = cache?.read() ?? []
    }

    func load() async {
        isLoading = true
        errorMessage = nil
        do {
            let fetched = try await client.changelog()
            withAnimation(entries.isEmpty ? nil : .smooth) { entries = fetched }
            if let cache { Task.detached { cache.write(fetched) } }
        } catch {
            // Over notes on screen a failure says nothing; it is still reported.
            let message = reportError(error)
            if !isCancellation(error), entries.isEmpty { errorMessage = message }
        }
        isLoading = false
    }
}
