import SwiftUI

/// Whose book it is, in a friend's book page's navigation bar: their avatar
/// and first name on the bar's own glass, as tall as its round buttons. A long
/// first name stops at 140 pt with an ellipsis rather than crowd the bar.
struct FriendToolbarTag: View {
    let name: String
    let avatar: AccountAvatar

    /// The bar's buttons' height; the avatar keeps 4 pt of glass around it.
    private static let height: CGFloat = 44
    private static let avatarSize: CGFloat = 36
    private static let nameWidth: CGFloat = 140

    var body: some View {
        HStack(spacing: 8) {
            AccountAvatarView(avatar: avatar, firstName: name, size: Self.avatarSize)
            // As wide as the name, never past the cap: a `frame(maxWidth:)`
            // would take the whole cap the bar offers, even for "Léa".
            CappedWidth(maxWidth: Self.nameWidth) {
                Text(name)
                    .font(.headline)
                    .lineLimit(1)
                    .truncationMode(.tail)
            }
        }
        .padding(.leading, (Self.height - Self.avatarSize) / 2)
        .padding(.trailing, 12)
        .frame(height: Self.height)
    }
}

/// Lays its one child out at its own width, offered no more than `maxWidth`.
private struct CappedWidth: Layout {
    let maxWidth: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard let child = subviews.first else { return .zero }
        let width = min(proposal.width ?? maxWidth, maxWidth)
        return child.sizeThatFits(ProposedViewSize(width: width, height: proposal.height))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        subviews.first?.place(
            at: bounds.origin, proposal: ProposedViewSize(width: bounds.width, height: bounds.height)
        )
    }
}

#Preview {
    NavigationStack {
        Color.orange.ignoresSafeArea()
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    FriendToolbarTag(name: "Camille", avatar: .hero(.alice))
                }
            }
    }
}

#Preview("Long first name") {
    NavigationStack {
        Color.orange.ignoresSafeArea()
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    FriendToolbarTag(name: "Marie-Charlotte-Alexandrine", avatar: .initials)
                }
            }
    }
}
