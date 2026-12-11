import SwiftUI

/// The ink of a hero's lesser lines — an author, a date, a chevron — over the
/// pale wash a cover leaves in light: never under 70 % of the page's ink, so
/// they hold 4.5:1 over any cover, near-white, saturated or the placeholder
/// (measured 2026-12-11: the system's secondary fell to 2.6:1 there). In
/// dark, over a darkened ground, each keeps the ink it had.
struct HeroInk: ShapeStyle {
    /// The page's ink at this opacity; nil for the system's secondary.
    var opacity: Double?

    static let lightFloor = 0.7

    func resolve(in environment: EnvironmentValues) -> some ShapeStyle {
        if environment.colorScheme == .light {
            return AnyShapeStyle(Color.primary.opacity(max(opacity ?? 0, Self.lightFloor)))
        }
        if let opacity { return AnyShapeStyle(Color.primary.opacity(opacity)) }
        return AnyShapeStyle(HierarchicalShapeStyle.secondary)
    }
}

extension ShapeStyle where Self == HeroInk {
    /// The system's secondary in dark, 70 % of the page's ink in light.
    static var heroSecondary: HeroInk { HeroInk(opacity: nil) }

    /// The page's ink at `opacity`, never under 70 % in light.
    static func heroInk(_ opacity: Double) -> HeroInk { HeroInk(opacity: opacity) }
}
