import SwiftUI

/// A service's logo from the asset catalogue, laid out in `width` × `height`
/// and sized by the mark it draws rather than by its file's box.
///
/// Audible's mark is the Simple Icons glyph: full width of its square 24-pt
/// box but only about 15 pt of it high, so fitted as is in a short frame it
/// draws at two thirds of the height asked. Here its glyph (≈ 1.6 : 1) fills
/// the frame, the box overflowing above and below where it is empty. Other
/// logos fit their frame as they are.
struct ServiceLogo: View {
    let name: String
    let width: CGFloat
    let height: CGFloat

    /// Width over height of the drawn Audible glyph in its 24 × 24 box.
    private static let audibleGlyphAspect: CGFloat = 24 / 14.9

    var body: some View {
        if name == "audible-logo" {
            let side = min(width, height * Self.audibleGlyphAspect)
            Image(name)
                .resizable()
                .scaledToFit()
                .frame(width: side, height: side)
                .frame(width: width, height: height)
        } else {
            Image(name)
                .resizable()
                .scaledToFit()
                .frame(width: width, height: height)
        }
    }
}

#Preview {
    VStack(spacing: 16) {
        ServiceLogo(name: "audible-logo", width: 30, height: 16)
        ServiceLogo(name: "amazon-logo", width: 44, height: 16)
    }
    .padding()
}
