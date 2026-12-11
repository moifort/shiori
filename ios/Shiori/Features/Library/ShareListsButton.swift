import SwiftUI

/// "Partager", connected: the menu of the three lists, each read when picked,
/// then handed to the system's share sheet, or an alert when it holds nothing.
/// The same on every page that offers it: the library's, the pile's and the
/// wish list's "Livres", the home and the library.
struct ShareListsButton: View {
    var look: ShareListsMenu.Look = .bar

    @State private var model: ShareListsViewModel

    init(look: ShareListsMenu.Look = .bar, client: ShareListsClient = .live) {
        self.look = look
        _model = State(initialValue: ShareListsViewModel(client: client))
    }

    var body: some View {
        @Bindable var model = model
        ShareListsMenu(look: look, reading: model.reading) { list in
            Task { await model.share(list) }
        }
        .alert(item: $model.notice) { notice in
            switch notice {
            case let .empty(list):
                Alert(
                    title: Text(list.emptyTitle),
                    message: Text("Rien à partager pour l'instant."),
                    dismissButton: .default(Text("OK"))
                )
            case .failed:
                Alert(
                    title: Text("Partage impossible"),
                    message: Text("La liste n'a pas pu être lue. Réessayez dans un instant."),
                    dismissButton: .default(Text("OK"))
                )
            }
        }
        .sheet(item: $model.shared) { shared in
            ActivityView(text: shared.text)
                .presentationDetents([.medium, .large])
                .ignoresSafeArea()
        }
    }
}

#if DEBUG
#Preview {
    NavigationStack {
        Color.clear
            .navigationTitle("Livres")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    ShareListsButton(client: ShareListsClient(library: .preview, wishlist: .preview))
                }
            }
    }
}
#endif
