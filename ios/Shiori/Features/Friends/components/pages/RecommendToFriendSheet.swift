import SwiftUI

/// "Conseiller à un ami", from a book read: the book, the friends as avatars
/// to pick — one or several, those it went to already greyed and checked —
/// and the words they will read with it, in the reader's own bubble. The
/// paper plane sends; the sheet then says to whom, the friend's avatar
/// settling on the tilted cover, and closes itself.
struct RecommendToFriendSheet: View {
    let book: Book
    let friends: [Friend]
    /// The friends it went to already: greyed, checked, not picked again.
    var alreadySent: Set<String> = []
    /// Sends to the friends picked; answers whether it went.
    let onSend: ([String]) async -> Bool
    let onClose: () -> Void
    /// Opens already sent to these friends, for a preview of the confirmation.
    var shownSent: [Friend]? = nil
    /// Opens with these friends picked, for a preview.
    var shownPicked: [String] = []

    @State private var picked: [String] = []
    @State private var sending = false
    /// The friends it just went to: the sheet says so, then closes.
    @State private var sent: [Friend]?

    private static let avatarSize: CGFloat = 62
    /// How long "Conseillé à …" stays before the sheet closes on its own.
    private static let confirmationDelay: Duration = .milliseconds(1400)

    var body: some View {
        NavigationStack {
            Group {
                if let sent = sent ?? shownSent {
                    confirmation(sent)
                        .transition(.blurReplace.combined(with: .scale(0.96)))
                } else {
                    picker
                        .transition(.blurReplace)
                }
            }
            .animation(.smooth(duration: 0.45), value: sent?.map(\.id))
            .navigationTitle((sent ?? shownSent) == nil ? Text("Conseiller à un ami") : Text(verbatim: ""))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if (sent ?? shownSent) == nil {
                    ToolbarItem(placement: .cancellationAction) {
                        ToolbarIconButton(title: "Annuler", systemImage: "xmark", role: .cancel, action: onClose)
                            .accessibilityIdentifier("recommend-cancel")
                    }
                    ToolbarItem(placement: .confirmationAction) {
                        ToolbarIconButton(title: "Envoyer", systemImage: "paperplane.fill") { send() }
                            .disabled(picked.isEmpty || sending)
                            .accessibilityIdentifier("recommend-send")
                    }
                }
            }
        }
        .presentationDetents([.height(560)])
        .onAppear { if picked.isEmpty { picked = shownPicked } }
        .sensoryFeedback(.success, trigger: sent != nil)
        .sensoryFeedback(.selection, trigger: picked)
        #if DEBUG
        .onShowcaseDemo("pick") { step in
            if let friend = step.target, !picked.contains(friend) { picked.append(friend) }
        }
        .onShowcaseDemo("recommend-send") { _ in send() }
        #endif
    }

    // MARK: - Picking

    private var picker: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                HStack(spacing: 14) {
                    BookCover(book: book, width: 52, showsFormatBadge: false)
                        .shadow(color: .black.opacity(0.25), radius: 8, y: 4)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(book.title)
                            .font(.headline)
                            .lineLimit(2)
                        Text(book.authorLine)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                }
                LazyVGrid(
                    columns: [GridItem(.adaptive(minimum: Self.avatarSize + 12), spacing: 10, alignment: .top)],
                    alignment: .leading,
                    spacing: 16
                ) {
                    ForEach(friends) { avatar($0) }
                }
                VStack(alignment: .trailing, spacing: 6) {
                    MessageBubble(text: String(localized: "Je te le conseille."), isMine: true)
                    Text(caption)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .contentTransition(.opacity)
                        .animation(.smooth, value: caption)
                }
                .frame(maxWidth: .infinity, alignment: .trailing)
            }
            .padding(.horizontal, 22)
            .padding(.top, 12)
            .padding(.bottom, 24)
        }
        .scrollBounceBehavior(.basedOnSize)
    }

    /// What the bubble is: the words the friend reads with the book.
    private var caption: String {
        let names = friends.filter { picked.contains($0.id) }.map(\.displayName)
        return names.count == 1
            ? String(localized: "Ce que \(names[0]) lira avec le livre")
            : String(localized: "Ce que vos amis liront avec le livre")
    }

    private func avatar(_ friend: Friend) -> some View {
        let isSent = alreadySent.contains(friend.id)
        let isPicked = picked.contains(friend.id)
        let isFaded = !isSent && !picked.isEmpty && !isPicked
        return Button {
            if let index = picked.firstIndex(of: friend.id) {
                picked.remove(at: index)
            } else {
                picked.append(friend.id)
            }
        } label: {
            VStack(spacing: 6) {
                AccountAvatarView(avatar: friend.avatar, firstName: friend.firstName, size: Self.avatarSize)
                    .opacity(isSent ? 0.55 : isFaded ? 0.4 : 1)
                    .padding(4)
                    .overlay {
                        Circle().strokeBorder(.primary, lineWidth: isPicked ? 2 : 0)
                    }
                    .overlay(alignment: .bottomTrailing) {
                        if isSent {
                            Image(systemName: "checkmark")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(Color(.systemBackground))
                                .frame(width: 22, height: 22)
                                .background(.primary, in: .circle)
                                .overlay { Circle().strokeBorder(Color(.systemBackground), lineWidth: 2) }
                        }
                    }
                    .scaleEffect(isPicked ? 1.04 : 1)
                Text(isSent ? String(localized: "Déjà conseillé") : friend.displayName)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(isSent || isFaded ? .secondary : .primary)
                    .lineLimit(1)
            }
            .frame(width: Self.avatarSize + 12)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .disabled(isSent)
        .animation(.spring(response: 0.32, dampingFraction: 0.62), value: isPicked)
        .animation(.smooth, value: isFaded)
        .accessibilityLabel(Text(friend.displayName))
        .accessibilityAddTraits(isPicked ? .isSelected : [])
        .accessibilityIdentifier("recommend-friend-\(friend.id)")
    }

    private func send() {
        let ids = picked
        sending = true
        Task {
            let went = await onSend(ids)
            sending = false
            guard went else { return }
            withAnimation(.smooth(duration: 0.45)) {
                sent = friends.filter { ids.contains($0.id) }
            }
            try? await Task.sleep(for: Self.confirmationDelay)
            onClose()
        }
    }

    // MARK: - Sent

    private func confirmation(_ sent: [Friend]) -> some View {
        SentConfirmation(book: book, friends: sent)
    }
}

/// The send said: the cover tilts, the friends' avatars settle on its corner,
/// the check draws itself, and the line names them.
private struct SentConfirmation: View {
    let book: Book
    let friends: [Friend]

    @State private var settled = false

    var body: some View {
        VStack(spacing: 0) {
            BookCover(book: book, width: 110, showsFormatBadge: false)
                .shadow(color: .black.opacity(0.3), radius: 14, y: 8)
                .rotationEffect(.degrees(settled ? -4 : 0))
                .overlay(alignment: .bottomTrailing) {
                    HStack(spacing: -10) {
                        ForEach(friends.prefix(3)) { friend in
                            AccountAvatarView(avatar: friend.avatar, firstName: friend.firstName, size: 48)
                                .padding(3)
                                .background(Color(.systemBackground), in: .circle)
                        }
                    }
                    .offset(x: 18, y: 14)
                    .scaleEffect(settled ? 1 : 0.2, anchor: .center)
                    .opacity(settled ? 1 : 0)
                }
                .padding(.top, 40)
            Image(systemName: "checkmark")
                .font(.system(size: 26, weight: .bold))
                .foregroundStyle(Color(.systemBackground))
                .frame(width: 56, height: 56)
                .background(.primary, in: .circle)
                .symbolEffect(.bounce, value: settled)
                .scaleEffect(settled ? 1 : 0.5)
                .opacity(settled ? 1 : 0)
                .padding(.top, 36)
            Text(title)
                .font(.title2.weight(.bold))
                .multilineTextAlignment(.center)
                .padding(.top, 16)
            Text(friends.count == 1 ? "Le livre apparaît sur son accueil." : "Le livre apparaît sur leur accueil.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .padding(.top, 4)
        }
        .padding(.horizontal, 24)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .onAppear {
            withAnimation(.spring(response: 0.5, dampingFraction: 0.62).delay(0.1)) { settled = true }
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("recommend-sent")
    }

    /// "Conseillé à Sophie", "… à Sophie et Marc", "… à Sophie et 2 autres".
    private var title: String {
        let names = friends.map(\.displayName)
        switch names.count {
        case 1: return String(localized: "Conseillé à \(names[0])")
        case 2: return String(localized: "Conseillé à \(names[0]) et \(names[1])")
        default: return String(localized: "Conseillé à \(names[0]) et \(names.count - 1) autres")
        }
    }
}

#Preview {
    Color.clear.sheet(isPresented: .constant(true)) {
        RecommendToFriendSheet(
            book: .preview,
            friends: Friend.previews,
            alreadySent: [Friend.previews.last?.id ?? ""],
            onSend: { _ in true },
            onClose: {}
        )
    }
}
