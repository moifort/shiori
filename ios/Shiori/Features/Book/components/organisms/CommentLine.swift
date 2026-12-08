import SwiftUI

/// One line of a book's conversation, as Messages draws it: the month
/// centred over its first line, a friend's words in grey on the leading
/// edge — their name over their first line, their face beside their last —
/// and the reader's own note in blue, without a face. The reader's own page
/// and a friend's book page draw the same lines.
struct CommentLine: View {
    let line: CommentThread.Line
    /// The reader's note tapped: their own page opens it to edit.
    var onEditNote: (() -> Void)?

    var body: some View {
        switch line {
        case let .month(date):
            Text(CommentThread.monthTitle(date))
                .font(.caption.weight(.semibold))
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity)
                .padding(.top, 4)
        case let .friend(opinion, text, showsName, showsAvatar, isVerdict):
            MessageBubble(
                text: text,
                sender: opinion.friendName,
                avatar: opinion.avatar,
                showsSender: showsName,
                showsAvatar: showsAvatar
            )
            .copyable(text)
            // Two lines of one friend sit close, as Messages runs them.
            .padding(.top, showsName ? 0 : -6)
            .accessibilityIdentifier("book-friend-\(isVerdict ? "verdict" : "note")-\(opinion.friendId)")
        case let .mine(note):
            MessageBubble(text: note, isMine: true, action: onEditNote)
                .copyable(note)
                .accessibilityIdentifier("book-note")
        }
    }
}

#Preview {
    let guillaume = FriendOpinions.preview.opinions[0]
    VStack(spacing: 12) {
        CommentLine(line: .month(guillaume.saidAt))
        CommentLine(line: .friend(
            guillaume, text: guillaume.note ?? "", showsName: true, showsAvatar: false, isVerdict: false
        ))
        CommentLine(line: .friend(
            guillaume, text: CommentThread.verdict(of: guillaume) ?? "", showsName: false, showsAvatar: true, isVerdict: true
        ))
        CommentLine(line: .mine("Relu pour le club, toujours aussi drôle."), onEditNote: {})
    }
    .padding(20)
    .background(Color(.systemGroupedBackground))
}
