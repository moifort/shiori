import SwiftUI

extension View {
    /// The content under a row of filter pills, while a filter never shown is
    /// on its way: what is drawn belongs to the filter before, so it dims and
    /// stops answering taps, then gives way to the new content in one beat —
    /// the old leaves at once, the new fades in — rather than being diffed
    /// into it, covers fading in place while others slide through them.
    ///
    /// - Parameters:
    ///   - id: the filter the content drawn is that of; it changes only once
    ///     the new content is there.
    ///   - isSwitching: a filter is chosen whose content has not arrived.
    func replacedOnSwitch(of id: some Hashable, isSwitching: Bool) -> some View {
        self
            .id(id)
            .transition(.asymmetric(insertion: .opacity, removal: .identity))
            .opacity(isSwitching ? 0.35 : 1)
            .allowsHitTesting(!isSwitching)
            .animation(.smooth, value: isSwitching)
    }
}
