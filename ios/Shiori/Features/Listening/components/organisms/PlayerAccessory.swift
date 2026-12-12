import SwiftUI

/// The title playing, over the tab bar on every page: its cover, its title and,
/// with room, the chapter and the time left, pause and +30 s. When the bar
/// folds away on a scroll, the system slides it between the active tab and the
/// scan button, and it keeps the cover, the title and pause.
///
/// The system draws the glass; this draws what sits on it.
struct PlayerAccessory: View, Equatable {
    struct Item: Hashable, Sendable {
        let title: String
        /// "Chapitre 12 · 11h47 restantes", or why it does not play.
        let line: String?
        /// "Chap. 12 · 11h47", under the title once the bar has folded.
        var shortLine: String? = nil
        let coverURL: URL?
        let isPlaying: Bool
        let isLoading: Bool
    }

    let item: Item
    let onOpen: () -> Void
    let onTogglePlay: () -> Void
    let onSkipBack: () -> Void

    // Closures are left out: they call the player and open the sheet, and do
    // not depend on `item`. Comparing `item` alone keeps half-second progress
    // ticks from rebuilding the pill until its text or state actually changes.
    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.item == rhs.item
    }

    @Environment(\.tabViewBottomAccessoryPlacement) private var placement

    /// The glass left between the cover and the capsule's edge.
    static let artworkInset: CGFloat = 5

    private var isInline: Bool { placement == .inline }

    var body: some View {
        HStack(spacing: isInline ? 4 : 8) {
            Button(action: onOpen) {
                HStack(spacing: isInline ? 8 : 10) {
                    // Round as the capsule's end is, with a thin ring of glass around it.
                    GeometryReader { proxy in
                        PlayerArtwork(
                            url: item.coverURL,
                            size: max(proxy.size.height - 2 * Self.artworkInset, 0),
                            isRound: true
                        )
                        .frame(width: proxy.size.width, height: proxy.size.height)
                    }
                    .aspectRatio(1, contentMode: .fit)
                    VStack(alignment: .leading, spacing: isInline ? 0 : 1) {
                        Text(item.title)
                            .font(isInline ? .footnote.weight(.semibold) : .subheadline.weight(.semibold))
                            .lineLimit(1)
                        if let line = isInline ? item.shortLine ?? item.line : item.line {
                            Text(line)
                                .font(isInline ? .caption2 : .caption)
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Text(item.title))
            .accessibilityHint(Text("Ouvre le lecteur"))

            Button(action: onTogglePlay) {
                Group {
                    if item.isLoading {
                        WorkingRing()
                    } else {
                        Image(systemName: item.isPlaying ? "pause.fill" : "play.fill")
                            .font(.system(size: isInline ? 18 : 20))
                            .contentTransition(.symbolEffect(.replace))
                    }
                }
                .frame(width: isInline ? 32 : 40, height: 40)
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .disabled(item.isLoading)
            .accessibilityLabel(Text(item.isPlaying ? "Pause" : "Lecture"))

            // Room for it only over the bar: folded, pause alone.
            if !isInline {
                Button(action: onSkipBack) {
                    Image(systemName: "gobackward.30")
                        .font(.system(size: 22))
                        .frame(width: 40, height: 40)
                        .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .disabled(item.isLoading)
                .accessibilityLabel(Text("Reculer de 30 secondes"))
            }
        }
        .padding(.trailing, isInline ? 4 : 8)
    }
}

extension PlayerAccessory.Item {
    static let preview = PlayerAccessory.Item(
        title: ListeningTitle.preview.title,
        line: ListeningText.accessoryLine(.preview),
        shortLine: ListeningText.shortLine(.preview),
        coverURL: ListeningTitle.preview.coverURL,
        isPlaying: true,
        isLoading: false
    )
}

#Preview("Over the tab bar") {
    TabView {
        Tab("Accueil", systemImage: "house.fill") {
            List(0..<40) { Text("Ligne \($0)") }
        }
        Tab("Bibliothèque", systemImage: "books.vertical.fill") { Color.clear }
    }
    .tabBarMinimizeBehavior(.onScrollDown)
    .tabViewBottomAccessory {
        PlayerAccessory(item: .preview, onOpen: {}, onTogglePlay: {}, onSkipBack: {})
    }
}
