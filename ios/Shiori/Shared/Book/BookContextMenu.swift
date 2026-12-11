import SwiftUI

/// What a long press on a cover can ask for: the next step of the book's
/// status, a heart, stars, its series or its author, and taking it out.
enum BookQuickAction: Hashable {
    case setStatus(ReadingStatus)
    case toggleFavorite
    case rate
    case openSeries(String)
    /// The author's key and name.
    case openAuthor(key: String, name: String)
    case remove
    /// A friend's book onto the reader's pile: only a friend's menu offers it.
    case take
}

extension View {
    /// The long press on a cover, as the TV app lifts a poster: the cover over
    /// a blurred ground, and a glass menu suited to the book's status — what
    /// to do next with it first, then where it leads, and its removal in red,
    /// icon included. Nil `onAction` leaves the cover without one.
    @ViewBuilder
    func bookContextMenu(_ book: Book, onAction: ((BookQuickAction) -> Void)?) -> some View {
        if let onAction {
            contextMenu {
                BookContextMenuItems(book: book, onAction: onAction)
            } preview: {
                BookContextPreview(book: book)
            }
        } else {
            self
        }
    }
}

extension View {
    /// The long press on a cover of the wishlist: the cover lifted as a book's
    /// is, and "Retirer" in red, which takes it off the list. Nil
    /// `onDrop` leaves the cover without one.
    @ViewBuilder
    func wishContextMenu(_ book: Book, onDrop: (() -> Void)?) -> some View {
        if let onDrop {
            contextMenu {
                Button(role: .destructive, action: onDrop) {
                    Label("Retirer", systemImage: "bookmark.slash")
                        .foregroundStyle(.red)
                }
                .accessibilityIdentifier("wish-not-interested")
            } preview: {
                BookContextPreview(book: book)
            }
        } else {
            self
        }
    }
}

extension View {
    /// The long press on a cover of a friend's shelf: the cover lifted as the
    /// reader's own, but nothing that would touch the friend's record — no
    /// status, heart, stars or removal. "Ajouter à ma pile" first, unless the
    /// reader holds the book already, then where it leads.
    func friendBookContextMenu(
        _ book: Book,
        owned: Bool,
        onAction: @escaping (BookQuickAction) -> Void
    ) -> some View {
        contextMenu {
            if !owned {
                Section {
                    Button("Ajouter à ma pile", systemImage: "plus") { onAction(.take) }
                        .accessibilityIdentifier("friend-book-take")
                }
            }
            Section {
                if let series = book.series {
                    Button("Voir la série", systemImage: "square.stack") { onAction(.openSeries(series.id)) }
                }
                if let author = book.authors.first, let key = book.authorKeys?.first {
                    Button { onAction(.openAuthor(key: key, name: author)) } label: { Label("Voir l'auteur", image: "author") }
                }
            }
        } preview: {
            BookContextPreview(book: book)
        }
    }
}

/// The menu's items, by status.
private struct BookContextMenuItems: View {
    let book: Book
    let onAction: (BookQuickAction) -> Void

    var body: some View {
        Section {
            switch book.status {
            case .toRead:
                Button(book.format == .audiobook ? "Commencer l'écoute" : "Commencer la lecture", systemImage: "book") {
                    onAction(.setStatus(.reading))
                }
            case .reading:
                Button("J'ai fini ce livre", systemImage: "checkmark") { onAction(.setStatus(.read)) }
                Button("Abandonner", systemImage: "hand.thumbsdown") { onAction(.setStatus(.dropped)) }
            case .read:
                Button("Relire", systemImage: "arrow.counterclockwise") { onAction(.setStatus(.reading)) }
            case .dropped:
                Button("Reprendre la lecture", systemImage: "book") { onAction(.setStatus(.reading)) }
            }
            Button(
                book.favorite ? "Retirer des coups de cœur" : "Coup de cœur",
                systemImage: book.favorite ? "heart.slash" : "heart"
            ) { onAction(.toggleFavorite) }
            Button("Noter", systemImage: "star") { onAction(.rate) }
        }
        Section {
            if let series = book.series {
                Button("Voir la série", systemImage: "square.stack") { onAction(.openSeries(series.id)) }
            }
            if let author = book.authors.first, let key = book.authorKeys?.first {
                Button { onAction(.openAuthor(key: key, name: author)) } label: { Label("Voir l'auteur", image: "author") }
            }
            ShareLink(item: ShareMessage.book(book).text) {
                Label("Partager", systemImage: "square.and.arrow.up")
            }
        }
        Section {
            Button(role: .destructive) {
                onAction(.remove)
            } label: {
                Label("Supprimer", systemImage: "trash")
                    .foregroundStyle(.red)
            }
        }
    }
}

/// The cover lifted over the blurred ground, its title and its state beside it.
private struct BookContextPreview: View {
    let book: Book

    var body: some View {
        HStack(alignment: .bottom, spacing: 14) {
            BookCover(book: book, width: 130, showsFormatBadge: false, cornerRadius: 6)
                .overlay(alignment: .topLeading) {
                    if book.status == .reading { BookmarkRibbon().padding(.leading, 12) }
                }
            VStack(alignment: .leading, spacing: 2) {
                Text(book.title)
                    .font(.title3.weight(.bold))
                    .lineLimit(3)
                Text(book.authorLine)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                if let state {
                    Text(state)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .padding(.top, 4)
                }
            }
            .frame(width: 150, alignment: .leading)
        }
        .padding(16)
        // Dark in both schemes: white over the blurred cover the menu lifts.
        .environment(\.colorScheme, .dark)
    }

    private var state: String? {
        guard book.status == .reading, let since = book.shelvedAt else { return nil }
        if PosterLabel.Span(from: since, to: .now) == .today { return String(localized: "commencé aujourd'hui") }
        return String(localized: "en cours \(PosterLabel.open(since, now: .now))")
    }
}

#Preview {
    PosterCover(book: .preview, caption: "depuis 6j")
        .bookContextMenu(.preview) { _ in }
        .padding()
}
