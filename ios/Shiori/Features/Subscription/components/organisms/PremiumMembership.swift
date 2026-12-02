import SwiftUI

/// What a Premium reader sees where the others are sold the plan: that they are
/// Premium, how they got it, what is left of the month's scans and what the plan gives.
/// Pure: the sheet hands it the store's answers.
struct PremiumMembership: View {
    /// Nil for Premium given without a purchase (TestFlight, the comp list).
    let subscription: StoreSubscription?
    let willRenew: Bool?
    let quota: QuotaState?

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
            if let quota {
                ScanAllowanceCard(quota: quota)
                    .transition(.opacity)
            }
            PremiumPromise(forSubscriber: true)
        }
        .animation(.smooth, value: quota?.remaining)
        .animation(.smooth, value: summary)
    }

    /// How the reader came to be Premium, in one sentence.
    private var summary: String {
        guard let subscription else {
            return String(localized: "Premium vous est offert : tout Shiori est ouvert, sans rien à payer.")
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

/// The month's scans left, out of the allowance, and when it starts again.
private struct ScanAllowanceCard: View {
    let quota: QuotaState

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Scans restants ce mois-ci")
                .font(.footnote)
                .foregroundStyle(.secondary)
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(quota.remaining, format: .number)
                    .font(.largeTitle.bold())
                    .contentTransition(.numericText())
                Text("sur \(quota.limit)")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            ProgressView(value: Double(quota.remaining), total: Double(max(quota.limit, 1)))
                .tint(.primary)
            if let footnote {
                Text(footnote)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.quaternary.opacity(0.6), in: RoundedRectangle(cornerRadius: 16))
    }

    /// When the month starts again, and the welcome scans still held beside it.
    private var footnote: String? {
        let renews = quota.renewsOn.map {
            String(localized: "Renouvelés le \($0.formatted(.dateTime.day().month(.wide)))")
        }
        let welcome = quota.welcomeRemaining > 0
            ? String(localized: "\(quota.welcomeRemaining) scans de bienvenue en plus")
            : nil
        let parts = [renews, welcome].compactMap { $0 }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}

#Preview("Given") {
    ScrollView {
        PremiumMembership(
            subscription: nil,
            willRenew: nil,
            quota: QuotaState(
                isPremium: true, used: 3, limit: 30, remaining: 27, welcomeRemaining: 0,
                totalRemaining: 27, renewsOn: Calendar.current.date(byAdding: .day, value: 30, to: .now)
            )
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
            willRenew: true,
            quota: QuotaState(
                isPremium: true, used: 3, limit: 30, remaining: 27, welcomeRemaining: 120,
                totalRemaining: 147, renewsOn: Calendar.current.date(byAdding: .day, value: 30, to: .now)
            )
        )
        .padding(20)
    }
    .preferredColorScheme(.dark)
}
