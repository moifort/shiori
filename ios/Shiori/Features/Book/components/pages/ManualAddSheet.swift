import SwiftUI

/// Adding a book without a photo: a book heard about, borrowed, or not yet
/// bought. Costs no scan, which is why the form exists at all rather than
/// pushing every entry through the camera.
///
/// Only the title is required. A book remembered from a conversation is still a
/// book, and demanding an author would send the reader back to a notes app.
struct ManualAddSheet: View {
    /// Adds the book; answers nil once added, or the message to show.
    let onAdd: (BookDraft) async -> String?
    @Environment(\.dismiss) private var dismiss

    @State private var title = ""
    @State private var author = ""
    @State private var format: BookFormat = .book
    @State private var media: [BookMedium] = [.print]
    @State private var status: ReadingStatus = .toRead
    @State private var isSaving = false
    @State private var errorMessage: String?
    @FocusState private var titleFocused: Bool

    private var trimmedTitle: String { title.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var trimmedAuthor: String { author.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Titre", text: $title)
                        .focused($titleFocused)
                        .textInputAutocapitalization(.words)
                        .accessibilityIdentifier("manual-title")
                    TextField("Auteur (facultatif)", text: $author)
                        .textInputAutocapitalization(.words)
                        .accessibilityIdentifier("manual-author")
                    MenuPicker(
                        "Format",
                        selection: $format,
                        options: BookFormat.allCases,
                        label: { $0.label },
                        image: { Image(systemName: $0.symbol) }
                    )
                    .accessibilityIdentifier("manual-format")
                    if format != .audiobook {
                        MediaToggles(media: $media)
                    }
                }
                Section("Lecture") {
                    ReadingStatusPicker(status: $status)
                }
                Section {
                    Text("Le résumé, la série et les autres informations ne sont renseignés que par un scan.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Ajouter un livre")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    ToolbarIconButton(title: "Annuler", systemImage: "xmark", role: .cancel) { dismiss() }
                }
                ToolbarItem(placement: .confirmingAction) {
                    ToolbarIconButton(title: "Ajouter", systemImage: "checkmark") { Task { await add() } }
                        .disabled(trimmedTitle.isEmpty)
                        .actionWorking(isSaving)
                        .accessibilityIdentifier("manual-save")
                }
            }
            // Nothing greys while it saves: the confirm button works, the
            // fields wait.
            .allowsHitTesting(!isSaving)
            .alert(
                "Impossible d'ajouter ce livre",
                isPresented: .init(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })
            ) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(errorMessage ?? "")
            }
            .onAppear { titleFocused = true }
        }
    }

    private func add() async {
        isSaving = true
        defer { isSaving = false }
        let draft = BookDraft(
            title: trimmedTitle,
            authors: trimmedAuthor.isEmpty ? [] : [trimmedAuthor],
            format: format,
            media: media,
            status: status
        )
        if let failure = await onAdd(draft) {
            errorMessage = failure
        } else {
            dismiss()
        }
    }
}

#Preview {
    ManualAddSheet { _ in nil }
}
