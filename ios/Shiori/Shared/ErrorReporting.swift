import Foundation
import Sentry
import StoreKit

func reportError(_ error: Error) -> String {
    let nsError = error as NSError
    // An AI out of credit is reported by the server, once, where it is fixed; a refusal the
    // subscription answers is the paywall working, not a fault.
    let isIgnored = isCancellation(error) || isConnectivityLoss(nsError)
        || (error as? APIError)?.domainCode == "AI_UNAVAILABLE"
        || (error as? APIError)?.opensSubscription == true
    if !isIgnored {
        SentrySDK.capture(error: error)
    }
    return readerMessage(for: error)
}

/// What a reader is told about a failure, in their language: a lost network is said
/// once, in the app's words, rather than in the English URLSession or Firebase use.
func readerMessage(for error: Error) -> String {
    if isConnectivityLoss(error as NSError) {
        return String(localized: "Pas de connexion internet. Réessayez une fois en ligne.")
    }
    return error.localizedDescription
}

/// The request was called off rather than refused: its task was cancelled —
/// the reader left the screen that asked — and URLSession says so with its own
/// error rather than a `CancellationError`. The App Store's own sheet closed by
/// the reader — the Apple ID sign-in a restore asks for, a purchase let go — is
/// called off the same way, with StoreKit's `userCancelled`. Nothing failed.
func isCancellation(_ error: Error) -> Bool {
    let nsError = error as NSError
    if let storeError = error as? StoreKitError, case .userCancelled = storeError { return true }
    return error is CancellationError
        || (nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled)
}

/// The device lost its network, not the app its way: a request that timed out,
/// a connection cut when the reader left the app mid-upload, a phone offline.
/// The reader is told; Sentry has nothing to fix. The URL error may come
/// wrapped: offline, the Firebase ID token fetch fails first, with its own
/// network error carrying the URL one as its underlying error.
func isConnectivityLoss(_ error: NSError) -> Bool {
    if error.domain == NSURLErrorDomain && [
        NSURLErrorTimedOut,
        NSURLErrorNetworkConnectionLost,
        NSURLErrorNotConnectedToInternet,
        // Mobile data turned off for the app, or roaming refused.
        NSURLErrorDataNotAllowed,
        NSURLErrorInternationalRoamingOff,
        // Offline, the host name itself cannot be resolved.
        NSURLErrorCannotFindHost,
    ].contains(error.code) {
        return true
    }
    // Firebase's own `networkError`, when it carries no URL error beneath.
    if error.domain == "FIRAuthErrorDomain" && error.code == 17020 { return true }
    guard let underlying = error.userInfo[NSUnderlyingErrorKey] as? NSError else { return false }
    return isConnectivityLoss(underlying)
}
