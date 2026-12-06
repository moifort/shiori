import SwiftUI

/// What a lookup refused brings up. A subscriber is never refused a cover or a shelf book —
/// past the month's paid web searches they are described from the free catalogues — so only
/// a typed title can meet it: told to photograph the cover instead, and when the search by
/// title comes back, never sold the plan they already hold. An account without Premium gets
/// the offer.
private struct AllowanceSpent: ViewModifier {
    @Binding var isPresented: Bool
    let trigger: PremiumTrigger
    let onDismiss: () -> Void
    @Environment(SubscriptionStore.self) private var store

    private var isSubscriber: Bool { store.isPremium == true }

    func body(content: Content) -> some View {
        content
            .sheet(
                isPresented: Binding(get: { isPresented && !isSubscriber }, set: { isPresented = $0 }),
                onDismiss: onDismiss
            ) {
                PremiumSheet(trigger: trigger)
            }
            .alert(
                "Recherche web indisponible",
                isPresented: Binding(get: { isPresented && isSubscriber }, set: { isPresented = $0 })
            ) {
                Button("OK", role: .cancel) { onDismiss() }
            } message: {
                Text(message)
            }
    }

    private var message: String {
        guard let renewsOn = store.quota?.renewsOn else {
            return String(localized: "Photographiez plutôt sa couverture : le livre entre aussitôt, et la recherche par titre revient le mois prochain.")
        }
        let day = renewsOn.formatted(.dateTime.day().month(.wide))
        return String(localized: "Photographiez plutôt sa couverture : le livre entre aussitôt, et la recherche par titre revient le \(day).")
    }
}

extension View {
    /// The Premium offer for an account without it, the renewal date for a subscriber.
    func allowanceSpent(
        isPresented: Binding<Bool>, trigger: PremiumTrigger, onDismiss: @escaping () -> Void
    ) -> some View {
        modifier(AllowanceSpent(isPresented: isPresented, trigger: trigger, onDismiss: onDismiss))
    }
}
