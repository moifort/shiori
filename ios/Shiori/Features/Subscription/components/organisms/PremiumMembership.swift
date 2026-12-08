import SwiftUI

/// What a Premium reader sees where the others are sold the plan: that they are
/// Premium, how they got it and what the plan gives. No scan count: Premium import is
/// unlimited, so a gauge would contradict the promise below it.
/// Pure: the sheet hands it the store's answers.
struct PremiumMembership: View {
    /// Nil for Premium given without a purchase (TestFlight, the comp list).
    let subscription: StoreSubscription?
    let willRenew: Bool?

    var body: some View {
        VStack(spacing: 22) {
            VStack(spacing: 12) {
                Image(systemName: "sparkles")
                    .font(.system(size: 44))
                    .foregroundStyle(.tint)
                Text("Vous êtes Premium")
                    .font(.title2.bold())
                Text(summary)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .contentTransition(.opacity)
            }
            PremiumPromise()
        }
        .animation(.smooth, value: summary)
    }

    /// How the reader came to be Premium, in one sentence.
    private var summary: String {
        guard let subscription else {
            return String(localized: "Premium vous est offert : tout Boukin est ouvert, sans rien à payer.")
        }
        let plan = subscription.isMonthly
            ? String(localized: "Premium mensuel")
            : subscription.isYearly ? String(localized: "Premium annuel") : String(localized: "Premium")
        guard let end = subscription.expiresOn?.formatted(.dateTime.day().month(.wide).year()) else {
            return plan
        }
        return willRenew == false
            ? String(localized: "\(plan), jusqu’au \(end).")
            : String(localized: "\(plan), renouvelé le \(end).")
    }
}

#Preview("Given") {
    ScrollView {
        PremiumMembership(
            subscription: nil,
            willRenew: nil
        )
        .padding(20)
    }
    .preferredColorScheme(.dark)
}

#Preview("App Store, yearly") {
    ScrollView {
        PremiumMembership(
            subscription: StoreSubscription(
                productId: SubscriptionProducts.yearly,
                expiresOn: Calendar.current.date(byAdding: .year, value: 1, to: .now)
            ),
            willRenew: true
        )
        .padding(20)
    }
    .preferredColorScheme(.dark)
}
