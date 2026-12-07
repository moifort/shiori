import SwiftUI

struct DeleteAccountButton: View {
    var isDeleting: Bool
    let action: () -> Void

    var body: some View {
        Button(role: .destructive, action: action) {
            HStack {
                Label {
                    Text("Supprimer mon compte")
                } icon: {
                    Image(systemName: "trash")
                        .foregroundStyle(.red)
                }
                Spacer()
                WorkingAccessory()
            }
        }
        .actionWorking(isDeleting)
        .accessibilityIdentifier("delete-account")
    }
}

#Preview {
    List {
        DeleteAccountButton(isDeleting: false) {}
        DeleteAccountButton(isDeleting: true) {}
    }
}
