import SwiftUI

extension View {
    /// Pull to refresh for a page whose actions are not awaited: the page asks
    /// for the refresh, and the system's spinner stays until `isLoading` falls
    /// back, rather than snapping shut on a load that has only just begun.
    func refreshable(until isLoading: Bool, _ refresh: @escaping () -> Void) -> some View {
        modifier(RefreshUntilLoaded(isLoading: isLoading, refresh: refresh))
    }
}

private struct RefreshUntilLoaded: ViewModifier {
    let isLoading: Bool
    let refresh: () -> Void

    /// The load's state as it is now: the refresh in flight reads it, where
    /// the value it captured would never change.
    @State private var state = LoadState()

    @MainActor
    private final class LoadState {
        var isLoading = false
    }

    func body(content: Content) -> some View {
        content
            .refreshable {
                refresh()
                // The screen starts its load in a task of its own: give it
                // the time to say so before believing nothing is loading.
                try? await Task.sleep(for: .milliseconds(150))
                while state.isLoading, !Task.isCancelled {
                    try? await Task.sleep(for: .milliseconds(50))
                }
            }
            .onChange(of: isLoading, initial: true) { state.isLoading = isLoading }
    }
}
