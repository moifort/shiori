import SwiftUI

/// Everything the Amis tab can ask for.
enum FriendsAction {
    case toggle(String)
    case openBook(FriendsShelfEntry)
    case openMyBook(FriendBook)
    case openLibrary(Friend)
    case openSeries(Friend)
    case openStatistics(Friend)
    case invite
    /// A friend's avatar held, "Retirer" chosen and confirmed.
    case remove(String)
    case refresh
}

/// The Amis tab, as the Library tab lays itself out: the friends' avatars at
/// the top, which narrow the whole page — nobody picked shows every friend,
/// one tapped narrows it to that friend alone, and an only friend stands
/// picked — then, for one friend, the rows of their books and series, and the
/// rails: what they are reading, what they hearted, what they finished, what
/// waits on their pile. A rail with nothing in it is not drawn. With every
/// friend shown, each cover says whose it is.
///
/// Nobody shown sharing a book — a friend who added none, or keeps every one
/// to themselves — the rows and rails give way to an empty state: the rows
/// would only open empty pages.
///
/// Without a friend, the page invites one: the reader's avatar among empty
/// places, and what their friends will see of their shelf.
struct FriendsPage: View {
    let friends: [Friend]
    let selected: String?
    let shelf: FriendsShelf
    /// The one friend picked, whose library and series the rows open.
    let soleFriend: Friend?
    /// The reader's own shelf, for the page without a friend.
    let myShelf: FriendProfile?
    let hasNoFriend: Bool
    let isWaiting: Bool
    let loadFailed: String?
    let isInviting: Bool
    /// The friend an invitation just joined, welcomed in the avatars' row.
    var welcomed: String? = nil
    let onAction: (FriendsAction) async -> Void

    var body: some View {
        Group {
            if let loadFailed {
                EmptyState.failure("Impossible de charger vos amis", message: loadFailed) {
                    await onAction(.refresh)
                }
            } else if hasNoFriend {
                ScrollView { FriendsEmptyInvite(myShelf: myShelf, isInviting: isInviting, onAction: onAction) }
            } else {
                content
            }
        }
        .background(Color(.systemBackground))
        .navigationTitle("Amis")
        .scrollAwayBar(String(localized: "Amis")) {
            if !hasNoFriend {
                ScrollBarButton(title: "Inviter", systemImage: "person.badge.plus") {
                    Task { await onAction(.invite) }
                }
            }
        }
        .refreshable { await onAction(.refresh) }
        .overlay(alignment: .top) {
            if isWaiting { ProgressView().padding(.top, 120) }
        }
    }

    private var content: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 30) {
                VStack(alignment: .leading, spacing: 16) {
                    FriendAvatarPicker(
                        items: friends.map { .init(id: $0.userId, name: $0.displayName, avatar: $0.avatar) },
                        selected: selected,
                        welcomed: welcomed,
                        onRemove: { id in Task { await onAction(.remove(id)) } }
                    ) { id in Task { await onAction(.toggle(id)) } }
                    .accessibilityIdentifier("friends-avatars")
                    if let soleFriend, !sharesNothing {
                        VStack(spacing: 0) {
                            LibraryLinkRow(symbol: "book.pages", title: String(localized: "Livres")) {
                                Task { await onAction(.openLibrary(soleFriend)) }
                            }
                            LibraryLinkRow(symbol: "square.stack", title: String(localized: "Séries")) {
                                Task { await onAction(.openSeries(soleFriend)) }
                            }
                            LibraryLinkRow(symbol: "chart.bar", title: String(localized: "Statistiques")) {
                                Task { await onAction(.openStatistics(soleFriend)) }
                            }
                        }
                        .padding(.horizontal, 20)
                        .transition(.opacity)
                    }
                }
                .environment(\.colorScheme, .dark)
                // Over the rails, so a welcome's confetti fall in front of them.
                .zIndex(1)
                if sharesNothing {
                    nothingShared
                        .padding(.top, 60)
                        .transition(.opacity)
                } else {
                    rails
                }
            }
            .padding(.top, 4)
            .padding(.bottom, 32)
            .animation(.smooth, value: selected)
            .animation(.smooth, value: sharesNothing)
            .background(alignment: .top) {
                CoverBackdrop(url: backdropURL, fadeHeight: 160, ground: Color(.systemBackground))
                    .frame(height: 760)
                    .offset(y: -300)
                    .animation(.smooth, value: backdropURL)
            }
        }
    }

    /// One friend shown speaks of them in the singular, every friend in the plural.
    private var isOne: Bool { soleFriend != nil }

    /// Nobody shown shares a single book: what the friends list counts, the
    /// books kept to themselves left out. The rails must be empty too, so a
    /// count that lags never hides books on screen.
    private var sharesNothing: Bool {
        guard shelf.isEmpty, !friends.isEmpty else { return false }
        if let soleFriend { return soleFriend.bookCount == 0 }
        return friends.allSatisfy { $0.bookCount == 0 }
    }

    @ViewBuilder private var nothingShared: some View {
        if let soleFriend {
            EmptyState(
                systemImage: "book.pages",
                title: "Aucun livre",
                verbatim: String(localized: "\(soleFriend.displayName) ne partage encore aucun livre avec vous.")
            )
        } else {
            EmptyState(
                systemImage: "book.pages",
                title: "Aucun livre",
                message: "Vos amis ne partagent encore aucun livre avec vous."
            )
        }
    }

    @ViewBuilder private var rails: some View {
        rail("Lecture en cours", shelf.reading, context: .recent)
        // The title says they are hearted: the foot names the genre instead.
        rail("Derniers coups de cœur", shelf.favorites, context: .genre)
        rail("Terminés récemment", shelf.finished, context: .read)
        rail(isOne ? "Sur sa pile" : "Sur leur pile", shelf.pile, context: .pile)
    }

    @ViewBuilder
    private func rail(_ title: LocalizedStringKey, _ entries: [FriendsShelfEntry], context: PosterLabel.Context) -> some View {
        if !entries.isEmpty {
            FriendsRail(
                title: title,
                items: entries.map { entry in
                    FriendsRail.Item(
                        id: entry.id,
                        book: entry.book.book,
                        label: PosterLabel.of(entry.book.book, in: context),
                        friendName: isOne ? nil : (entry.friendName ?? String(localized: "Un lecteur")),
                        friendAvatar: entry.avatar(among: friends)
                    )
                }
            ) { item in
                if let entry = entries.first(where: { $0.id == item.id }) {
                    Task { await onAction(.openBook(entry)) }
                }
            }
        }
    }

    /// The colours under the avatars: the first book in progress, or the
    /// first of any rail.
    private var backdropURL: URL? {
        (shelf.reading.first ?? shelf.favorites.first ?? shelf.finished.first ?? shelf.pile.first)?.book.book.coverURL
    }
}

#Preview("Every friend") {
    NavigationStack {
        FriendsPage(
            friends: Friend.previews, selected: nil, shelf: .preview, soleFriend: nil, myShelf: nil,
            hasNoFriend: false, isWaiting: false, loadFailed: nil, isInviting: false
        ) { _ in }
    }
}

#Preview("One friend") {
    NavigationStack {
        FriendsPage(
            friends: Friend.previews, selected: "camille", shelf: FriendsShelf.preview.narrowed(to: ["camille"]),
            soleFriend: Friend.previews[0], myShelf: nil,
            hasNoFriend: false, isWaiting: false, loadFailed: nil, isInviting: false
        ) { _ in }
    }
}

#Preview("Only friend") {
    NavigationStack {
        FriendsPage(
            friends: [Friend.previews[0]], selected: Friend.previews[0].userId,
            shelf: FriendsShelf.preview.narrowed(to: [Friend.previews[0].userId]),
            soleFriend: Friend.previews[0], myShelf: nil,
            hasNoFriend: false, isWaiting: false, loadFailed: nil, isInviting: false
        ) { _ in }
    }
}

#Preview("Friend sharing nothing") {
    NavigationStack {
        FriendsPage(
            friends: Friend.previews + [.sharingNothing], selected: Friend.sharingNothing.userId,
            shelf: FriendsShelf(), soleFriend: .sharingNothing, myShelf: nil,
            hasNoFriend: false, isWaiting: false, loadFailed: nil, isInviting: false
        ) { _ in }
    }
}

#Preview("No friend") {
    NavigationStack {
        FriendsPage(
            friends: [], selected: nil, shelf: FriendsShelf(), soleFriend: nil, myShelf: .preview,
            hasNoFriend: true, isWaiting: false, loadFailed: nil, isInviting: false
        ) { _ in }
    }
}
