import Foundation
import StoreKit

/// Where this copy of the app came from. Sentry reports only what the App Store
/// sold: a TestFlight build is a tester's or the developer's, and its hangs and
/// errors drowned out the readers' (19 of the 20 App Hangs of SHIORI-IOS-5 came
/// from TestFlight builds).
enum DistributionChannel: String, Sendable {
    case appStore
    case testFlight
    case xcode

    init(_ environment: AppStore.Environment) {
        if environment == .production {
            self = .appStore
        } else if environment == .xcode {
            self = .xcode
        } else {
            // `.sandbox`: TestFlight, and any environment StoreKit adds later.
            self = .testFlight
        }
    }

    private static let key = "distributionChannel"

    /// The channel an earlier launch found, read without waiting, so Sentry can start
    /// before anything has a chance to crash. Nil on the first launch.
    static func remembered(in defaults: UserDefaults = .standard) -> DistributionChannel? {
        defaults.string(forKey: key).flatMap(DistributionChannel.init(rawValue:))
    }

    /// The channel as StoreKit states it, kept for the next launch. Nil when StoreKit
    /// cannot say (offline on the very first launch, for instance).
    static func current(in defaults: UserDefaults = .standard) async -> DistributionChannel? {
        guard let result = try? await AppTransaction.shared else { return nil }
        let transaction: AppTransaction
        switch result {
        case .verified(let verified): transaction = verified
        case .unverified(let unverified, _): transaction = unverified
        }
        let channel = DistributionChannel(transaction.environment)
        remember(channel, in: defaults)
        return channel
    }

    static func remember(_ channel: DistributionChannel, in defaults: UserDefaults = .standard) {
        defaults.set(channel.rawValue, forKey: key)
    }
}
