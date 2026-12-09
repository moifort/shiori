import Apollo
import ApolloAPI
import Foundation
import SwiftUI

/// A literary award whose novel winners Découvrir lists. Its raw value is the
/// one the server spells it with, so a new award the server adds is skipped
/// rather than misread.
enum LiteraryAward: String, Sendable, Hashable, Identifiable, Codable, CaseIterable {
    case hugo = "HUGO"
    case nebula = "NEBULA"
    case locusScienceFiction = "LOCUS_SF"
    case locusFantasy = "LOCUS_FANTASY"
    case clarke = "CLARKE"
    case worldFantasy = "WORLD_FANTASY"
    case goncourt = "GONCOURT"

    var id: String { rawValue }

    /// Its name in full, as a list's header says it.
    var name: String {
        switch self {
        case .hugo: String(localized: "Prix Hugo")
        case .nebula: String(localized: "Prix Nebula")
        case .locusScienceFiction: String(localized: "Prix Locus de la science-fiction")
        case .locusFantasy: String(localized: "Prix Locus de la fantasy")
        case .clarke: String(localized: "Prix Arthur C. Clarke")
        case .worldFantasy: String(localized: "World Fantasy Award")
        case .goncourt: String(localized: "Prix Goncourt")
        }
    }

    /// Its name in a word, under a cover.
    var shortName: String {
        switch self {
        case .hugo: "Hugo"
        case .nebula: "Nebula"
        case .locusScienceFiction, .locusFantasy: "Locus"
        case .clarke: "Clarke"
        case .worldFantasy: "World Fantasy"
        case .goncourt: "Goncourt"
        }
    }

    /// Short enough to leave the year room under a cover of the strip.
    var stripName: String {
        switch self {
        case .worldFantasy: "WFA"
        default: shortName
        }
    }
}

/// One prize a novel won, and the year it was presented.
struct AwardMention: Hashable, Sendable, Codable {
    let award: LiteraryAward
    let year: Int
}

/// A novel an award crowned, as its edition stands in one format and the
/// language of the app: out, announced, or not found — not found also while
/// nobody awaited it, so it was never looked up, which `watched` tells apart.
struct AwardWinner: Discovery, Hashable, Sendable, Codable {
    let id: String
    let format: ReleaseFormat
    /// Newest first.
    let mentions: [AwardMention]
    /// Its edition as every list and its page draw it.
    var release: Release
    /// The formats "Guetter" is offered in, whatever the one on screen: a
    /// novel in another language translated and recorded, one in the app's
    /// language recorded only — each left out once out, or awaited already, in
    /// that format.
    let awaitableFormats: [ReleaseFormat]
    /// The formats it may be wished for in, as the server sent them: absent
    /// from a snapshot saved before the field existed.
    var wishable: [ReleaseFormat]? = nil
    let awaitedEditionId: String?
    /// The novel whatever its format, which "Pas intéressé" turns down. Nil
    /// on a winner read back from a snapshot saved before it was sent.
    var key: String?
    /// Whether the reader holds the novel in any format: a winner shown in
    /// print they keep as a recording. Nil on a snapshot saved before it
    /// was sent.
    var inLibrary: Bool?

    /// Its title in the app's language once found, else the one it won under.
    var title: String { release.title }
    var originalTitle: String { release.originalTitle }
    var originalLanguage: BookLanguage? { release.originalLanguage }
    var authors: [String] { release.authors }
    var state: AwaitedState { release.state }
    var watched: Bool { release.watched }
    var date: String? { release.date }
    var coverURL: URL? { release.coverURL }
    var storeURL: URL? { release.storeURL }

    /// Under its cover in the strip: the latest prize and its year.
    var caption: String {
        mentions.first.map { "\($0.award.stripName) \($0.year)" } ?? ""
    }

    /// Where its edition stands, in a sentence, for its page.
    var stateLine: String {
        switch state {
        case .available:
            String(localized: "Disponible")
        case .announced:
            date.map(ReleaseDateText.coming) ?? String(localized: "Annoncé, sans date")
        case .unannounced:
            if format == .audiobook { String(localized: "Pas encore en audio") }
            else { String(localized: "Non traduit") }
        }
    }

    var stateTint: Color {
        switch state {
        case .available: .green
        case .announced: .orange
        case .unannounced: .gray
        }
    }

    /// Every prize it won, named in full, in a line above its page:
    /// "Prix Hugo 2026 · Prix Locus de la fantasy 2026".
    var awardsLine: String {
        mentions.map { "\($0.award.name) \($0.year)" }.joined(separator: " · ")
    }

    /// Every prize it won, in a line: "Hugo 1990 · Locus 1990".
    var mentionsLine: String {
        mentions.map { "\($0.award.shortName) \($0.year)" }.joined(separator: " · ")
    }

    /// Drawn as the Books tab draws a book, the headphones on a recording's
    /// cover: on its tile and on its page alike.
    var cover: Book { release.book(id: "award-\(id)") }

    /// What adding it to the pile or awaiting it sends: the title it won
    /// under, in the language it won in, so the server finds the watch the
    /// list is read off.
    var draft: BookDraft {
        var draft = BookDraft(title: originalTitle, authors: authors)
        draft.format = .book
        draft.language = originalLanguage
        return draft
    }
}

extension AwardWinner {
    /// What putting it on the pile sends: the edition found when there is
    /// one, in the app's language, else the title it won under.
    var pileDraft: BookDraft {
        var draft = draft
        if state != .unannounced {
            draft.title = title
            draft.language = nil
            draft.coverURL = coverURL
        }
        draft.format = format == .audiobook ? .audiobook : .book
        if draft.format == .audiobook { draft.media = [] }
        draft.status = .toRead
        return draft
    }
}

extension [AwardWinner] {
    /// The latest prize first, whatever order the server sent: the strip reads
    /// from this year's winner back. Two of a year keep the server's order.
    var latestFirst: [AwardWinner] {
        sorted { ($0.mentions.first?.year ?? 0) > ($1.mentions.first?.year ?? 0) }
    }
}

/// One genre's section of Découvrir's award winners: the latest its awards
/// crowned that the reader does not hold, none drawn in another section.
struct AwardSection: Identifiable, Hashable, Sendable, Codable {
    let genre: BookGenre
    let winners: [AwardWinner]

    var id: String { "\(genre)" }
}

enum AwardsAPI {
    /// "Pas intéressé": the novel leaves the reader's lists, in every format.
    static func dismiss(key: String) async throws {
        _ = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            mutation: ShioriGraphQL.DismissAwardWinnerMutation(key: key),
            changesLibrary: false
        )
    }

    /// A dismissal taken back from the red thumb.
    static func reconsider(key: String) async throws {
        _ = try await GraphQLHelpers.perform(
            GraphQLClient.shared.apollo,
            mutation: ShioriGraphQL.ReconsiderAwardWinnerMutation(key: key),
            changesLibrary: false
        )
    }

    /// One section per genre the reader reads most, the most read first.
    /// Empty when the reader reads no genre with awards enough.
    static func sections(format: ReleaseFormat) async throws -> [AwardSection] {
        #if DEBUG
        if Showcase.isOn {
            return []
        }
        #endif
        let data = try await GraphQLHelpers.fetch(
            GraphQLClient.shared.apollo,
            query: ShioriGraphQL.AwardSectionsQuery(format: .case(format.graphQL))
        )
        return data.awardSections.map { AwardSection(fields: $0.fragments.awardSectionFields) }
    }
}

extension AwardSection {
    init(fields section: ShioriGraphQL.AwardSectionFields) {
        self.init(
            genre: section.genre.asDomain,
            winners: section.winners
                .map { AwardWinner(fields: $0.fragments.awardWinnerFields) }
                .latestFirst
        )
    }
}

extension AwardWinner {
    init(fields: ShioriGraphQL.AwardWinnerFields) {
        self.init(
            id: fields.id,
            format: fields.format.value == .audiobook ? .audiobook : .book,
            mentions: fields.awards.compactMap { mention in
                LiteraryAward(rawValue: mention.award.rawValue).map { AwardMention(award: $0, year: mention.year) }
            },
            release: Release(fields: fields.release.fragments.releaseFields),
            awaitableFormats: fields.awaitableFormats.compactMap { format -> ReleaseFormat? in
                switch format.value {
                case .book: return .book
                case .audiobook: return .audiobook
                case nil: return nil
                }
            },
            wishable: fields.wishableFormats.compactMap { format -> ReleaseFormat? in
                switch format.value {
                case .book: return .book
                case .audiobook: return .audiobook
                case nil: return nil
                }
            },
            awaitedEditionId: fields.awaitedEditionId,
            key: fields.key,
            inLibrary: fields.inLibrary
        )
    }
}

extension AwardWinner {
    /// A winner known only by what a fixture says of it: nothing described yet.
    init(
        id: String,
        format: ReleaseFormat,
        title: String,
        originalTitle: String,
        originalLanguage: BookLanguage?,
        authors: [String],
        mentions: [AwardMention],
        state: AwaitedState,
        watched: Bool,
        date: String?,
        coverURL: URL?,
        storeURL: URL?,
        awaitableFormats: [ReleaseFormat],
        awaitedEditionId: String?,
        key: String? = nil
    ) {
        self.init(
            id: id,
            format: format,
            mentions: mentions,
            release: Release(
                key: id,
                title: title,
                originalTitle: originalTitle,
                authors: authors,
                releaseFormat: format,
                originalLanguage: originalLanguage,
                state: state,
                watched: watched,
                date: date,
                coverURL: coverURL,
                storeURL: storeURL
            ),
            awaitableFormats: awaitableFormats,
            awaitedEditionId: awaitedEditionId,
            key: key
        )
    }
}
