import SwiftUI

/// The one colour Shiori allows itself on a label: a warm gold that says the
/// reader is Premium. Every other pill stays white on glass; this exception is
/// kept for the subscription alone, so it keeps meaning one thing.
enum PremiumGold {
    static let gradient = LinearGradient(
        colors: [
            Color(red: 1.00, green: 0.886, blue: 0.541),
            Color(red: 0.965, green: 0.714, blue: 0.251),
            Color(red: 0.890, green: 0.525, blue: 0.169),
        ],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )
    /// The text drawn on the gold: a near-black brown, legible in light and dark.
    static let ink = Color(red: 0.10, green: 0.063, blue: 0)
}

/// "Premium" in gold, beside the reader's name.
struct PremiumBadge: View {
    var body: some View {
        Label("Premium", systemImage: "sparkles")
            .font(.caption2.weight(.bold))
            .labelStyle(PremiumBadgeLabelStyle())
            .foregroundStyle(PremiumGold.ink)
            .lineLimit(1)
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .background(PremiumGold.gradient, in: .capsule)
            .fixedSize()
    }
}

/// The sparkles glued to the word, tighter than a label's default spacing.
private struct PremiumBadgeLabelStyle: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 3) {
            configuration.icon
            configuration.title
        }
    }
}

/// The reader's avatar, ringed in gold when they are Premium. The frame is the
/// same in both states, so the row does not move when the ring comes or goes.
struct PremiumAvatar: View {
    let avatar: AccountAvatar
    let firstName: String?
    let isPremium: Bool
    var size: CGFloat = 40

    /// The ring and the black gap inside it.
    private var inset: CGFloat { (size / 20).rounded() * 2 }

    var body: some View {
        AccountAvatarView(avatar: avatar, firstName: firstName, size: isPremium ? size - inset * 2 : size)
            .frame(width: size, height: size)
            .background {
                Circle()
                    .strokeBorder(PremiumGold.gradient, lineWidth: inset / 2)
                    .opacity(isPremium ? 1 : 0)
                    .scaleEffect(isPremium ? 1 : 0.85)
            }
    }
}

#Preview {
    VStack(spacing: 20) {
        PremiumBadge()
        HStack(spacing: 20) {
            PremiumAvatar(avatar: .hero(.carl), firstName: "Thibaut", isPremium: true)
            PremiumAvatar(avatar: .hero(.carl), firstName: "Thibaut", isPremium: false)
        }
    }
    .padding()
}
