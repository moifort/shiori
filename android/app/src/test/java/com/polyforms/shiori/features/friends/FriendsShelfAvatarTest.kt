package com.polyforms.shiori.features.friends

import com.polyforms.shiori.shared.Book
import com.polyforms.shiori.shared.ReadingStatus
import com.polyforms.shiori.shared.account.AccountAvatar
import com.polyforms.shiori.shared.account.AvatarColor
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Test

class FriendsShelfAvatarTest {
    @Test
    fun `a cover wears the avatar of the friends row`() {
        val colas = Friend(userId = "colas", firstName = "Colas", since = Instant.EPOCH, avatarColor = "GREEN")
        // What the shelf query answers: the book carries no avatar of its own.
        val book = FriendBook(Book(id = "b", title = "Dune", authors = listOf("Frank Herbert"), status = ReadingStatus.READ), inLibrary = false)
        val entry = FriendsShelfEntry("colas", "Colas", book)

        assertEquals(AccountAvatar.Tinted(AvatarColor.GREEN), entry.avatar(listOf(colas)))
        assertEquals(AccountAvatar.Initials, entry.avatar(emptyList()))
    }
}
