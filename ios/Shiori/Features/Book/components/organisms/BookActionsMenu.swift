import SwiftUI

/// Everything the "…" menu of a book can ask for.
enum BookMenuAction {
    case edit
    /// Another cover picked, among those the record holds and the sources find.
    case chooseCover
    case joinSeries
    case recommend
    /// Pressed on a friend: "Conseiller à un ami".
    case recommendToFriend
    case awaitEdition(ReleaseFormat)
    case stopAwaiting(AwaitedEdition)
    case setStatus(ReadingStatus)
    /// Keeps the book out of every shared library, or lets it back in.
    case toggleHidden
    case delete
}

/// The "…" in a book's corner. The page's hero holds the book's status — its
/// next step on a tap, the full choice on a long press — and the series opens
/// from its row: the menu holds sharing and what the page does not draw.
struct BookActionsMenu: View {
    let book: Book
    /// What may be awaited of it in the app's language, and what is.
    let offer: EditionOffer
    /// A book read and shared, for a reader with a friend: the menu offers
    /// to recommend it.
    var canRecommend = false
    let onAction: (BookMenuAction) -> Void

    @State private var confirmDelete = false

    var body: some View {
        Menu {
            Button("Modifier", systemImage: "pencil") {
                onAction(.edit)
            }
            .accessibilityIdentifier("book-edit")

            // What a reader most often wanted from looking a record up again:
            // a better cover. Picked among those found, free, with no AI.
            Button("Couverture", systemImage: "photo") {
                onAction(.chooseCover)
            }
            .accessibilityIdentifier("book-cover")

            // A volume the scan did not recognise as one is filed from here,
            // without going through the whole edit form. Only for a book in no
            // saga: a filed one changes series from the edit form.
            if book.series == nil {
                Button("Ajouter à une série", systemImage: "square.stack") {
                    onAction(.joinSeries)
                }
                .accessibilityIdentifier("book-join-series")
            }

            // The other way round: the reader presses the book on a friend.
            if canRecommend {
                Button("Conseiller à un ami", systemImage: "paperplane") {
                    onAction(.recommendToFriend)
                }
                .accessibilityIdentifier("book-recommend-friend-menu")
            }

            // Who pressed the book on the reader, picked from their contacts.
            // Once recorded, it is also corrected from its own section.
            Button("Conseillé par…", systemImage: "person.badge.plus") {
                onAction(.recommend)
            }
            .accessibilityIdentifier("book-recommend")

            // Its French edition watched for and announced the day it is out.
            ForEach(offer.awaitable) { format in
                Button(format.awaitLabel, systemImage: format == .audiobook ? "headphones" : "binoculars") {
                    onAction(.awaitEdition(format))
                }
                .accessibilityIdentifier("book-await-\(format.rawValue)")
            }
            ForEach(offer.awaited) { edition in
                Button(
                    edition.format == .audiobook
                        ? String(localized: "Ne plus guetter en audio")
                        : String(localized: "Ne plus guetter en français"),
                    systemImage: "bell.slash"
                ) {
                    onAction(.stopAwaiting(edition))
                }
            }

            // Kept out of every library a friend sees, the counts included.
            Toggle(isOn: Binding(get: { book.hidden }, set: { _ in onAction(.toggleHidden) })) {
                Label("Ne pas partager", systemImage: "lock")
            }
            .accessibilityIdentifier("book-hidden")

            // Not with the states a book moves through: dropping one is an
            // ending, chosen once, from here.
            if book.status == .dropped {
                Button("Reprendre", systemImage: "arrow.uturn.backward") {
                    onAction(.setStatus(.reading))
                }
                .accessibilityIdentifier("book-resume")
            } else {
                Button("Abandonner", systemImage: "hand.thumbsdown") {
                    onAction(.setStatus(.dropped))
                }
                .accessibilityIdentifier("book-drop")
            }

            Button("Supprimer", systemImage: "trash", role: .destructive) {
                confirmDelete = true
            }
            .accessibilityIdentifier("book-delete")
        } label: {
            Image(systemName: "ellipsis")
        }
        .accessibilityLabel(Text("Plus d'actions"))
        .accessibilityIdentifier("book-detail-menu")
        // Attached to the menu: a dialog hung on the sheet's root would anchor
        // to the whole screen instead of the button that asked.
        .confirmationDialog(
            "Supprimer ce livre ?",
            isPresented: $confirmDelete,
            titleVisibility: .visible
        ) {
            Button("Supprimer", role: .destructive) {
                onAction(.delete)
            }
            .accessibilityIdentifier("choice-delete")
            Button("Annuler", role: .cancel) {}
        } message: {
            Text("Votre note sera perdue. Cette action est définitive.")
        }
    }
}

#Preview {
    NavigationStack {
        Text(verbatim: "Le Nom du vent")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    BookActionsMenu(book: .preview, offer: EditionOffer()) { _ in }
                }
            }
    }
}
