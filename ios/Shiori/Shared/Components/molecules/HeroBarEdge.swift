import SwiftUI

extension View {
    /// The bar's edge over a page that opens on a hero: none at the top, so
    /// the bar stays clear over the cover's colours as every hero page's does;
    /// once the page scrolls under it, a hard edge in light (text under the
    /// time is two lines over each other on a pale ground). In dark the page
    /// keeps its own way: the system's edge, or none (`hiddenInDark`) where
    /// the covers' colours run up under the clock.
    ///
    /// Applied to the page's vertical scroll view, which it watches.
    func heroBarEdge(hiddenInDark: Bool = false) -> some View {
        modifier(HeroBarEdge(hiddenInDark: hiddenInDark))
    }
}

private struct HeroBarEdge: ViewModifier {
    let hiddenInDark: Bool
    @Environment(\.colorScheme) private var colorScheme
    @State private var isOffTop = false

    func body(content: Content) -> some View {
        let light = colorScheme == .light
        content
            .onScrollGeometryChange(for: Bool.self) { geometry in
                geometry.contentOffset.y + geometry.contentInsets.top > 6
            } action: { _, offTop in
                isOffTop = offTop
            }
            .scrollEdgeEffectHidden(light ? !isOffTop : hiddenInDark || !isOffTop, for: .top)
    }
}
