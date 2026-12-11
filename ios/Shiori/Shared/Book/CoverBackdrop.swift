import SwiftUI

/// A cover's own colours, blurred into the ground of a hero — a book's page, the
/// month's discovery — as the TV app sets a film over its poster. Darkened at
/// the top, where the toolbar's glass sits, and faded into the page at the foot,
/// so the text over it reads in white whatever the cover. Without a cover, a
/// flat colour that goes with the stand-in, else a dark neutral ground.
struct CoverBackdrop: View {
    let url: URL?
    /// How tall the fade into the page is.
    var fadeHeight: CGFloat = Self.fadeHeight
    /// What the foot fades into: the page the hero opens.
    var ground: Color = Color(.systemGroupedBackground)
    /// The flat colour for a book with no photo or one that will not load.
    var tint: Color?

    /// How tall the fade into the page is by default: a hero leaves this much
    /// under its last line.
    static let fadeHeight: CGFloat = 36

    @Environment(\.colorScheme) private var colorScheme

    /// A pale wash in light: a page's hero. A card's ground (`ground: .clear`)
    /// sits over the page like the cover it shows, and stays dark in both.
    private var washes: Bool { colorScheme == .light && ground != .clear }

    var body: some View {
        // Overlays on a plain ground, so the filled image never grows the
        // backdrop past the frame it is given: it bled under the page.
        // In light, the cover is a pale wash over the page and the text over
        // it reads in the page's own ink; in dark, a darkened ground under
        // white text.
        (washes ? ground : Color(white: 0.12))
            .overlay {
                if let url {
                    CoverEffectImage(url: url, effect: .backdrop) { tint ?? .clear }
                        .scaleEffect(1.6)
                        .opacity(0.85)
                } else {
                    tint
                }
            }
            .overlay {
                if washes {
                    // A wash of the page over the cover: its hue stays, its
                    // depth goes, so dark text reads over any cover.
                    Color(.systemBackground).opacity(url != nil || tint == nil ? 0.62 : 0.7)
                } else if url != nil || tint == nil {
                    LinearGradient(
                        colors: [.black.opacity(0.45), .black.opacity(0.25), .black.opacity(0.4)],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                }
            }
            // Into the page at the foot, eased at both ends so the colours melt
            // into it rather than stop at a line.
            .overlay(alignment: .bottom) {
                LinearGradient(gradient: easedFade, startPoint: .top, endPoint: .bottom)
                    .frame(height: fadeHeight)
            }
            .clipped()
            // Scaled up for the blur, the image's hit area runs far past the
            // clip: it took the taps of whatever lay under the hero.
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }

    /// Clear to the page along a smoothstep curve: a straight ramp shows its
    /// two ends as lines.
    private var easedFade: Gradient {
        Gradient(stops: (0...12).map { step in
            let t = Double(step) / 12
            return .init(color: ground.opacity(t * t * (3 - 2 * t)), location: t)
        })
    }
}

#Preview {
    CoverBackdrop(url: Book.preview.coverURL)
        .frame(height: 300)
}
