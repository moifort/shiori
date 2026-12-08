import Foundation
import StoreKit
import Testing
@testable import Shiori

/// Sentry reports only the App Store's builds: the channel StoreKit names decides,
/// and the one a launch found is there for the next launch to start Sentry at once.
struct DistributionChannelTests {
    @Test func onlyTheAppStoreProductionEnvironmentIsTheAppStore() {
        #expect(DistributionChannel(.production) == .appStore)
        #expect(DistributionChannel(.sandbox) == .testFlight)
        #expect(DistributionChannel(.xcode) == .xcode)
    }

    @Test func aChannelFoundIsRememberedForTheNextLaunch() throws {
        let suite = "test-distribution-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }

        #expect(DistributionChannel.remembered(in: defaults) == nil)
        DistributionChannel.remember(.testFlight, in: defaults)
        #expect(DistributionChannel.remembered(in: defaults) == .testFlight)
        DistributionChannel.remember(.appStore, in: defaults)
        #expect(DistributionChannel.remembered(in: defaults) == .appStore)
    }
}
