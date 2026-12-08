package com.polyforms.shiori.features.book.components.organisms

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.polyforms.shiori.PreviewSurface
import com.polyforms.shiori.features.book.CommentThread
import com.polyforms.shiori.features.book.FriendOpinions
import com.polyforms.shiori.shared.components.molecules.MessageBubble
import com.polyforms.shiori.shared.components.styles.Shiori

/**
 * One line of a book's conversation, as Messages draws it: the month centred over its first line,
 * a friend's words in grey on the leading edge — their name over their first line, their face beside
 * their last — and the reader's own note in blue, without a face. The reader's own page and a
 * friend's book page draw the same lines.
 */
@Composable
fun CommentLine(line: CommentThread.Line, onEditNote: (() -> Unit)? = null) {
    when (line) {
        is CommentThread.Line.Month -> Text(
            CommentThread.monthTitle(line.month),
            style = Shiori.type.caption.copy(fontWeight = FontWeight.SemiBold),
            color = Shiori.colors.secondaryLabel,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
        )
        // Two lines of one friend sit close, as Messages runs them.
        is CommentThread.Line.Friend -> Column(Modifier.offset(y = if (line.showsName) 0.dp else (-6).dp)) {
            MessageBubble(
                line.text,
                sender = line.opinion.friendName,
                avatar = line.opinion.avatar,
                showsSender = line.showsName,
                showsAvatar = line.showsAvatar,
            )
        }
        is CommentThread.Line.Mine -> MessageBubble(line.text, isMine = true, action = onEditNote)
    }
}

@Preview(showBackground = true)
@Composable
private fun CommentLinePreview() = PreviewSurface {
    val lines = CommentThread.lines(FriendOpinions.friendBookPreview.opinions, FriendOpinions.friendBookPreview.note, FriendOpinions.friendBookPreview.noteDate)
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        lines.forEach { CommentLine(it) }
    }
}
