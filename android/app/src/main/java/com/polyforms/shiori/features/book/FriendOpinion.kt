package com.polyforms.shiori.features.book

import com.polyforms.shiori.shared.DateText
import com.polyforms.shiori.shared.L
import com.polyforms.shiori.shared.account.AccountAvatar
import com.polyforms.shiori.shared.account.AvatarColor
import com.polyforms.shiori.shared.account.AvatarHero
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale

/** What a friend said of a story the reader also keeps: their stars, their heart, their note, as their own copy holds them — one per friend. */
data class FriendOpinion(
    val friendId: String,
    val friendName: String,
    val avatarHero: AvatarHero? = null,
    val avatarColor: AvatarColor? = null,
    /** Their copy, for the page that opens it. */
    val bookId: String,
    val rating: Double? = null,
    val favorite: Boolean = false,
    val note: String? = null,
    /** When they said it, what the conversation is ordered and dated by. */
    val saidAt: Instant,
) {
    val id: String get() = friendId

    /** What they wear; their initials on slate without one. */
    val avatar: AccountAvatar
        get() = avatarHero?.let { AccountAvatar.Hero(it) } ?: avatarColor?.let { AccountAvatar.Tinted(it) } ?: AccountAvatar.Initials
}

/** The friends' opinions of one book, and the day the reader's own note was written, so the page can set it among them. */
data class FriendOpinions(
    val opinions: List<FriendOpinion> = emptyList(),
    val noteDate: Instant? = null,
    /** The reader's own note, under a friend's book: their own page reads it off the book itself. */
    val note: String? = null,
) {
    companion object {
        /** Fixtures for previews: Guillaume's note and verdict in October, Camille's heart and Sophie's stars in December. */
        val preview = FriendOpinions(
            opinions = listOf(
                FriendOpinion(
                    "guillaume", "Guillaume", AvatarHero.KVOTHE, bookId = "g-1", rating = 4.0,
                    note = "La meilleure SF que j'ai lue depuis des années. Rocky m'a fait pleurer de rire.",
                    saidAt = Instant.ofEpochSecond(1_791_792_000), // 2026-10-12
                ),
                FriendOpinion("camille", "Camille", AvatarHero.KATNISS, bookId = "c-1", rating = 5.0, favorite = true, saidAt = Instant.ofEpochSecond(1_796_198_400)), // 2026-12-02
                FriendOpinion("sophie", "Sophie", AvatarHero.ALICE, bookId = "s-1", rating = 3.0, saidAt = Instant.ofEpochSecond(1_796_371_200)), // 2026-12-04
            ),
            noteDate = Instant.ofEpochSecond(1_796_630_400), // 2026-12-07
        )

        /** Under Camille's Le Nom du vent: Guillaume in October, Camille's note and heart and Sophie's stars in December, then the reader's own note. */
        val friendBookPreview = FriendOpinions(
            opinions = listOf(
                FriendOpinion(
                    "guillaume", "Guillaume", AvatarHero.KVOTHE, bookId = "g-2", rating = 4.0,
                    note = "Kvothe raconte sa vie et on ne lâche plus le livre.",
                    saidAt = Instant.ofEpochSecond(1_791_792_000), // 2026-10-12
                ),
                FriendOpinion(
                    "camille", "Camille", AvatarHero.ALICE, bookId = "c-2", rating = 5.0, favorite = true,
                    note = "La scène de l'auberge, au début, vaut le livre entier.",
                    saidAt = Instant.ofEpochSecond(1_796_198_400), // 2026-12-02
                ),
                FriendOpinion("sophie", "Sophie", AvatarHero.KATNISS, bookId = "s-2", rating = 3.0, saidAt = Instant.ofEpochSecond(1_796_371_200)), // 2026-12-04
            ),
            noteDate = Instant.ofEpochSecond(1_796_630_400), // 2026-12-07
            note = "Relu cet été, toujours aussi beau.",
        )
    }
}

/**
 * The foot of a book's page as a conversation, as Messages draws one: each friend's note, then
 * their verdict said in words, the reader's own note in its place, the oldest first, with the month
 * written over the first line of each month.
 */
object CommentThread {
    sealed interface Line {
        val id: String

        /** The month the lines under it were written in. */
        data class Month(val month: LocalDate) : Line {
            override val id: String get() = "month-$month"
        }

        /** A friend's words. `showsName` on their first line, `showsAvatar` on their last, as Messages signs a group's run of lines. */
        data class Friend(val opinion: FriendOpinion, val text: String, val showsName: Boolean, val showsAvatar: Boolean, val isVerdict: Boolean) : Line {
            override val id: String get() = "${opinion.friendId}-${if (isVerdict) "verdict" else "note"}"
        }

        /** The reader's own note. */
        data class Mine(val text: String) : Line {
            override val id: String get() = "mine"
        }
    }

    /** The lines, oldest first. The reader's note without a date — a page opened before the server sends one — closes the conversation. */
    fun lines(opinions: List<FriendOpinion>, note: String?, noteDate: Instant?, zone: ZoneId = ZoneId.systemDefault()): List<Line> {
        // Each entry: its date, then either a friend's opinion or the reader's note.
        val dated: List<Pair<Instant?, Any>> = opinions.map { it.saidAt to it } + listOfNotNull(note?.let { noteDate to it })
        // A stable sort: the same day keeps the order given; an undated entry goes last.
        val ordered = dated.sortedWith(compareBy<Pair<Instant?, Any>> { it.first == null }.thenBy { it.first })

        val lines = mutableListOf<Line>()
        var month: LocalDate? = null
        for ((date, entry) in ordered) {
            if (date != null) {
                val current = date.atZone(zone).toLocalDate().withDayOfMonth(1)
                if (current != month) {
                    month = current
                    lines += Line.Month(current)
                }
            }
            when (entry) {
                is String -> lines += Line.Mine(entry)
                is FriendOpinion -> {
                    val said = listOfNotNull(entry.note?.let { it to false }, verdict(entry)?.let { it to true })
                    said.forEachIndexed { index, (text, isVerdict) ->
                        lines += Line.Friend(entry, text, showsName = index == 0, showsAvatar = index == said.size - 1, isVerdict = isVerdict)
                    }
                }
            }
        }
        return lines
    }

    /**
     * A friend's stars said in their own words, in the reader's language: a heart is
     * "J'ai adoré ❤️", stars are a short verdict followed by the score. Null without stars or heart.
     */
    fun verdict(opinion: FriendOpinion): String? {
        if (opinion.favorite) return L("J'ai adoré ❤️")
        val rating = opinion.rating ?: return null
        val score = NumberFormat.getNumberInstance(Locale.getDefault()).apply { maximumFractionDigits = 1 }.format(rating)
        return when {
            rating >= 5 -> L("J'ai adoré, %@/5", score)
            rating >= 4 -> L("J'ai beaucoup aimé, %@/5", score)
            rating >= 3 -> L("Pas mal, %@/5", score)
            rating >= 2 -> L("Bof, %@/5", score)
            else -> L("Je n'ai pas aimé, %@/5", score)
        }
    }

    /** The month over a run of lines, as Messages heads a day: « Octobre 2026 ». */
    fun monthTitle(month: LocalDate): String = DateText.monthLongYear(month).replaceFirstChar { it.titlecase(Locale.getDefault()) }
}
