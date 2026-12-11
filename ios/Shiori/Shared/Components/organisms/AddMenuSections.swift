import SwiftUI

/// What one format's section of a "+ Ajouter" offers: taking the book in that
/// format (on the pile or among the books read) and wishing for it. Every add
/// menu of the app draws its sections from these (validated on the board on
/// 2026-12-09, the wish standing for the await on 2026-12-11): « Livre »,
/// then « Livre audio », each with its own wish.
struct AddMenuSection: Identifiable, Equatable {
    let format: ReleaseFormat
    /// The format the book is taken in from here — a manga stays a manga in
    /// « Livre » — offering "À lire" / "À écouter" and "Déjà lu" /
    /// "Déjà écouté". Nil when it may not be taken.
    var taken: BookFormat? = nil
    /// The edition exists: "Ajouter aux envies" puts it on the wish list.
    var wishes = false
    /// The edition is still to come: "Ajouter aux envies" awaits it, which
    /// shows it among the wishes and says when it is out.
    var awaits = false

    var id: ReleaseFormat { format }

    /// What "Ajouter aux envies" does here: a wish for an edition that
    /// exists, an await for one to come. Nil when the section offers neither.
    var wishRow: AddMenuRow? {
        if wishes { return .wish }
        if awaits { return .await }
        return nil
    }

    /// The sections a book's menu holds, the book first: a format appears
    /// once it has something to offer. A wish needs the edition to exist, an
    /// await an edition still to come; both read "Ajouter aux envies".
    /// `takesEveryFormat`: where the menu takes the book in any format, each
    /// section offers its own "À lire" / "Déjà lu" or "À écouter" /
    /// "Déjà écouté", the edition out or not (the user's word of 2026-12-11).
    static func of(
        taken: [BookFormat],
        wishable: [ReleaseFormat],
        awaitable: [ReleaseFormat],
        takesEveryFormat: Bool = false
    ) -> [AddMenuSection] {
        ReleaseFormat.allCases.compactMap { format in
            var section = AddMenuSection(
                format: format,
                taken: taken.first { ($0 == .audiobook) == (format == .audiobook) },
                wishes: wishable.contains(format),
                awaits: awaitable.contains(format)
            )
            guard section.taken != nil || section.wishes || section.awaits else { return nil }
            if takesEveryFormat, section.taken == nil { section.taken = format.bookFormat }
            return section
        }
    }
}

/// A row of a "+ Ajouter" section.
enum AddMenuRow: Hashable {
    case take
    /// "En cours": the scan only, the book in hand.
    case reading
    case read
    case wish
    /// "Ajouter aux envies" for an edition still to come: it is awaited.
    case await
}

extension ReleaseFormat {
    /// The book's format this edition stands for.
    var bookFormat: BookFormat { self == .audiobook ? .audiobook : .book }
}

/// The sections of a "+ Ajouter": « Livre » and « Livre audio », each holding
/// what the reader may do with the book in that format. One view for every
/// add menu — a discovery, a prize, a friend's book, a book's page, a scan —
/// so they all read the same. A row says nothing of the format: its
/// section's title does.
struct AddMenuSections: View {
    let sections: [AddMenuSection]
    /// "En cours" in the book's section: the scan, whose book is in hand.
    var offersReading = false
    /// The formats already on the wish list: their row is ticked and idle.
    var wished: Set<ReleaseFormat> = []
    /// Each row's accessibility identifier, as each screen named it.
    let identifier: (AddMenuRow, AddMenuSection) -> String
    let onChoose: (AddMenuRow, AddMenuSection) -> Void

    var body: some View {
        ForEach(sections) { section in
            Section(section.format.bookFormat.label) {
                rows(section)
            }
        }
    }

    @ViewBuilder
    private func rows(_ section: AddMenuSection) -> some View {
        let format = section.format
        let isAudio = format == .audiobook
        if section.taken != nil {
            row(.take, section, isAudio ? String(localized: "À écouter") : String(localized: "À lire"), isAudio ? "headphones" : "book")
            if offersReading, !isAudio {
                row(.reading, section, String(localized: "En cours"), ReadingStatus.reading.symbol)
            }
            row(.read, section, isAudio ? String(localized: "Déjà écouté") : String(localized: "Déjà lu"), "checkmark")
        }
        if let wishRow = section.wishRow {
            let isWished = section.wishes && wished.contains(format)
            row(wishRow, section, String(localized: "Ajouter aux envies"), isWished ? "checkmark" : "bookmark")
                .disabled(isWished)
        }
    }

    private func row(_ kind: AddMenuRow, _ section: AddMenuSection, _ title: String, _ symbol: String) -> some View {
        Button(title, systemImage: symbol) { onChoose(kind, section) }
            .accessibilityIdentifier(identifier(kind, section))
    }
}

#Preview("Menu « + Ajouter »") {
    Menu("Ajouter") {
        AddMenuSections(
            sections: AddMenuSection.of(taken: [.book], wishable: [.book], awaitable: [.audiobook], takesEveryFormat: true),
            identifier: { _, _ in "" },
            onChoose: { _, _ in }
        )
    }
    .padding()
}
