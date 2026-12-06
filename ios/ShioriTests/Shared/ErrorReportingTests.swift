import Foundation
import StoreKit
import Testing
@testable import Shiori

/// A request the reader called off is not a failure: nothing is reported to Sentry
/// and no alert is shown. The App Store's sheet closed by the reader is one of them.
struct ErrorReportingTests {
    @Test func theAppStoreSheetClosedByTheReaderIsACancellation() {
        #expect(isCancellation(StoreKitError.userCancelled))
    }

    @Test func anAppStoreRefusalIsNotACancellation() {
        #expect(!isCancellation(StoreKitError.notEntitled))
        #expect(!isCancellation(StoreKitError.notAvailableInStorefront))
    }

    @Test func aCancelledTaskOrRequestIsACancellation() {
        #expect(isCancellation(CancellationError()))
        #expect(isCancellation(URLError(.cancelled)))
        #expect(!isCancellation(URLError(.badServerResponse)))
    }
}
