import SwiftUI

/// The friends as a row of avatars, the way the page is narrowed. "Tous"
/// comes first and shows every friend; an avatar tapped picks that friend
/// alone, in place of the one picked before, and tapped again goes back to
/// "Tous". The pick wears a white ring, which glides from one avatar to the
/// next, the others fade, and the row scrolls the pick to its centre, so the
/// page says at a glance whose books it shows, however many friends there are.
///
/// An only friend stands picked: the row then has no "Tous".
///
/// A friend an invitation just joined arrives with a welcome: their avatar
/// grows into its place, ringed in white, in a burst of confetti.
///
/// An avatar held offers "Retirer", which asks before stopping the sharing,
/// in a dialog hung on that avatar.
struct FriendAvatarPicker: View {
    struct Item: Identifiable {
        let id: String
        let name: String
        let avatar: AccountAvatar
    }

    let items: [Item]
    let selected: String?
    /// The friend just joined, welcomed while it is set.
    var welcomed: String? = nil
    /// A friend removed, once the reader confirmed. Nil offers no menu.
    var onRemove: ((String) -> Void)? = nil
    let onToggle: (String) -> Void

    /// The friend whose removal waits for the reader's answer.
    @State private var removing: String?
    @Namespace private var ring

    private static let size: CGFloat = 44
    private static let allId = "friends-all"

    private var showsAll: Bool { items.count > 1 }

    var body: some View {
        ScrollViewReader { reader in
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 10) {
                    if showsAll {
                        all.id(Self.allId)
                    }
                    ForEach(items) { item in
                        avatar(item)
                            .id(item.id)
                            .zIndex(item.id == welcomed ? 1 : 0)
                    }
                }
                .padding(.vertical, 2)
            }
            .scrollIndicators(.hidden)
            .contentMargins(.horizontal, 20, for: .scrollContent)
            // The confetti fly well past the row.
            .scrollClipDisabled()
            .onChange(of: welcomed, initial: true) { _, id in
                guard let id else { return }
                withAnimation(.smooth) { reader.scrollTo(id, anchor: .center) }
            }
            .onChange(of: selected, initial: true) { _, id in
                withAnimation(.smooth) { reader.scrollTo(id ?? Self.allId, anchor: .center) }
            }
        }
    }

    /// Every friend at once: a glass disc holding the first three faces.
    private var all: some View {
        let isPicked = selected == nil
        return Button {
            if let selected { onToggle(selected) }
        } label: {
            label(String(localized: "Tous"), isPicked: isPicked, isFaded: !isPicked) {
                Circle()
                    .fill(.white.opacity(0.14))
                    .overlay { Circle().strokeBorder(.white.opacity(0.22), lineWidth: 1) }
                    .overlay {
                        HStack(spacing: -7) {
                            ForEach(items.prefix(3)) { item in
                                AccountAvatarView(avatar: item.avatar, firstName: item.name, size: 18)
                                    .overlay { Circle().strokeBorder(Color(white: 0.24), lineWidth: 1.5) }
                            }
                        }
                    }
                    .frame(width: Self.size, height: Self.size)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text("Tous"))
        .accessibilityAddTraits(isPicked ? .isSelected : [])
    }

    private func avatar(_ item: Item) -> some View {
        let isPicked = selected == item.id
        let isFaded = selected != nil && !isPicked
        return Button { onToggle(item.id) } label: {
            label(item.name, isPicked: isPicked, isFaded: isFaded) {
                AccountAvatarView(avatar: item.avatar, firstName: item.name, size: Self.size)
                    .modifier(Welcome(isOn: item.id == welcomed))
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(item.name))
        .accessibilityAddTraits(isPicked ? .isSelected : [])
        .contextMenu {
            if onRemove != nil {
                Button(role: .destructive) {
                    removing = item.id
                } label: {
                    Label("Retirer", systemImage: "person.badge.minus")
                }
            }
        }
        .confirmationDialog(
            "Retirer \(item.name) de vos amis ?",
            isPresented: .init(
                get: { removing == item.id },
                set: { if !$0 { removing = nil } }
            ),
            titleVisibility: .visible
        ) {
            Button("Retirer", role: .destructive) { onRemove?(item.id) }
            Button("Annuler", role: .cancel) {}
        } message: {
            Text("Vos bibliothèques ne seront plus partagées.")
        }
    }

    /// One place in the row: the disc, ringed in white when picked, its name
    /// under it.
    private func label(
        _ name: String,
        isPicked: Bool,
        isFaded: Bool,
        @ViewBuilder disc: () -> some View
    ) -> some View {
        VStack(spacing: 5) {
            disc()
                .opacity(isFaded ? 0.4 : 1)
                .padding(3)
                .background {
                    if isPicked {
                        Circle()
                            .strokeBorder(.white, lineWidth: 2)
                            .matchedGeometryEffect(id: "ring", in: ring)
                    }
                }
            Text(name)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(isFaded ? .secondary : .primary)
                .lineLimit(1)
        }
        .frame(width: Self.size + 12)
        .contentShape(.rect)
        .animation(.smooth(duration: 0.35), value: isPicked)
        .animation(.smooth(duration: 0.35), value: isFaded)
    }
}

/// A friend's arrival: the avatar grows in past its size and settles, ringed
/// in white with a soft glow, and the confetti burst from behind it.
private struct Welcome: ViewModifier {
    let isOn: Bool

    func body(content: Content) -> some View {
        if isOn {
            content.modifier(Arrival())
        } else {
            content
        }
    }
}

private struct Arrival: ViewModifier {
    @State private var scale: CGFloat = 0.3

    func body(content: Content) -> some View {
        content
            .overlay { Circle().strokeBorder(.white, lineWidth: 3) }
            .shadow(color: .yellow.opacity(0.45), radius: 16)
            .scaleEffect(scale)
            .background { ConfettiBurst().frame(width: 420, height: 420) }
            .task {
                withAnimation(.bouncy(duration: 0.45, extraBounce: 0.15)) { scale = 1.18 }
                try? await Task.sleep(for: .milliseconds(420))
                withAnimation(.smooth(duration: 0.5)) { scale = 1 }
            }
    }
}

#Preview("Nobody picked") {
    FriendAvatarPicker(items: FriendAvatarPicker.previewItems, selected: nil) { _ in }
        .preferredColorScheme(.dark)
}

#Preview("A friend just joined") {
    FriendAvatarPicker(items: FriendAvatarPicker.previewItems, selected: nil, welcomed: "camille") { _ in }
        .preferredColorScheme(.dark)
}

#Preview("One picked") {
    FriendAvatarPicker(items: FriendAvatarPicker.previewItems, selected: "sophie") { _ in }
        .preferredColorScheme(.dark)
}

#Preview("Many friends, one picked") {
    FriendAvatarPicker(items: FriendAvatarPicker.manyPreviewItems, selected: "chloe") { _ in }
        .preferredColorScheme(.dark)
}

extension FriendAvatarPicker {
    static let previewItems: [Item] = [
        Item(id: "marc", name: "Marc", avatar: .hero(.kvothe)),
        Item(id: "sophie", name: "Sophie", avatar: .hero(.alice)),
        Item(id: "lea", name: "Léa", avatar: .hero(.katniss)),
        Item(id: "camille", name: "Camille", avatar: .initials),
    ]

    static let manyPreviewItems: [Item] = previewItems + [
        Item(id: "hugo", name: "Hugo", avatar: .hero(.geralt)),
        Item(id: "julien", name: "Julien", avatar: .hero(.gandalf)),
        Item(id: "chloe", name: "Chloé", avatar: .hero(.arya)),
        Item(id: "thomas", name: "Thomas", avatar: .hero(.holmes)),
        Item(id: "ines", name: "Inès", avatar: .hero(.dorothy)),
        Item(id: "lucas", name: "Lucas", avatar: .hero(.harry)),
        Item(id: "manon", name: "Manon", avatar: .hero(.lupin)),
    ]
}
