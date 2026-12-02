import Foundation
import Testing
@testable import Shiori

/// What the Premium sheet offers to manage: only a subscription the App Store sold and
/// whose paid period runs. A reader given Premium has nothing to manage or restore.
struct StoreSubscriptionTests {
    private let now = Date(timeIntervalSince1970: 1_800_000_000)

    private func entitlement(premium: Bool, productId: String?, expiresIn days: Double?) -> EntitlementState {
        EntitlementState(
            isPremium: premium,
            appAccountToken: UUID(),
            productId: productId,
            expiresOn: days.map { now.addingTimeInterval($0 * 86_400) }
        )
    }

    @Test func premiumGivenWithoutPurchaseHasNoStoreSubscription() {
        #expect(StoreSubscription(entitlement(premium: true, productId: nil, expiresIn: nil), now: now) == nil)
    }

    @Test func runningYearlyPurchaseIsManaged() {
        let subscription = StoreSubscription(
            entitlement(premium: true, productId: SubscriptionProducts.yearly, expiresIn: 300), now: now)
        #expect(subscription?.isYearly == true)
        #expect(subscription?.expiresOn == now.addingTimeInterval(300 * 86_400))
    }

    @Test func lapsedPurchaseUnderAGrantIsNotManaged() {
        #expect(StoreSubscription(
            entitlement(premium: true, productId: SubscriptionProducts.monthly, expiresIn: -2), now: now) == nil)
    }

    @Test func freeAccountHasNoStoreSubscription() {
        #expect(StoreSubscription(
            entitlement(premium: false, productId: SubscriptionProducts.monthly, expiresIn: 10), now: now) == nil)
    }
}
