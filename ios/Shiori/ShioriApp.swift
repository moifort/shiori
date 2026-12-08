import FirebaseCore
import Sentry
import SwiftUI

@main
struct ShioriApp: App {
    @UIApplicationDelegateAdaptor(ShioriAppDelegate.self) private var appDelegate

    init() {
        #if DEBUG
        // Before anything reads them: a showcase run on the reader's iPhone
        // must leave their defaults as it found them.
        ShowcaseDevice.preserveReaderDefaults()
        #endif
        FirebaseApp.configure()
        #if DEBUG
        // Points Auth at the local emulator and signs in, but only when the UI
        // test launch arguments are there. A normal Debug run is untouched.
        UITestEnvironment.bootstrapIfNeeded()
        #endif
        startAnalytics()
        startSentry()
    }

    var body: some Scene {
        WindowGroup {
            if Self.hostsUnitTests {
                // The unit tests run inside this process: on the reader's
                // iPhone, a real launch would read their account and register
                // their device while the tests run. An empty screen does neither.
                Color.clear
            } else {
                AuthRoot()
            }
        }
    }

    /// Launched by XCTest as the unit tests' host, not by the reader or a UI test.
    private static let hostsUnitTests =
        ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil

    private func startSentry() {
        #if DEBUG
        // Dev builds (Debug config = Xcode run / simulator) never start Sentry, so
        // their noise — e.g. simulator App Hangs — stays out of the production
        // project. Distribution builds (archived in Release) compile the branch
        // below, and of those only what the App Store sold reports.
        #else
        let dsn = Secrets.sentryDsn
        if dsn.isEmpty { return }

        // A TestFlight build never reports: Sentry is the readers' App Store builds
        // alone. The channel an earlier launch found starts Sentry at once, before
        // anything can crash; on the first launch it starts once StoreKit has said.
        // A copy that changed channel since — a tester moving to the App Store
        // version, or the reverse — follows on this launch at the latest.
        let remembered = DistributionChannel.remembered()
        if remembered == .appStore { Self.startReporting(dsn: dsn) }
        Task {
            guard let current = await DistributionChannel.current() else { return }
            if current == .appStore, remembered != .appStore {
                Self.startReporting(dsn: dsn)
            } else if current != .appStore, remembered == .appStore {
                SentrySDK.close()
            }
        }
        #endif
    }

    #if !DEBUG
    private static func startReporting(dsn: String) {
        SentrySDK.start { options in
            options.dsn = dsn
            // Errors are never sampled, only performance traces are. A tenth is
            // enough to watch latency without paying for a transaction per tap.
            options.tracesSampleRate = 0.1
            options.enableAutoSessionTracking = true
            options.enableTimeToFullDisplayTracing = true
            // A watchdog termination is only inferred on the next launch, with
            // no stack: the one on September 27th 2026 came with nothing to
            // act on. MetricKit hands over the system's own diagnostics — the
            // hangs, and the kills with the stack they happened on.
            options.enableMetricKit = true
            // Attaches the trace headers to our GraphQL calls, and only to those,
            // so an error here and the backend error that caused it land in one
            // trace instead of two unrelated issues. Sampling does not affect it:
            // the trace id travels with every request.
            options.tracePropagationTargets = [APIClient.shared.baseURL.absoluteString]
        }
    }
    #endif
}
