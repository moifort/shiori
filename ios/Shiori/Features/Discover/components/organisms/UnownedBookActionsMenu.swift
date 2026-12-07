import SwiftUI

/// The "…" in the corner of a book nobody here holds, as on a book of the
/// library: what the page does not draw. A cover picked here is the book's
/// for every reader; "Retirer de la liste", last and in red, takes a wish off
/// the list once asked, as a book's "Supprimer" is.
struct UnownedBookActionsMenu<Extra: View>: View {
    let onChooseCover: () -> Void
    /// Nil draws no "Retirer de la liste".
    var onRemoveFromList: (() async -> Void)? = nil
    /// What a page adds over the cover: a discovery's eye, when "Guetter"
    /// took its place in the hero.
    @ViewBuilder var extra: () -> Extra

    @State private var confirmsRemoval = false

    var body: some View {
        Menu {
            extra()
            Button("Couverture", systemImage: "photo", action: onChooseCover)
                .accessibilityIdentifier("unowned-cover")
            if onRemoveFromList != nil {
                Button("Retirer de la liste", systemImage: "bookmark.slash", role: .destructive) {
                    confirmsRemoval = true
                }
                .accessibilityIdentifier("unowned-remove")
            }
        } label: {
            Image(systemName: "ellipsis")
        }
        .accessibilityLabel(Text("Plus d'actions"))
        .accessibilityIdentifier("unowned-menu")
        // Attached to the menu, as a book's "Supprimer": the dialog rises from
        // the "…" that asked.
        .confirmationDialog(
            "Retirer de la liste d'envies ?",
            isPresented: $confirmsRemoval,
            titleVisibility: .visible
        ) {
            Button("Retirer", role: .destructive) {
                guard let onRemoveFromList else { return }
                Task { await onRemoveFromList() }
            }
            .accessibilityIdentifier("unowned-confirm-remove")
            Button("Annuler", role: .cancel) {}
        }
    }
}

extension UnownedBookActionsMenu where Extra == EmptyView {
    init(onChooseCover: @escaping () -> Void, onRemoveFromList: (() async -> Void)? = nil) {
        self.init(onChooseCover: onChooseCover, onRemoveFromList: onRemoveFromList) { EmptyView() }
    }
}

#Preview {
    NavigationStack {
        Color.clear
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    UnownedBookActionsMenu(onChooseCover: {}, onRemoveFromList: {})
                }
            }
    }
}
