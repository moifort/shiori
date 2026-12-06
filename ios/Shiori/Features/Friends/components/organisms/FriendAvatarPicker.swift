import SwiftUI

/// The friends as avatars, the way the page is narrowed. "Tous" comes first
/// and shows every friend; an avatar tapped picks that friend alone, in place
/// of the one picked before, and tapped again goes back to "Tous". The pick
/// wears a white ring, which glides from one avatar to the next, the others
/// fade, and the row scrolls the pick to its centre. The ring does not travel:
/// it fades in on the avatar tapped, tightening onto it, and fades out of the
/// one let go.
///
/// Up to nine friends, one row of large faces, which scrolls past the screen.
/// From ten, the faces shrink onto two rows, filled row by row: the first takes
/// the larger half, the second the rest, and both scroll together; the switch
/// slides each face to its new place. "Tous" is one place like the others,
/// first in the first row: a glass disc with the first faces clustered in it,
/// as Messages draws a group. An only friend stands picked: the row then has
/// no "Tous".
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
    @Namespace private var place
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static let allId = "friends-all"
    /// Past this many friends, the faces shrink onto two rows.
    private static let oneRowLimit = 9

    private var showsAll: Bool { items.count > 1 }
    private var isGrid: Bool { items.count > Self.oneRowLimit }
    private var size: CGFloat { isGrid ? 44 : 62 }

    var body: some View {
        ScrollViewReader { reader in
            ScrollView(.horizontal) {
                Group {
                    if isGrid {
                        VStack(alignment: .leading, spacing: 12) {
                            ForEach(rows, id: \.first) { row in
                                HStack(alignment: .top, spacing: 10) {
                                    ForEach(row, id: \.self) { place($0) }
                                }
                            }
                        }
                    } else {
                        HStack(alignment: .top, spacing: 14) {
                            ForEach(ids, id: \.self) { place($0) }
                        }
                    }
                }
                .padding(.vertical, 2)
            }
            .scrollIndicators(.hidden)
            .contentMargins(.horizontal, 20, for: .scrollContent)
            // The confetti fly well past the row.
            .scrollClipDisabled()
            .animation(.smooth(duration: 0.4), value: isGrid)
            .onChange(of: welcomed, initial: true) { _, id in
                guard let id else { return }
                withAnimation(.smooth) { reader.scrollTo(id, anchor: .center) }
            }
            .onChange(of: selected, initial: true) { _, id in
                withAnimation(.smooth) { reader.scrollTo(id ?? Self.allId, anchor: .center) }
            }
        }
    }

    /// Every place in order, "Tous" first.
    private var ids: [String] {
        (showsAll ? [Self.allId] : []) + items.map(\.id)
    }

    /// The places on two rows for the grid, the first filled first: it takes
    /// the larger half, the second the rest.
    private var rows: [[String]] {
        let split = (ids.count + 1) / 2
        return [Array(ids[..<split]), Array(ids[split...])]
    }

    @ViewBuilder
    private func place(_ id: String) -> some View {
        if id == Self.allId {
            all.id(id)
        } else if let item = items.first(where: { $0.id == id }) {
            avatar(item)
                .id(id)
                .zIndex(id == welcomed ? 1 : 0)
        }
    }

    /// Every friend at once: a glass disc with the first faces clustered in
    /// it, as Messages draws a group.
    private var all: some View {
        let isPicked = selected == nil
        return Button {
            if let selected { onToggle(selected) }
        } label: {
            label(String(localized: "Tous"), id: Self.allId, isPicked: isPicked, isFaded: !isPicked) {
                GroupFaces(items: Array(items.prefix(4)), size: size)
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
            label(item.name, id: item.id, isPicked: isPicked, isFaded: isFaded) {
                AccountAvatarView(avatar: item.avatar, firstName: item.name, size: size)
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
        id: String,
        isPicked: Bool,
        isFaded: Bool,
        @ViewBuilder disc: () -> some View
    ) -> some View {
        VStack(spacing: 5) {
            disc()
                .opacity(isFaded ? 0.4 : 1)
                .padding(isGrid ? 3 : 4)
                .background {
                    if isPicked {
                        Circle()
                            .strokeBorder(.white, lineWidth: 2)
                            .transition(ringTransition)
                    }
                }
                .matchedGeometryEffect(id: id, in: place)
            Text(name)
                .font((isGrid ? Font.caption2 : .caption).weight(.semibold))
                .foregroundStyle(isFaded ? .secondary : .primary)
                .lineLimit(1)
        }
        .frame(width: size + (isGrid ? 12 : 8))
        .contentShape(.rect)
        .animation(.smooth(duration: 0.35), value: isPicked)
        .animation(.smooth(duration: 0.35), value: isFaded)
    }

    /// The ring appears on the avatar itself, closing in from a little wider,
    /// and fades where it was; a plain fade when motion is reduced.
    private var ringTransition: AnyTransition {
        reduceMotion ? .opacity : .opacity.combined(with: .scale(scale: 1.18))
    }
}

/// Up to four faces clustered in a glass disc, of different sizes, as
/// Messages draws a group's picture.
private struct GroupFaces: View {
    let items: [FriendAvatarPicker.Item]
    let size: CGFloat

    /// Each face's centre and radius, as fractions of the disc.
    private var spots: [(x: CGFloat, y: CGFloat, r: CGFloat)] {
        switch items.count {
        case 0, 1: [(0.5, 0.5, 0.3)]
        case 2: [(0.38, 0.4, 0.25), (0.65, 0.64, 0.21)]
        case 3: [(0.38, 0.37, 0.24), (0.69, 0.45, 0.18), (0.44, 0.71, 0.18)]
        default: [(0.36, 0.36, 0.22), (0.68, 0.34, 0.17), (0.65, 0.66, 0.21), (0.32, 0.69, 0.15)]
        }
    }

    var body: some View {
        ZStack(alignment: .topLeading) {
            Circle().fill(.white.opacity(0.14))
            Circle().strokeBorder(.white.opacity(0.22), lineWidth: 1)
            ForEach(Array(zip(items, spots).enumerated()), id: \.offset) { _, pair in
                let (item, spot) = pair
                let diameter = size * spot.r * 2
                AccountAvatarView(avatar: item.avatar, firstName: item.name, size: diameter)
                    .position(x: size * spot.x, y: size * spot.y)
            }
        }
        .frame(width: size, height: size)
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

#Preview("5 friends") {
    FriendAvatarPicker(items: Array(FriendAvatarPicker.manyPreviewItems.prefix(5)), selected: nil) { _ in }
        .preferredColorScheme(.dark)
}

#Preview("9 friends, one picked") {
    FriendAvatarPicker(items: Array(FriendAvatarPicker.manyPreviewItems.prefix(9)), selected: "chloe") { _ in }
        .preferredColorScheme(.dark)
}

#Preview("10 friends") {
    FriendAvatarPicker(items: Array(FriendAvatarPicker.manyPreviewItems.prefix(10)), selected: nil) { _ in }
        .preferredColorScheme(.dark)
}

#Preview("15 friends, one picked") {
    FriendAvatarPicker(items: FriendAvatarPicker.manyPreviewItems, selected: "manon") { _ in }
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
        Item(id: "paul", name: "Paul", avatar: .hero(.merlin)),
        Item(id: "nina", name: "Nina", avatar: .hero(.nemo)),
        Item(id: "adam", name: "Adam", avatar: .hero(.bilbo)),
        Item(id: "zoe", name: "Zoé", avatar: .initials),
    ]
}
