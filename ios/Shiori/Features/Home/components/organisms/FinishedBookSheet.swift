import SwiftUI

/// What follows "Marquer lu", as Fitness asks for the effort once a workout is
/// done: the cover, the book named as finished and the stars, between a close
/// button that cancels and a check that marks the book read. Only the check
/// finishes it, rated when stars were given: the cross, or pulling the sheet
/// down, leaves the book as it was — a button tapped by mistake must not end a
/// reading. For a reader with friends, "Le conseiller à" and their avatars
/// under the stars: those picked get the book recommended once it is read.
struct FinishedBookSheet: View {
    let book: Book
    /// The book is finished: the stars given, or nil when none were, and the
    /// friends to recommend it to, none when nobody was picked.
    let onDone: (Double?, [String]) -> Void
    /// The reader changed their mind: the book stays where it was.
    let onCancel: () -> Void

    /// Who the reader may recommend it to: read as the sheet opens, and a
    /// failed read shows no row rather than an error. A book kept to oneself
    /// is never offered.
    var loadFriends: @Sendable () async -> [Friend] = { (try? await FriendsAPI.friends()) ?? [] }

    @State private var rating: Double = 0
    @State private var appeared = false
    @State private var friends: [Friend] = []
    @State private var picked: [String] = []

    var body: some View {
        NavigationStack {
            content
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        ToolbarIconButton(title: "Annuler", systemImage: "xmark", role: .cancel) {
                            onCancel()
                        }
                        .accessibilityIdentifier("finished-cancel")
                    }
                    ToolbarItem(placement: .confirmationAction) {
                        ToolbarIconButton(title: "Marquer lu", systemImage: "checkmark") {
                            onDone(rating == 0 ? nil : rating, picked)
                        }
                        .accessibilityIdentifier("finished-done")
                    }
                }
        }
        .presentationDetents([.height(friends.isEmpty ? 460 : 580)])
        .animation(.smooth, value: friends.isEmpty)
        .task { if !book.hidden { friends = await loadFriends() } }
        .sensoryFeedback(.selection, trigger: picked)
        .presentationDragIndicator(.hidden)
        .onAppear { appeared = true }
        .sensoryFeedback(.success, trigger: appeared)
    }

    private var content: some View {
        VStack(spacing: 0) {
            BookCover(book: book, width: 116, showsFormatBadge: false)
                .shadow(color: .black.opacity(0.25), radius: 14, y: 8)
                .padding(.top, 4)
            Text("Lecture terminée")
                .font(.title2.weight(.bold))
                .padding(.top, 22)
            // The title then the question: "de" before a title elides or
            // not with its first letter, which a sentence cannot know.
            Text(book.title)
                .font(.headline)
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .padding(.top, 4)
                .padding(.horizontal, 24)
            Text("Qu'en avez-vous pensé ?")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .padding(.top, 2)
            // White, as the rest of the sheet: the app's yellow stars stood out of it.
            InteractiveStarRating(rating: $rating, allowsUnset: false, scale: 1.25)
                .padding(.top, 16)
                .accessibilityIdentifier("finished-stars")
            if !friends.isEmpty {
                friendsRow
                    .padding(.top, 26)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
}

extension FinishedBookSheet {
    /// "Le conseiller à" and the friends' avatars: one tapped is picked — it
    /// swells into a ring, the others fade — tapped again, let go.
    private var friendsRow: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Le conseiller à")
                .font(.subheadline.weight(.semibold))
                .padding(.horizontal, 24)
            ScrollView(.horizontal) {
                HStack(spacing: 14) {
                    ForEach(friends) { friend in
                        let isPicked = picked.contains(friend.id)
                        let isFaded = !picked.isEmpty && !isPicked
                        Button {
                            if let index = picked.firstIndex(of: friend.id) {
                                picked.remove(at: index)
                            } else {
                                picked.append(friend.id)
                            }
                        } label: {
                            VStack(spacing: 5) {
                                AccountAvatarView(avatar: friend.avatar, firstName: friend.firstName, size: 46)
                                    .opacity(isFaded ? 0.4 : 1)
                                    .padding(3)
                                    .overlay { Circle().strokeBorder(.primary, lineWidth: isPicked ? 2 : 0) }
                                    .scaleEffect(isPicked ? 1.06 : 1)
                                Text(friend.displayName)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(isFaded ? .secondary : .primary)
                                    .lineLimit(1)
                            }
                            .frame(width: 58)
                            .contentShape(.rect)
                        }
                        .buttonStyle(.plain)
                        .animation(.spring(response: 0.32, dampingFraction: 0.62), value: isPicked)
                        .animation(.smooth, value: isFaded)
                        .accessibilityLabel(Text(friend.displayName))
                        .accessibilityAddTraits(isPicked ? .isSelected : [])
                        .accessibilityIdentifier("finished-friend-\(friend.id)")
                    }
                }
            }
            .contentMargins(.horizontal, 22, for: .scrollContent)
            .scrollIndicators(.hidden)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

#Preview {
    Color.clear.sheet(isPresented: .constant(true)) {
        FinishedBookSheet(book: Book.preview, onDone: { _, _ in }, onCancel: {}, loadFriends: { Friend.previews })
    }
}
