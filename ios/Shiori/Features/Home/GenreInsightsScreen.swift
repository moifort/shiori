import SwiftUI

/// The genre page, opened from the dashboard's genre card as a sheet, like a
/// book: opens on the figures it showed last and hands them to
/// `GenreInsightsPage`, refreshed on opening. Reloads on any write, as the
/// dashboard does — the server works them out from the library on each read.
struct GenreInsightsScreen: View {
    /// Holds the figures and their snapshot.
    let model: StatisticsViewModel

    @Environment(\.dismiss) private var dismissPresentation
    @Environment(\.detailClosing) private var closing

    /// Pops the screen, closes its sheet, or empties the detail column it
    /// fills on an unfolded iPhone Duo.
    private func dismiss() { closing.close(dismissPresentation) }

    var body: some View {
        // A ZStack: a Group would run `.task` again for each branch shown.
        ZStack {
            if let insights = model.genres {
                GenreInsightsPage(insights: insights)
            } else if let errorMessage = model.genresError {
                EmptyState.failure("Genres indisponibles", message: errorMessage) { await reload() }
                    .navigationTitle("Genres lus")
            } else {
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .navigationTitle("Genres lus")
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if closing.showsCloseButton {
                ToolbarItem(placement: .cancellationAction) {
                    ToolbarIconButton(title: "Fermer", systemImage: "xmark", role: .cancel) { dismiss() }
                }
            }
        }
        .refreshable { await reload() }
        .task { await reload() }
        .onReceive(NotificationCenter.default.publisher(for: .shioriDataDidChange)) { _ in
            Task { await reload() }
        }
    }

    private func reload() async { await model.loadGenres() }
}
