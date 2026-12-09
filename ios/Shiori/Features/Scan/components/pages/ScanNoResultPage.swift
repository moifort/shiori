import SwiftUI

/// No book was recognized. An ordinary outcome, not a failure: a blurred shot or
/// a photo of something that is not a cover. It costs no scan, and saying so is
/// what keeps the reader trying again instead of assuming they were charged.
struct ScanNoResultPage: View {
    /// How to frame the next shot: a cover, or a whole shelf.
    var hint: LocalizedStringKey = "Cadrez la couverture entière, bien éclairée et sans reflet. Ce scan n'a pas été décompté."
    let onRetake: () -> Void
    /// The way out that is not another photo: the title typed, which the AI
    /// looks up.
    let onTypeTitle: () -> Void

    var body: some View {
        ContentUnavailableView {
            Label("Aucun livre reconnu", systemImage: "book.closed")
        } description: {
            Text(hint)
        } actions: {
            Button("Reprendre une photo", action: onRetake)
                .buttonStyle(.actionPrimary)
            Button("Saisir le titre", action: onTypeTitle)
                .accessibilityIdentifier("scan-no-result-type-title")
        }
        .navigationBarBackButtonHidden()
    }
}

#Preview {
    ScanNoResultPage(onRetake: {}, onTypeTitle: {})
}
