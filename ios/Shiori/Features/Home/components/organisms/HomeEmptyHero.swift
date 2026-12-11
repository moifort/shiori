import SwiftUI

/// A phone's home screen before the first book, the reader's first look at the
/// app: a wall of bold covers, sharp under the status bar and melting below
/// into their own colours, the promise over it, the two scans that keep it —
/// a whole shelf first, it fills the library in one photo, then a single
/// book — and the three libraries a reader can bring in at once. It fills the screen; the
/// shelves come with the first book.
///
/// The wall is one image baked by `scripts/bake-empty-wall.swift`, blur
/// included, so the page never runs a live blur.
struct HomeEmptyHero: View {
    let onScan: () -> Void
    let onScanShelf: () -> Void
    let onConnect: (ImportSource) -> Void
    let onGoodreads: () -> Void

    /// How far the wall runs up under the bars and the status bar, as the
    /// carousel's backdrops run.
    private static let underBars: CGFloat = 120
    /// How tall the fade into the page is, at the foot.
    private static let fadeHeight: CGFloat = 140

    @State private var appeared = false

    var body: some View {
        VStack(spacing: 0) {
            Spacer(minLength: 150)
            promise
            imports
                .padding(.top, 30)
            Spacer(minLength: 96)
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity)
        .containerRelativeFrame(.vertical) { height, _ in height }
        // Dark in both schemes: white over the baked cover wall, the first look is immersive.
        .environment(\.colorScheme, .dark)
        .background(alignment: .top) { wall }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("home-empty")
        .onAppear {
            withAnimation(.smooth(duration: 0.6).delay(0.1)) { appeared = true }
        }
    }

    /// The two scan buttons share one width, wide enough for the longer label.
    private static let buttonWidth: CGFloat = 200

    /// What the app does for the reader, and the two gestures that start it.
    private var promise: some View {
        VStack(spacing: 0) {
            Text("Bienvenue dans Boukin")
                .font(.footnote.weight(.bold))
                .textCase(.uppercase)
                .kerning(0.6)
                .foregroundStyle(.white.opacity(0.9))
            Text("Ne ratez plus jamais le prochain tome")
                .font(.title.weight(.heavy))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8)
            Text("Photographiez une étagère, ou un seul livre : Boukin suit vos séries et vous prévient dès que la suite sort.")
                .font(.subheadline)
                .foregroundStyle(.white.opacity(0.88))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8)
            VStack(spacing: 10) {
                Button(action: onScanShelf) {
                    Label("Scanner une étagère", systemImage: "books.vertical.fill")
                        .font(.headline)
                        .frame(width: Self.buttonWidth)
                }
                .buttonStyle(.actionPrimary)
                .accessibilityIdentifier("home-scan-shelf")
                Button(action: onScan) {
                    Label("Scanner un livre", systemImage: "camera.fill")
                        .font(.headline)
                        .frame(width: Self.buttonWidth)
                }
                .buttonStyle(.actionGlass)
                .accessibilityIdentifier("home-scan")
            }
            .controlSize(.extraLarge)
            .padding(.top, 20)
        }
        .shadow(color: .black.opacity(0.25), radius: 12, y: 1)
        .padding(.horizontal, 26)
        .opacity(appeared ? 1 : 0)
        .offset(y: appeared ? 0 : 12)
    }

    /// Audible, Kindle and Goodreads side by side, each under its own app icon.
    private var imports: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Ou importez tout d'un coup")
                .font(.title3.weight(.bold))
            HStack(alignment: .top, spacing: 10) {
                ImportCard(icon: "audible-app-icon", title: "Audible", line: String(localized: "Vos livres audio")) {
                    onConnect(.audible)
                }
                .accessibilityIdentifier("home-connect-audible")
                ImportCard(icon: "kindle-app-icon", title: "Kindle", line: String(localized: "Vos ebooks")) {
                    onConnect(.kindle)
                }
                .accessibilityIdentifier("home-connect-kindle")
                ImportCard(icon: "goodreads-app-icon", title: "Goodreads", line: String(localized: "Votre historique")) {
                    onGoodreads()
                }
                .accessibilityIdentifier("home-connect-goodreads")
            }
        }
        .padding(.horizontal, 20)
        .opacity(appeared ? 1 : 0)
        .offset(y: appeared ? 0 : 20)
    }

    /// The baked wall, up under the bars, faded into the page at the foot.
    private var wall: some View {
        // Sized to the hero plus the room under the bars, clipped there, then
        // moved up: clipping after a negative padding would cut that room off.
        GeometryReader { geometry in
            wallImage
                .frame(width: geometry.size.width, height: geometry.size.height + Self.underBars, alignment: .top)
                .clipped()
                .overlay(alignment: .bottom) { fade }
                .offset(y: -Self.underBars)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private var wallImage: some View {
        Image("empty-home-wall")
            .resizable()
            .scaledToFill()
    }

    /// Into the page at the foot, eased at both ends.
    private var fade: some View {
        LinearGradient(
            stops: (0...12).map { step in
                let t = Double(step) / 12
                return .init(color: Color(.systemGroupedBackground).opacity(t * t * (3 - 2 * t)), location: t)
            },
            startPoint: .top,
            endPoint: .bottom
        )
        .frame(height: Self.fadeHeight)
    }
}

/// One library to bring in: its app icon, its name, what comes over, on a
/// light pane over the wall's colours — no live blur, the wall is blurred
/// already.
private struct ImportCard: View {
    let icon: String
    let title: String
    let line: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 2) {
                Image(icon)
                    .resizable()
                    .scaledToFit()
                    .frame(width: 40, height: 40)
                    .clipShape(.rect(cornerRadius: 9, style: .continuous))
                    .shadow(color: .black.opacity(0.25), radius: 4, y: 2)
                    .padding(.bottom, 8)
                    .accessibilityHidden(true)
                Text(title)
                    .font(.subheadline.weight(.semibold))
                Text(line)
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.85))
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 12)
            .padding(.vertical, 14)
            .background(.white.opacity(0.16), in: .rect(cornerRadius: 18, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .strokeBorder(.white.opacity(0.35), lineWidth: 0.5)
            }
            .contentShape(.rect(cornerRadius: 18))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text("\(title), \(line)"))
    }
}

#Preview {
    ScrollView {
        HomeEmptyHero(onScan: {}, onScanShelf: {}, onConnect: { _ in }, onGoodreads: {})
    }
    .background(Color(.systemGroupedBackground))
}
