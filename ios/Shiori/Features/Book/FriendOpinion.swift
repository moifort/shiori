import Foundation

/// What a friend said of a story the reader also keeps: their stars, their
/// heart, their note, as their own copy holds them — one per friend.
struct FriendOpinion: Identifiable, Equatable, Sendable {
    var id: String { friendId }
    let friendId: String
    let friendName: String
    var avatarHero: AvatarHero?
    var avatarColor: AvatarColor?
    /// Their copy, for the page that opens it.
    let bookId: String
    var rating: Double?
    var favorite = false
    var note: String?
    /// When they said it, what the conversation is ordered and dated by.
    let saidAt: Date

    /// What they wear; their initials on slate without one.
    var avatar: AccountAvatar {
        if let avatarHero { return .hero(avatarHero) }
        if let avatarColor { return .tinted(avatarColor) }
        return .initials
    }
}

/// The friends' opinions of one book, and the day the reader's own note was
/// written, so the page can set it among them.
struct FriendOpinions: Equatable, Sendable {
    var opinions: [FriendOpinion] = []
    var noteDate: Date?
    /// The reader's own note, under a friend's book: their own page reads it
    /// off the book itself.
    var note: String?
}

/// The foot of a book's page as a conversation, as Messages draws one: each
/// friend's note, then their verdict said in words, the reader's own note in
/// its place, the oldest first, with the month written over the first line
/// of each month.
enum CommentThread {
    enum Line: Equatable, Identifiable {
        /// The month the lines under it were written in.
        case month(Date)
        /// A friend's words. `showsName` on their first line, `showsAvatar`
        /// on their last, as Messages signs a group's run of lines.
        case friend(FriendOpinion, text: String, showsName: Bool, showsAvatar: Bool, isVerdict: Bool)
        /// The reader's own note.
        case mine(String)

        var id: String {
            switch self {
            case let .month(date): "month-\(date.timeIntervalSince1970)"
            case let .friend(opinion, _, _, _, isVerdict): "\(opinion.friendId)-\(isVerdict ? "verdict" : "note")"
            case .mine: "mine"
            }
        }
    }

    /// The lines, oldest first. The reader's note without a date — a page
    /// opened before the server sends one — closes the conversation.
    static func lines(
        opinions: [FriendOpinion],
        note: String?,
        noteDate: Date?,
        calendar: Calendar = .current
    ) -> [Line] {
        enum Entry {
            case friend(FriendOpinion)
            case mine(String)
        }
        var dated: [(date: Date?, entry: Entry)] = opinions.map { ($0.saidAt, .friend($0)) }
        if let note { dated.append((noteDate, .mine(note))) }
        let ordered = dated.enumerated().sorted { left, right in
            switch (left.element.date, right.element.date) {
            case let (l?, r?): l == r ? left.offset < right.offset : l < r
            case (_?, nil): true
            case (nil, _?): false
            case (nil, nil): left.offset < right.offset
            }
        }.map(\.element)

        var lines: [Line] = []
        var month: DateComponents?
        for (date, entry) in ordered {
            if let date {
                let current = calendar.dateComponents([.year, .month], from: date)
                if current != month {
                    month = current
                    lines.append(.month(calendar.date(from: current) ?? date))
                }
            }
            switch entry {
            case let .mine(text):
                lines.append(.mine(text))
            case let .friend(opinion):
                let said: [(String, Bool)] = [
                    opinion.note.map { ($0, false) },
                    verdict(of: opinion).map { ($0, true) },
                ].compactMap(\.self)
                for (index, (text, isVerdict)) in said.enumerated() {
                    lines.append(.friend(
                        opinion,
                        text: text,
                        showsName: index == 0,
                        showsAvatar: index == said.count - 1,
                        isVerdict: isVerdict
                    ))
                }
            }
        }
        return lines
    }

    /// A friend's stars said in their own words, in the reader's language:
    /// a heart is "J'ai adoré ❤️", stars are a short verdict followed by the
    /// score. Nil without stars or heart.
    static func verdict(of opinion: FriendOpinion) -> String? {
        if opinion.favorite { return String(localized: "J'ai adoré ❤️") }
        guard let rating = opinion.rating else { return nil }
        let score = rating.formatted(.number.precision(.fractionLength(0 ... 1)))
        return switch rating {
        case 5...: String(localized: "J'ai adoré, \(score)/5")
        case 4..<5: String(localized: "J'ai beaucoup aimé, \(score)/5")
        case 3..<4: String(localized: "Pas mal, \(score)/5")
        case 2..<3: String(localized: "Bof, \(score)/5")
        default: String(localized: "Je n'ai pas aimé, \(score)/5")
        }
    }

    /// The month over a run of lines, as Messages heads a day: « Octobre 2026 ».
    static func monthTitle(_ date: Date) -> String {
        date.formatted(.dateTime.month(.wide).year()).capitalized(with: .current)
    }
}

extension FriendOpinions {
    /// Fixtures for previews and the showcase: Guillaume's note and verdict in
    /// October, Camille's heart and Sophie's stars in December.
    static let preview = FriendOpinions(
        opinions: [
            FriendOpinion(
                friendId: "guillaume", friendName: "Guillaume", avatarHero: .kvothe, bookId: "g-1",
                rating: 4, note: "La meilleure SF que j'ai lue depuis des années. Rocky m'a fait pleurer de rire.",
                saidAt: Date(timeIntervalSince1970: 1_791_792_000) // 2026-10-12
            ),
            FriendOpinion(
                friendId: "camille", friendName: "Camille", avatarHero: .katniss, bookId: "c-1",
                rating: 5, favorite: true,
                saidAt: Date(timeIntervalSince1970: 1_796_198_400) // 2026-12-02
            ),
            FriendOpinion(
                friendId: "sophie", friendName: "Sophie", avatarHero: .alice, bookId: "s-1",
                rating: 3,
                saidAt: Date(timeIntervalSince1970: 1_796_371_200) // 2026-12-04
            ),
        ],
        noteDate: Date(timeIntervalSince1970: 1_796_630_400) // 2026-12-07
    )
}

extension FriendOpinions {
    /// Under Camille's Le Nom du vent: Guillaume in October, Camille's note
    /// and heart and Sophie's stars in December, then the reader's own note.
    static let friendBookPreview = FriendOpinions(
        opinions: [
            FriendOpinion(
                friendId: "guillaume", friendName: "Guillaume", avatarHero: .kvothe, bookId: "g-2",
                rating: 4, note: "Kvothe raconte sa vie et on ne lâche plus le livre.",
                saidAt: Date(timeIntervalSince1970: 1_791_792_000) // 2026-10-12
            ),
            FriendOpinion(
                friendId: "camille", friendName: "Camille", avatarHero: .alice, bookId: "c-2",
                rating: 5, favorite: true,
                note: "La scène de l'auberge, au début, vaut le livre entier.",
                saidAt: Date(timeIntervalSince1970: 1_796_198_400) // 2026-12-02
            ),
            FriendOpinion(
                friendId: "sophie", friendName: "Sophie", avatarHero: .katniss, bookId: "s-2",
                rating: 3,
                saidAt: Date(timeIntervalSince1970: 1_796_371_200) // 2026-12-04
            ),
        ],
        noteDate: Date(timeIntervalSince1970: 1_796_630_400), // 2026-12-07
        note: "Relu cet été, toujours aussi beau."
    )
}
