import SwiftUI

struct AsyncToolbarButton: View {
    let title: LocalizedStringKey
    let systemImage: String
    var role: ButtonRole? = nil
    /// What the icon does once the call changed it: a heart beats.
    var gesture: IconGesture? = nil
    let action: () async -> Void

    @State private var isInProgress = false
    /// The ring is on screen, after `settleWorking`'s delay. Held here, not
    /// read from `actionWorking`'s environment: the bar redraws its button
    /// from the button's own state only.
    @State private var showsRing = false
    @State private var ringShownAt: ContinuousClock.Instant?

    var body: some View {
        Button(role: role) {
            guard !isInProgress else { return }
            isInProgress = true
            Task {
                await action()
                isInProgress = false
            }
        } label: {
            // The bar's round keeps its size: only the icon turns into the ring.
            if showsRing {
                WorkingRing()
            } else if let gesture {
                Label(title, systemImage: systemImage)
                    .iconGesture(gesture, trigger: systemImage)
            } else {
                Label(title, systemImage: systemImage)
            }
        }
        .labelStyle(.iconOnly)
        .allowsHitTesting(!isInProgress)
        .task(id: isInProgress) {
            await settleWorking(isInProgress, isShown: $showsRing, shownAt: $ringShownAt)
        }
    }
}

#Preview("Idle") {
    NavigationStack {
        Text("Contenu")
            .toolbar {
                ToolbarItem(placement: .confirmingAction) {
                    AsyncToolbarButton(title: "Enregistrer", systemImage: "checkmark") {}
                }
            }
    }
}

#Preview("In progress") {
    NavigationStack {
        Text("Contenu")
            .toolbar {
                ToolbarItem(placement: .confirmingAction) {
                    // A long action keeps the spinner on screen in the canvas.
                    AsyncToolbarButton(title: "Enregistrer", systemImage: "checkmark") {
                        try? await Task.sleep(for: .seconds(60))
                    }
                }
            }
    }
}

#Preview("Destructive") {
    NavigationStack {
        Text("Contenu")
            .toolbar {
                ToolbarItem(placement: .destructiveAction) {
                    AsyncToolbarButton(
                        title: "Supprimer",
                        systemImage: "trash",
                        role: .destructive
                    ) {}
                }
            }
    }
}
